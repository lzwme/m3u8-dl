import {
  buildSourceUrl,
  downloadFfmpeg,
  FFMPEG_RELEASE,
  FFMPEG_SOURCES,
  getCustomMirrorSource,
  getManagedFfmpegPath,
  getFfmpegStatus as probeFfmpegStatus,
} from '../lib/ffmpeg-manager.js';
import { t } from '../lib/i18n.js';
import { clearFfmpegTestCache, logger } from '../lib/utils.js';
import type { FfmpegProgress, FfmpegSource, FfmpegStatus } from '../types/contract.js';

/** 是否为系统命令名（如 `ffmpeg`）：无路径分隔符的单个词。用于区分「命令名」与「文件路径」两种 ffmpegPath 写法。 */
export function isCommandName(value: string) {
  return !/[\\/]/.test(value) && /^[\w.-]+$/.test(value);
}

/** 组装 ffmpeg 下载源：自定义加速前缀优先，其后为内置镜像与官方源。返回的 url 已按 release 展开。 */
function resolveFfmpegSources(mirrorPrefix: string, release = FFMPEG_RELEASE, selectedId?: string): FfmpegSource[] {
  const custom = getCustomMirrorSource(mirrorPrefix);
  const all = [...(custom ? [custom] : []), ...FFMPEG_SOURCES];
  const ordered = selectedId
    ? [all.find(source => source.id === selectedId), ...all.filter(source => source.id !== selectedId)].filter(Boolean)
    : all;
  return ordered.map(source => ({ ...source, url: buildSourceUrl(source, release) }));
}

export interface FfmpegManagerOptions {
  /** 缓存目录，决定托管 ffmpeg 的安装位置 */
  cacheDir: string;
  /** 当前配置的 ffmpeg 路径（配置优先，其次托管路径，最后系统 PATH）。配置可在运行时变更，故用取值函数 */
  getConfiguredPath: () => string;
  /** 自定义下载加速前缀。配置可在运行时变更，故用取值函数 */
  getMirrorPrefix: () => string;
  /** 安装成功后的回调：把新路径写入配置 */
  onInstalled?: (path: string) => Promise<void> | void;
  /** 状态变化广播 */
  onStatus?: (status: FfmpegStatus) => void;
  /** 下载进度广播 */
  onProgress?: (progress: FfmpegProgress) => void;
}

/** ffmpeg 安装与探测的请求参数 */
export interface FfmpegDownloadRequest {
  sourceId?: string;
  url?: string;
  release?: string;
}

/**
 * ffmpeg 的按需安装与可用性探测。
 *
 * ffmpeg 是**可选组件**：不可用时只是相关功能受限，不应影响服务本身。
 * 这里把「探测、缓存、下载、取消」这一组状态与流程收敛到一处，
 * 服务端只负责路由与广播。
 */
export class FfmpegManager {
  private downloading = false;
  private abortController: AbortController | null = null;
  /** 已探测到的可执行文件路径，key 为配置路径 */
  private binCache = new Map<string, string>();

  constructor(private readonly options: FfmpegManagerOptions) {}

  /** 是否正在下载 */
  get isDownloading() {
    return this.downloading;
  }

  /** 当前 ffmpeg 检测状态（配置路径优先，其次托管路径，最后系统 PATH） */
  get status(): FfmpegStatus {
    return probeFfmpegStatus(this.options.getConfiguredPath(), this.options.cacheDir);
  }

  /** 下载源：自定义加速前缀优先，其后为内置镜像与官方源 */
  get sources(): FfmpegSource[] {
    return resolveFfmpegSources(this.options.getMirrorPrefix());
  }

  /**
   * 解析最终生效的 ffmpeg 路径：命中缓存时不再重复起子进程探测。
   * @param configured 当前配置的路径
   */
  resolveBin(configured: string) {
    const key = configured || '';
    if (this.binCache.has(key)) return this.binCache.get(key);
    const status = probeFfmpegStatus(key, this.options.cacheDir);
    const bin = status.available ? status.path : '';
    this.binCache.set(key, bin);
    return bin;
  }

  /** 配置或安装变化后清除 ffmpeg 相关缓存 */
  invalidateCache() {
    clearFfmpegTestCache();
    this.binCache.clear();
  }

  /** 取消正在进行的下载 */
  cancel() {
    this.abortController?.abort();
  }

  /**
   * 启动 ffmpeg 下载（异步执行，立即返回）。
   *
   * 下载成功后会调用 `onInstalled` 写入配置并广播新状态；
   * 失败或被取消时通过 `onProgress` 广播错误信息。
   */
  startDownload(request: FfmpegDownloadRequest, lang: string) {
    const release = request.release && /^b?[\d.]+$/.test(request.release) ? request.release : FFMPEG_RELEASE;

    // 候选源解析失败时同步抛出，由调用方转成 4xx 响应
    const candidates: FfmpegSource[] = request.url?.trim()
      ? [{ id: 'custom', label: 'custom', url: request.url.trim() }]
      : resolveFfmpegSources(this.options.getMirrorPrefix(), release, request.sourceId);

    const controller = new AbortController();
    this.downloading = true;
    this.abortController = controller;
    const targetPath = getManagedFfmpegPath(this.options.cacheDir);

    void (async () => {
      let lastError = '';
      try {
        for (const candidate of candidates) {
          if (controller.signal.aborted) break;
          try {
            this.invalidateCache();
            await downloadFfmpeg({
              url: candidate.url,
              targetPath,
              signal: controller.signal,
              onProgress: progress => this.options.onProgress?.({ ...progress, source: candidate.label }),
            });
            await this.options.onInstalled?.(targetPath);
            this.options.onStatus?.(this.status);
            return;
          } catch (error) {
            lastError = (error as Error).message || String(error);
            logger.warn(`[ffmpeg] 下载源 ${candidate.id} 失败:`, lastError);
          }
        }

        const message = controller.signal.aborted ? t('api.error.ffmpegCanceled', lang) : lastError;
        this.options.onProgress?.({ status: 'error', percent: 0, downloaded: 0, size: 0, speed: 0, message });
      } finally {
        this.downloading = false;
        this.abortController = null;
      }
    })();
  }
}
