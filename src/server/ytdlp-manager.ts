import { existsSync } from 'node:fs';
import { getCustomMirrorSource, resolveDownloadSources } from '../lib/github-mirror.js';
import { t } from '../lib/i18n.js';
import { logger } from '../lib/utils.js';
import {
  clearYtDlpProbeCache,
  downloadYtDlp,
  getLatestYtDlpTag,
  getManagedYtDlpDir,
  getManagedYtDlpPath,
  getYtDlpBuild,
  getYtDlpSha256,
  getYtDlpSources,
  getYtDlpVersion,
  probeYtDlpStatus,
  YTDLP_REPO_PATH,
} from '../lib/ytdlp-manager.js';
import type { YtDlpProgress, YtDlpSource, YtDlpStatus } from '../types/contract.js';

export interface YtDlpManagerOptions {
  /** 缓存目录，决定托管 yt-dlp 的安装位置 */
  cacheDir: string;
  /** 当前配置的 yt-dlp 路径（可运行时变更） */
  getConfiguredPath: () => string;
  /** 自定义下载加速前缀 */
  getMirrorPrefix: () => string;
  /** 安装成功后的回调：把新路径写入配置并清缓存 */
  onInstalled?: (path: string) => Promise<void> | void;
  onStatus?: (status: YtDlpStatus) => void;
  onProgress?: (progress: YtDlpProgress) => void;
}

export interface YtDlpDownloadRequest {
  sourceId?: string;
  url?: string;
  /** 指定版本；缺省用最新版 */
  release?: string;
}

/**
 * yt-dlp 的按需安装与可用性探测。
 *
 * 结构与 FfmpegManager 对齐：下载在后台进行，进度与结果通过 WebSocket 广播。
 */
export class YtDlpManager {
  private downloading = false;
  private abortController: AbortController | null = null;
  private versionChecked = false;
  private latest = '';

  constructor(private options: YtDlpManagerOptions) {}

  /** 同步状态：仅在内部已有快照时使用，避免 fork 子进程阻塞事件循环。 */
  private cachedStatus: YtDlpStatus | null = null;

  /** 仅在尚无快照时探测一次。供需要在请求链路上读状态的方法前置调用。 */
  async ensureStatus(): Promise<YtDlpStatus> {
    if (this.cachedStatus && this.cachedStatus.probeState !== 'pending') return this.cachedStatus;
    return this.fetchStatus();
  }

  /** 异步探测状态（请求链路用这个）。结果会缓存，供同步读取。 */
  async fetchStatus(): Promise<YtDlpStatus> {
    try {
      const status = await probeYtDlpStatus(this.options.getConfiguredPath(), this.options.cacheDir);
      this.cachedStatus = this.withLatest(status);
    } catch (error) {
      // 探测整体异常（非单路径失败）时，返回 failed 而不是 available:false，
      // 否则 UI 会把「检测出错」误报成「未安装」
      this.cachedStatus = this.withLatest({
        ...this.placeholderStatus(),
        probeState: 'failed',
        probeError: (error as Error)?.message || String(error),
      });
    }
    return this.cachedStatus;
  }

  private withLatest(status: YtDlpStatus): YtDlpStatus {
    return {
      ...status,
      latestVersion: this.latest || (this.versionChecked ? status.version : ''),
    };
  }

  /** 未探测时的占位状态：标明 pending，避免被当成「未安装」。 */
  private placeholderStatus(): YtDlpStatus {
    const build = getYtDlpBuild();
    return {
      available: false,
      version: '',
      path: '',
      source: 'none',
      managedPath: getManagedYtDlpPath(this.options.cacheDir),
      managedExists: false,
      managedUpdatable: Boolean(build),
      platformSupported: Boolean(build),
      latestVersion: this.latest,
      probeState: 'pending',
    };
  }

  /** 已有快照时直接返回；否则返回 pending 占位状态（字段完整，不阻塞）。 */
  get status(): YtDlpStatus {
    if (this.cachedStatus) return this.cachedStatus;
    this.cachedStatus = this.placeholderStatus();
    return this.cachedStatus;
  }

  get isDownloading(): boolean {
    return this.downloading;
  }

  /** 组装下载源：自定义前缀优先，其后为内置镜像与官方源。 */
  /**
   * 组装下载源：自定义前缀 → 内置镜像 → 官方源。
   *
   * 自定义前缀支持三种写法（与 ffmpeg 一致）：代理前缀、含 github.com 的
   * 镜像根、完整发布目录。`selectedId` 把用户选中的源提到首位优先尝试。
   */
  resolveSources(release = this.latest || 'latest', selectedId?: string): YtDlpSource[] {
    const build = getYtDlpBuild();
    const base = getYtDlpSources();
    const custom = getCustomMirrorSource(this.options.getMirrorPrefix(), { repoPath: YTDLP_REPO_PATH });
    const all = resolveDownloadSources([...(custom ? [custom] : []), ...base], selectedId);
    return all.map(source => ({
      ...source,
      url: build ? source.url.replace('{release}', release).replace('{asset}', build.asset) : source.url,
    }));
  }

  /** 重新探测，并异步刷新最新版本号。 */
  async refreshStatus(lang?: string): Promise<YtDlpStatus> {
    const status = await this.fetchStatus();
    this.options.onStatus?.(status);
    if (!this.versionChecked) void this.loadLatest(lang);
    return status;
  }

  private async loadLatest(lang?: string) {
    try {
      const tag = await getLatestYtDlpTag();
      this.versionChecked = true;
      if (tag) {
        this.latest = tag;
        this.options.onStatus?.(this.status);
      }
    } catch (error) {
      this.versionChecked = true;
      logger.debug('[ytdlp] 查询最新版本失败:', (error as Error)?.message || error);
      void lang;
    }
  }

  /** 在后台开始下载；立即返回，进度与结果经 WebSocket 广播。 */
  startDownload(body: YtDlpDownloadRequest = {}, lang?: string): void {
    if (this.downloading) throw new Error(t('api.error.ytdlpBusy', lang));
    const build = getYtDlpBuild();
    if (!build) throw new Error(t('api.error.ytdlpPlatformUnsupported', lang));

    // 用已有快照判断，避免在请求链路上同步 fork 子进程（yt-dlp 启动需数秒）。
    // 快照缺失时视为未知，允许下载；重复安装由调用方控制 release/url。
    const status = this.cachedStatus;
    if (status?.available && status.source === 'managed' && !body.release && !body.url) {
      throw new Error(t('api.error.ytdlpManagedExists', lang));
    }

    this.downloading = true;
    this.abortController = new AbortController();
    const { signal } = this.abortController;

    void (async () => {
      try {
        const tag = body.release?.trim() || this.latest || (await getLatestYtDlpTag());
        if (!tag) throw new Error(t('api.error.ytdlpReleaseNotFound', lang));

        const targetPath = getManagedYtDlpPath(this.options.cacheDir);
        const sources = this.resolveSources(tag, body.sourceId);
        // 显式指定 URL 时只试它，否则按源顺序自动重试
        const candidates = body.url?.trim() ? [{ id: 'custom', label: '自定义地址', url: body.url.trim() }] : sources;

        const expectedSha256 = await getYtDlpSha256(tag, build.asset);
        if (!expectedSha256) logger.warn('[ytdlp] 未能获取 SHA-256，本次安装将跳过完整性校验');

        let lastError: unknown;
        for (const source of candidates) {
          if (signal.aborted) throw new Error('cancelled');
          // 下载过程中每收到一个 chunk 都会回调，直接转发会让 WS 每秒收到上千条消息。
          // 这里节流：状态变化（进入校验/安装/完成）立即推，纯下载进度最多 5 次/秒。
          let lastEmit = 0;
          let lastStatus = '';
          const emit = (progress: YtDlpProgress) => {
            const now = Date.now();
            const statusChanged = progress.status !== lastStatus;
            if (!statusChanged && now - lastEmit < 200) return;
            lastEmit = now;
            lastStatus = progress.status;
            this.options.onProgress?.({ ...progress, source: source.label });
          };
          try {
            await downloadYtDlp({
              url: source.url,
              targetPath,
              signal,
              expectedSha256,
              onProgress: emit,
            });

            // 安装后必须清缓存，否则读到的还是旧二进制的版本
            clearYtDlpProbeCache();
            await this.options.onInstalled?.(targetPath);
            this.latest = tag;
            const installed = await this.fetchStatus();
            this.options.onStatus?.({ ...installed, available: true, version: installed.version || tag });
            return;
          } catch (error) {
            lastError = error;
            logger.warn(`[ytdlp] 下载源失败(${source.id}):`, (error as Error)?.message || error);
          }
        }
        throw lastError instanceof Error ? lastError : new Error(String(lastError));
      } catch (error) {
        const message = (error as Error)?.message || String(error);
        this.options.onProgress?.({ status: 'error', percent: 0, downloaded: 0, size: 0, speed: 0, message });
      } finally {
        this.downloading = false;
        this.abortController = null;
      }
    })();
  }

  /** 校验用户填写的路径是否是可用的 yt-dlp。 */
  validatePath(filepath: string): boolean {
    const trimmed = filepath.trim();
    if (!trimmed) return false;
    // 允许 `yt-dlp` 这类命令名；有路径分隔符时必须是真实存在的文件
    if (/[\\/]/.test(trimmed) && !existsSync(trimmed)) return false;
    return Boolean(getYtDlpVersion(trimmed));
  }

  /** 主动查询最新版本（供 /api/ytdlp/latest 使用）。 */
  async fetchLatest(): Promise<string> {
    const tag = await getLatestYtDlpTag();
    if (tag) this.latest = tag;
    this.versionChecked = true;
    return tag || this.latest;
  }

  /** 取消进行中的下载。 */
  cancel(): boolean {
    if (!this.downloading || !this.abortController) return false;
    this.abortController.abort();
    this.downloading = false;
    this.abortController = null;
    this.options.onProgress?.({ status: 'error', percent: 0, downloaded: 0, size: 0, speed: 0, message: '已取消' });
    return true;
  }

  /** 托管目录与当前平台支持情况，供前端提示。 */
  get installInfo() {
    return {
      dir: getManagedYtDlpDir(this.options.cacheDir),
      path: getManagedYtDlpPath(this.options.cacheDir),
      platformSupported: Boolean(getYtDlpBuild()),
      asset: getYtDlpBuild()?.asset || '',
      exists: existsSync(getManagedYtDlpPath(this.options.cacheDir)),
    };
  }
}
