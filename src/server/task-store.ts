import { existsSync, promises as fsPromises } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { concurrency } from '@lzwme/fe-utils';
import { getLang, t } from '../lib/i18n.js';
import { checkFileExists, logger } from '../lib/utils.js';
import type { TaskItem } from '../types/contract.js';
import type { M3u8DLOptions, M3u8WorkerPool, TsItemInfo } from '../types/m3u8.js';
import { readJsonFile, writeJsonFileAtomic, writeJsonFileSyncAtomic } from './json-file.js';

export interface CacheItem extends Omit<TaskItem, 'options' | 'dlOptions'> {
  /** 用户设置的参数 */
  options: M3u8DLOptions;
  /** 格式化后实际下载使用的参数 */
  dlOptions?: M3u8DLOptions;
  /**
   * 当前任务的 ts 信息
   * @deprecated 下一版本将移除
   */
  current?: TsItemInfo;
  workPoll?: M3u8WorkerPool;
}

/** 队列落盘最小间隔：批量任务/分片进度会高频触发变更，窗口内合并为一次写 */
const CACHE_SAVE_INTERVAL = 1000;

/** 下载任务队列的内存缓存与 cache.json 持久化。 */
export class TaskStore {
  readonly items = new Map<string, CacheItem>();
  private cacheSaveTimer: NodeJS.Timeout | null = null;
  private cacheLastSavedAt = 0;
  private cacheSaving = false;
  private cacheDirty = false;
  private checkDLFileLaest = 0;
  private checkDLFileTimer: NodeJS.Timeout | null = null;

  constructor(private readonly cacheDir: string) {}

  private get cacheFile() {
    return resolve(this.cacheDir, 'cache.json');
  }

  async load() {
    const cacheFile = this.cacheFile;
    if (!(await checkFileExists(cacheFile))) return;

    try {
      const list = await readJsonFile<[string, CacheItem][]>(cacheFile);
      if (!list) return;
      list.forEach(([url, item]) => {
        if (item.status === 'resume') item.status = 'pause';
        this.items.set(url, item);
      });
    } catch (error) {
      logger.error('Load cache failed, backup and start with empty queue:', error);
      await fsPromises.rename(cacheFile, `${cacheFile}.broken-${Date.now()}`).catch((): void => void 0);
      return;
    }
    this.checkFiles();
  }

  /** 节流的缓存文件/目录状态校验：60s 内合并一次，避免频繁 IO */
  async checkFiles() {
    const now = Date.now();
    const interval = 1000 * 60;

    clearTimeout(this.checkDLFileTimer);
    const delay = this.checkDLFileLaest + interval - now;
    if (delay > 0) {
      this.checkDLFileTimer = setTimeout(() => {
        this.checkFiles();
      }, delay + 100);
      return;
    }

    const tasks = [...this.items.values()].map(item => () => this.checkItemStatus(item));
    await concurrency(tasks, 3);
    this.checkDLFileLaest = now;
  }

  async checkItemStatus(item: CacheItem) {
    if (item.status === 'done') {
      if (item.current) {
        if (!item.cacheDir && item.current.tsOut) item.cacheDir = dirname(item.current.tsOut);
        delete item.current;
      }

      if (!(await checkFileExists(item.localVideo)) && !existsSync(item.localVideo)) {
        item.status = 'error';
        item.errmsg = t('download.status.fileDeleted', getLang());
      }
    } else if (item.status === 'error' && item.progress === 100 && !item.tsFailed) {
      if (await checkFileExists(item.localVideo)) {
        item.status = 'done';
        delete item.errmsg;
      }
    }
  }

  clone() {
    const info: [string, CacheItem][] = [];
    for (const [url, v] of this.items) {
      const { workPoll, ...item } = v;
      for (const [key, value] of Object.entries(item)) {
        if (typeof value === 'function') delete item[key as keyof typeof item];
      }
      info.push([url, item]);
    }
    return info;
  }

  /**
   * 标记队列已变更并调度落盘：首次立即写，窗口内后续变更合并为一次写。
   * immediate 用于新增/暂停/清空等离散操作，跳过等待窗口；进度回调仍走合并写。
   */
  save(immediate = false) {
    this.cacheDirty = true;
    if (immediate) {
      if (this.cacheSaveTimer) {
        clearTimeout(this.cacheSaveTimer);
        this.cacheSaveTimer = null;
      }
      void this.flush();
      return;
    }
    if (this.cacheSaving || this.cacheSaveTimer) return;

    const elapsed = Date.now() - this.cacheLastSavedAt;
    if (elapsed >= CACHE_SAVE_INTERVAL) {
      void this.flush();
      return;
    }
    this.cacheSaveTimer = setTimeout(() => {
      this.cacheSaveTimer = null;
      void this.flush();
    }, CACHE_SAVE_INTERVAL - elapsed);
  }

  private async flush() {
    if (this.cacheSaving) return;
    this.cacheSaving = true;
    try {
      do {
        this.cacheDirty = false;
        // 队列体积大，沿用紧凑 JSON，不写缩进
        await writeJsonFileAtomic(this.cacheFile, this.clone(), 0);
        this.cacheLastSavedAt = Date.now();
      } while (this.cacheDirty);
    } catch (error) {
      logger.error('Save cache failed:', error);
      if (!this.cacheSaveTimer) {
        this.cacheSaveTimer = setTimeout(() => {
          this.cacheSaveTimer = null;
          void this.flush();
        }, 5000);
      }
    } finally {
      this.cacheSaving = false;
    }
  }

  /** 正常退出前同步落盘（覆盖 CLI 的 process.exit() 与 SIGTERM/SIGINT） */
  flushSync() {
    clearTimeout(this.cacheSaveTimer);
    this.cacheSaveTimer = null;
    if (!this.cacheDirty) return;
    try {
      writeJsonFileSyncAtomic(this.cacheFile, this.clone(), 0);
      this.cacheDirty = false;
      this.cacheLastSavedAt = Date.now();
    } catch (error) {
      logger.error('Flush cache on exit failed:', error);
    }
  }
}
