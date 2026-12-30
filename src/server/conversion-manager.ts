import { randomUUID } from 'node:crypto';
import { existsSync, promises as fsPromises } from 'node:fs';
import { readJsonFileSync, writeJsonFileSyncAtomic } from './json-file.js';
import {
  buildOutputPath,
  type ConversionHandle,
  type ConversionTask,
  ConversionError,
  isAudioFormat,
  type OutputFormat,
  type Quality,
  resolveConversionInput,
  runConversion,
  validateFormat,
  validateQuality,
} from '../lib/converter.js';
import { logger } from '../lib/utils.js';

/** 同时进行的转换任务数上限 */
const MAX_CONCURRENT = 2;

export interface ConversionManagerOptions {
  /** 转换任务持久化文件 */
  filePath: string;
  /** 允许读取的根目录（下载目录与缓存目录） */
  getAllowedRoots: () => string[];
  /** 解析当前 ffmpeg 路径；返回空串表示不可用 */
  resolveFfmpeg: () => string;
  /** 状态变化回调，用于 WS 广播 */
  onChange?: (task: ConversionTask) => void;
  onProgress?: (id: string, percent: number) => void;
}

/**
 * 转换任务管理：持久化、并发控制、取消。
 *
 * 与下载队列完全独立——下载器不感知转码，转码也不改动下载任务。
 */
export class ConversionManager {
  private tasks = new Map<string, ConversionTask>();
  private running = new Set<string>();
  private handles = new Map<string, ConversionHandle>();
  private queue: string[] = [];

  constructor(private options: ConversionManagerOptions) {
    this.load();
  }

  private load() {
    try {
      const list = readJsonFileSync<ConversionTask[]>(this.options.filePath);
      if (!Array.isArray(list)) return;
      for (const task of list) {
        if (!task?.id) continue;
        // 上次运行中断的任务标记为失败，避免永远显示「转换中」
        if (task.status === 'converting') {
          task.status = 'failed';
          task.error = '服务重启，转换已中断';
          task.finishedAt = Date.now();
        }
        this.tasks.set(task.id, task);
      }
    } catch (error) {
      logger.error('[conversion] 加载失败:', error);
    }
  }

  private save() {
    try {
      writeJsonFileSyncAtomic(this.options.filePath, [...this.tasks.values()]);
    } catch (error) {
      logger.error('[conversion] 保存失败:', error);
    }
  }

  list() {
    return [...this.tasks.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  get(id: string) {
    return this.tasks.get(id);
  }

  create(input: { inputPath: string; format: string; quality?: string }): ConversionTask {
    const format = validateFormat(input.format);
    const quality = validateQuality(input.quality || 'medium');
    const inputPath = this.resolveInput(input.inputPath);

    const task: ConversionTask = {
      id: randomUUID(),
      inputPath,
      outputPath: buildOutputPath(inputPath, format),
      format,
      quality,
      status: 'pending',
      progress: 0,
      createdAt: Date.now(),
    };
    this.tasks.set(task.id, task);
    this.save();
    this.options.onChange?.(task);
    return task;
  }

  /** 校验输入路径在允许的根目录内 */
  private resolveInput(inputPath: string): string {
    const roots = this.options.getAllowedRoots();
    let lastError: unknown;
    for (const root of roots) {
      if (!root) continue;
      try {
        return resolveConversionInput(root, inputPath);
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError instanceof ConversionError) throw lastError;
    throw new ConversionError('输入文件不在允许的目录内');
  }

  start(id: string): ConversionTask {
    const task = this.tasks.get(id);
    if (!task) throw new ConversionError('任务不存在');
    if (task.status === 'converting') return task;
    if (task.status === 'done') return task;

    const ffmpeg = this.options.resolveFfmpeg();
    if (!ffmpeg) throw new ConversionError('ffmpeg 不可用，请先在设置中安装');

    task.status = 'pending';
    task.error = undefined;
    task.progress = 0;
    this.save();
    this.options.onChange?.(task);
    this.enqueue(id);
    return task;
  }

  private enqueue(id: string) {
    if (this.queue.includes(id)) return;
    this.queue.push(id);
    this.pump();
  }

  private pump() {
    while (this.running.size < MAX_CONCURRENT && this.queue.length) {
      const id = this.queue.shift();
      if (!id) break;
      const task = this.tasks.get(id);
      if (!task || task.status === 'converting') continue;
      void this.run(task);
    }
  }

  private async run(task: ConversionTask) {
    const ffmpeg = this.options.resolveFfmpeg();
    if (!ffmpeg) {
      task.status = 'failed';
      task.error = 'ffmpeg 不可用';
      task.finishedAt = Date.now();
      this.save();
      this.options.onChange?.(task);
      this.pump();
      return;
    }

    task.status = 'converting';
    task.startedAt = Date.now();
    task.progress = 0;
    this.running.add(task.id);
    this.save();
    this.options.onChange?.(task);

    try {
      const promise = runConversion(task, ffmpeg, percent => {
        task.progress = percent;
        this.options.onProgress?.(task.id, percent);
      });
      this.handles.set(task.id, { cancel: () => promise.cancel?.() });
      await promise;

      task.status = 'done';
      task.progress = 100;
      task.finishedAt = Date.now();
    } catch (error) {
      task.status = 'failed';
      task.error = (error as Error)?.message || String(error);
      task.finishedAt = Date.now();
    } finally {
      this.handles.delete(task.id);
      this.running.delete(task.id);
      this.save();
      this.options.onChange?.(task);
      this.pump();
    }
  }

  cancel(id: string): ConversionTask {
    const task = this.tasks.get(id);
    if (!task) throw new ConversionError('任务不存在');

    this.queue = this.queue.filter(item => item !== id);
    this.handles.get(id)?.cancel();

    if (task.status !== 'converting') {
      task.status = 'failed';
      task.error = '已取消';
      task.finishedAt = Date.now();
      this.save();
      this.options.onChange?.(task);
      this.pump();
    }
    return task;
  }

  remove(id: string): void {
    const task = this.tasks.get(id);
    if (!task) return;
    if (task.status === 'converting') this.cancel(id);
    this.queue = this.queue.filter(item => item !== id);
    this.tasks.delete(id);
    this.save();
    this.options.onChange?.({ ...task, status: 'failed', error: '已删除' });
  }

  /** 清理已完成的输出文件（不影响输入） */
  async cleanupCompleted(): Promise<number> {
    let removed = 0;
    for (const task of this.tasks.values()) {
      if (task.status !== 'done') continue;
      try {
        if (task.outputPath && existsSync(task.outputPath)) {
          // 只删自己生成的输出，不碰输入
          await fsPromises.rm(task.outputPath, { force: true });
          removed++;
        }
      } catch {
        // 忽略清理失败
      }
    }
    return removed;
  }
}

export type { ConversionTask, OutputFormat, Quality };
export { isAudioFormat };
