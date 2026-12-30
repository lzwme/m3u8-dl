import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { isWithinRoot } from './safe-path.js';

/**
 * 格式转换：复用已安装的 ffmpeg，把已有媒体文件转成目标格式。
 *
 * 与下载链路解耦——下载器只负责「拿到文件」，转码是独立能力。
 */

/** 允许的输出格式。白名单而非任意字符串，避免把用户输入拼进命令行 */
export const VIDEO_FORMATS = ['mp4', 'mkv', 'webm', 'mov', 'avi'] as const;
export const AUDIO_FORMATS = ['mp3', 'aac', 'flac', 'wav', 'm4a', 'ogg'] as const;
export const ALL_FORMATS = [...VIDEO_FORMATS, ...AUDIO_FORMATS] as const;
export type OutputFormat = (typeof ALL_FORMATS)[number];

export const QUALITY_OPTIONS = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITY_OPTIONS)[number];

export type ConversionStatus = 'pending' | 'converting' | 'done' | 'failed';

export interface ConversionTask {
  id: string;
  /** 输入文件绝对路径 */
  inputPath: string;
  /** 输出文件绝对路径 */
  outputPath: string;
  format: OutputFormat;
  quality: Quality;
  status: ConversionStatus;
  progress: number;
  /** 失败原因，仅在 failed 时有值 */
  error?: string;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface ConversionProgress {
  id: string;
  percent: number;
}

export class ConversionError extends Error {}

export function isAudioFormat(format: string): boolean {
  return (AUDIO_FORMATS as readonly string[]).includes(format);
}

export function validateFormat(format: string): OutputFormat {
  const normalized = String(format || '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  if (!(ALL_FORMATS as readonly string[]).includes(normalized)) {
    throw new ConversionError(`不支持的输出格式：${format}`);
  }
  return normalized as OutputFormat;
}

export function validateQuality(quality: string): Quality {
  const normalized = String(quality || 'medium').trim().toLowerCase();
  if (!(QUALITY_OPTIONS as readonly string[]).includes(normalized)) {
    throw new ConversionError(`不支持的画质：${quality}`);
  }
  return normalized as Quality;
}

/**
 * 在转换根目录内解析输入文件。
 *
 * 输入只能来自下载目录/缓存目录，不能任意指定路径：否则等于提供一个
 * 「用本机 ffmpeg 读任意文件」的接口。
 */
export function resolveConversionInput(root: string, inputPath: string): string {
  if (!inputPath || typeof inputPath !== 'string') throw new ConversionError('缺少输入文件');
  if (inputPath.includes('\0')) throw new ConversionError('输入路径包含非法字符');

  const absolute = resolve(inputPath);
  if (!isWithinRoot(root, absolute)) {
    throw new ConversionError('输入文件不在允许的目录内');
  }
  if (!existsSync(absolute)) throw new ConversionError('输入文件不存在');
  return absolute;
}

/** 生成输出路径：与输入同目录，文件名加 `_converted` 后缀 */
export function buildOutputPath(inputPath: string, format: OutputFormat): string {
  const dir = dirname(inputPath);
  const base = basename(inputPath, extname(inputPath));
  return join(dir, `${base}_converted.${format}`);
}

/** 画质 → ffmpeg 参数 */
function qualityArgs(format: OutputFormat, quality: Quality): string[] {
  if (isAudioFormat(format)) {
    // 音频用码率控制
    const bitrate = quality === 'high' ? '192k' : quality === 'low' ? '96k' : '128k';
    return ['-b:a', bitrate];
  }
  // 视频用 CRF：数字越小质量越高、体积越大
  const crf = quality === 'high' ? '20' : quality === 'low' ? '28' : '24';
  return ['-c:v', 'libx264', '-crf', crf, '-preset', 'medium', '-c:a', 'aac', '-b:a', '128k'];
}

/**
 * 执行转换。
 *
 * 用 spawn 而非 exec：输出走 stderr 逐行解析进度，且不经过 shell，
 * 避免路径里的特殊字符被解释。
 */
export interface ConversionHandle {
  /** 请求取消；Promise 会以 ConversionError 拒绝 */
  cancel(): void;
}

export function runConversion(
  task: ConversionTask,
  ffmpegBin: string,
  onProgress?: (percent: number) => void
): Promise<void> & { cancel?: () => void } {
  const args = [
    '-y',
    '-i',
    task.inputPath,
    ...qualityArgs(task.format, task.quality),
    '-movflags',
    '+faststart',
    task.outputPath,
  ];

  // 取消器在 Promise executor 里赋值，但 executor 同步执行时 promise 尚未初始化，
  // 因此先用一个容器承接，最后再挂到返回的 Promise 上。
  let cancelFn: (() => void) | undefined;

  const promise = new Promise<void>((resolvePromise, reject) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (error) {
      reject(error);
      return;
    }

    let stderr = '';
    let totalSeconds = 0;
    let cancelled = false;

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      // 只保留尾部，避免长视频日志撑爆内存
      if (stderr.length > 64 * 1024) stderr = stderr.slice(-64 * 1024);

      // 时长：Duration: 00:12:34.56
      const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
      if (duration) {
        totalSeconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
      }

      // 当前进度：time=00:01:23.45
      const time = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
      if (time && totalSeconds > 0 && onProgress) {
        const current = Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]);
        onProgress(Math.min(100, Math.round((current / totalSeconds) * 100)));
      }
    });

    child.on('error', error => reject(error));
    child.on('close', code => {
      if (cancelled) {
        reject(new ConversionError('转换已取消'));
        return;
      }
      if (code !== 0 || !existsSync(task.outputPath)) {
        const detail = stderr.split('\n').filter(Boolean).slice(-3).join(' ');
        reject(new ConversionError(detail || `ffmpeg 退出码 ${code}`));
        return;
      }
      resolvePromise();
    });

    cancelFn = () => {
      cancelled = true;
      child.kill('SIGTERM');
    };
  });

  (promise as Promise<void> & { cancel?: () => void }).cancel = () => cancelFn?.();
  return promise;
}
