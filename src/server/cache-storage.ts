import { promises as fsPromises } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { md5, mkdirp } from '@lzwme/fe-utils';
import type { CacheCleanupResult, StorageUsage } from '../types/contract.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_DIR_NAME_RE = /^[a-f0-9]{32}$/i;

export interface CacheDirectoryUsage {
  path: string;
  size: number;
  lastModified: number;
}

/** 扫描受保护路径所需的任务最小信息 */
export interface CacheStorageItem {
  url: string;
  status?: string;
  cacheDir?: string;
  cacheDirs?: string[];
}

export interface CacheStorageManagerOptions {
  /** 缓存根目录 */
  cacheDir: string;
  /** 过期分片缓存保留天数，0 表示不自动清理 */
  getRetentionDays: () => number;
  /** 当前任务列表（用于计算未完成任务占用的受保护目录） */
  getItems: () => Iterable<CacheStorageItem>;
}

/** 统计目录真实文件大小与最近修改时间；不跟随符号链接，避免扫描到缓存目录之外。 */
async function inspectCacheDirectory(directory: string): Promise<CacheDirectoryUsage> {
  let size = 0;
  let lastModified = 0;

  async function walk(path: string) {
    try {
      const stats = await fsPromises.lstat(path);
      lastModified = Math.max(lastModified, stats.mtimeMs);
      if (stats.isFile()) size += stats.size;
      if (!stats.isDirectory()) return;

      const entries = await fsPromises.readdir(path);
      for (const entry of entries) await walk(resolve(path, entry));
    } catch (error) {
      // 下载完成或并行清理可能使文件在扫描期间消失
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  await walk(directory);
  return { path: directory, size, lastModified };
}

/** 分片缓存目录的用量统计与过期清理。 */
export class CacheStorageManager {
  /** 手动与定时清理共享同一任务，避免并发扫描和重复删除 */
  private cacheCleanupPromise: Promise<CacheCleanupResult> | null = null;

  constructor(private readonly options: CacheStorageManagerOptions) {}

  /** 未完成任务可恢复下载所需的缓存。仅接受缓存根目录下的 URL 哈希目录，避免误保护或误删其他文件。 */
  getProtectedCachePaths() {
    const root = resolve(this.options.cacheDir);
    const protectedPaths = new Set<string>();
    const addPath = (path: string) => {
      if (!path) return;
      const relativePath = relative(root, resolve(path));
      const cacheDirName = relativePath.split(sep)[0];
      // 附属音轨会登记嵌套目录，实际删除单位是其缓存根下的顶层哈希目录
      if (
        !cacheDirName ||
        relativePath === '..' ||
        relativePath.startsWith(`..${sep}`) ||
        isAbsolute(relativePath) ||
        !CACHE_DIR_NAME_RE.test(cacheDirName)
      ) {
        return;
      }
      protectedPaths.add(resolve(root, cacheDirName));
    };

    for (const item of this.options.getItems()) {
      if (item.status === 'done') continue;
      addPath(item.cacheDir);
      for (const path of item.cacheDirs || []) addPath(path);
      // 尚未产生首个进度回调时还没有实际路径，先按原始任务地址保护默认目录
      addPath(resolve(root, md5(item.url, false)));
    }
    return protectedPaths;
  }

  async inspectStorage(): Promise<{ usage: StorageUsage; cleanable: CacheDirectoryUsage[] }> {
    const root = resolve(this.options.cacheDir);
    mkdirp(root);
    const retentionDays = Math.max(0, Math.floor(Number(this.options.getRetentionDays()) || 0));
    const cutoff = Date.now() - retentionDays * DAY_MS;
    const protectedPaths = this.getProtectedCachePaths();
    const cleanable: CacheDirectoryUsage[] = [];
    let cacheSize = 0;
    let cacheDirectoryCount = 0;
    let protectedSize = 0;
    let cleanableSize = 0;

    const entries = await fsPromises.readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !CACHE_DIR_NAME_RE.test(entry.name)) continue;
      const directory = await inspectCacheDirectory(resolve(root, entry.name));
      cacheSize += directory.size;
      cacheDirectoryCount++;

      if (protectedPaths.has(directory.path)) {
        protectedSize += directory.size;
      } else if (retentionDays > 0 && directory.lastModified < cutoff) {
        cleanable.push(directory);
        cleanableSize += directory.size;
      }
    }

    const disk = await fsPromises.statfs(root);
    return {
      usage: {
        cacheSize,
        cacheDirectoryCount,
        protectedSize,
        cleanableSize,
        cleanableDirectoryCount: cleanable.length,
        retentionDays,
        diskFree: disk.bavail * disk.bsize,
        diskTotal: disk.blocks * disk.bsize,
      },
      cleanable,
    };
  }

  cleanupExpiredCache(): Promise<CacheCleanupResult> {
    if (this.cacheCleanupPromise) return this.cacheCleanupPromise;

    this.cacheCleanupPromise = (async () => {
      const { cleanable } = await this.inspectStorage();
      let removedSize = 0;
      let removedDirectoryCount = 0;
      const errors: string[] = [];

      for (const directory of cleanable) {
        // 扫描可能耗时较长，删除前再次确认任务没有开始复用该目录
        if (this.getProtectedCachePaths().has(directory.path)) continue;
        try {
          await fsPromises.rm(directory.path, { recursive: true, force: true });
          removedSize += directory.size;
          removedDirectoryCount++;
        } catch (error) {
          errors.push(`${directory.path}: ${(error as Error).message}`);
        }
      }

      const { usage } = await this.inspectStorage();
      return { usage, removedSize, removedDirectoryCount, errors };
    })().finally(() => {
      this.cacheCleanupPromise = null;
    });

    return this.cacheCleanupPromise;
  }
}
