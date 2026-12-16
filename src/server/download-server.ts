import { existsSync, promises as fsPromises, renameSync, writeFileSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { assign, concurrency, formatByteSize, getUrlParams, md5, mkdirp } from '@lzwme/fe-utils';
import { cyan, gray, green, red } from 'console-log-colors';
import type { Express, Request } from 'express';
import type { WebSocketServer } from 'ws';
import { getCollectionDetail, normalizeCollectionApiInput, searchCollectionSites } from '../lib/collection-search.js';
import type { CollectionSearchSiteTarget } from '../lib/collection-search.js';
import { applyEpisodeNumbering } from '../lib/episode-numbering.js';
import { getFfmpegVersion, getLatestFfmpegRelease } from '../lib/ffmpeg-manager.js';
import { fileDownload } from '../lib/file-download.js';
import { formatOptions } from '../lib/format-options.js';
import { getM3u8Urls } from '../lib/getM3u8Urls.js';
import { getLang, LANG_CODES, t } from '../lib/i18n.js';
import { initProxy } from '../lib/init-proxy.js';
import { m3u8DLStop, m3u8Download } from '../lib/m3u8-download.js';
import { sendNotification } from '../lib/notifier.js';
import { checkFileExists, headersToText, logger, resolveHeaders } from '../lib/utils.js';
import type { CacheCleanupResult, ServerConfig, ServerInfo, StorageUsage, TaskItem } from '../types/contract.js';
import type { M3u8DLOptions, M3u8DLResult, M3u8WorkerPool, TsItemInfo } from '../types/m3u8.js';
import { VideoParser } from '../video-parser/index.js';
import { getYtDlpVersion } from '../video-parser/parsers/ytdlp-parser.js';
import { FfmpegManager } from './ffmpeg-manager.js';
import { SearchApiManager } from './search-api-manager.js';
import { SubscriptionManager } from './subscription-manager.js';

interface DLServerOptions {
  port?: number;
  cacheDir?: string;
  configPath?: string;
  debug?: boolean;
  /** 登录 token，默认取环境变量 DS_SECRET */
  token?: string;
  /** 是否限制文件访问(localplay视频资源等仅可读取下载和缓存目录) */
  limitFileAccess?: boolean;
}

interface CacheItem extends Omit<TaskItem, 'options' | 'dlOptions'> {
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

const rootDir = resolve(__dirname, '../..');
/** 队列落盘最小间隔：批量任务/分片进度会高频触发变更，窗口内合并为一次写 */
const CACHE_SAVE_INTERVAL = 1000;
const CACHE_CLEANUP_INTERVAL = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_DIR_NAME_RE = /^[a-f0-9]{32}$/i;

/** 是否为系统命令名（如 `ffmpeg`）：无路径分隔符的单个词。用于区分「命令名」与「文件路径」两种 ffmpegPath 写法。 */
function isCommandName(value: string) {
  return !/[\\/]/.test(value) && /^[\w.-]+$/.test(value);
}

interface CacheDirectoryUsage {
  path: string;
  size: number;
  lastModified: number;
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

/** 返回其他设备可访问的本机地址；排除回环、链路本地与通配地址。 */
function getLocalAccessUrls(port: number) {
  const privatePattern = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  const addresses = new Set<string>();

  for (const interfaces of Object.values(networkInterfaces())) {
    for (const info of interfaces || []) {
      if (info.internal || info.family !== 'IPv4' || info.address.startsWith('169.254.') || info.address === '0.0.0.0') continue;
      addresses.add(info.address);
    }
  }

  return [...addresses]
    .sort((a, b) => Number(privatePattern.test(b)) - Number(privatePattern.test(a)) || a.localeCompare(b))
    .map(address => `http://${address}:${port}`);
}

let processGuardInstalled = false;

/**
 * 安装进程级兜底。
 *
 * 单个下载任务的异常不应导致整个服务进程退出：此前任何未捕获的异常都会终止进程，
 * 在 Docker 等编排环境下会被重启策略拉起，形成"容器反复重启"的故障（见 issue #41）。
 * 这里只记录异常并继续运行，避免单个坏任务带走整个服务。
 */
function installProcessGuard() {
  if (processGuardInstalled) return;
  processGuardInstalled = true;

  process.on('uncaughtException', error => {
    logger.error('[uncaughtException]', (error as Error)?.stack || (error as Error)?.message || error);
  });
  process.on('unhandledRejection', reason => {
    logger.error('[unhandledRejection]', (reason as Error)?.stack || (reason as Error)?.message || reason);
  });
}

export class DLServer {
  app: Express = null;
  wss: WebSocketServer | null = null;
  /** DS 参数 */
  options: DLServerOptions = {
    port: Number(process.env.DS_PORT) || 6600,
    cacheDir: process.env.DS_CACHE_DIR || resolve(homedir(), '.m3u8-dl/cache'),
    token: process.env.DS_SECRET || process.env.DS_TOKEN || '',
    debug: process.env.DS_DEBUG === '1',
    limitFileAccess: ['1', 'true'].includes(process.env.DS_LIMTE_FILE_ACCESS),
  };
  private serverInfo: ServerInfo = {
    version: '',
    ariang: false,
    accessUrls: [],
  };
  private cfg = {
    /** 支持 web 设置修改的参数 */
    webOptions: {
      /** 最多同时下载数量。超过改值则设置为 pending */
      maxDownloads: 3,
      /** 过期分片缓存保留天数，0 表示不自动清理 */
      cacheRetentionDays: Math.max(0, Math.floor(Number(process.env.DS_CACHE_RETENTION_DAYS) || 0)),
      /** 是否显示预览按钮 */
      showPreview: true,
      /** 是否显示边下边播按钮 */
      showLocalPlay: true,
      /** 自定义国内加速前缀，用于拼接 ffmpeg-static 官方下载地址 */
      ffmpegMirrorPrefix: process.env.DS_FFMPEG_MIRROR_PREFIX || '',
      /** 任务完成/失败通知 */
      notifyType: (process.env.DS_NOTIFY_TYPE || '') as ServerConfig['notifyType'],
      notifyEvents: (process.env.DS_NOTIFY_EVENTS || 'all') as ServerConfig['notifyEvents'],
      notifyWebhookUrl: process.env.DS_NOTIFY_WEBHOOK_URL || '',
      notifyBarkUrl: process.env.DS_NOTIFY_BARK_URL || '',
      notifyTelegramToken: process.env.DS_NOTIFY_TELEGRAM_TOKEN || '',
      notifyTelegramChatId: process.env.DS_NOTIFY_TELEGRAM_CHAT_ID || '',
      notifyFeishuUrl: process.env.DS_NOTIFY_FEISHU_URL || '',
      notifyWecomUrl: process.env.DS_NOTIFY_WECOM_URL || '',
      /** 侧栏中隐藏的导航项 key；下载管理、已完成、配置设置为固定项不可隐藏 */
      sidebarHiddenItems: [] as string[],
    },
    /** download 下载默认参数 */
    dlOptions: {
      debug: process.env.DS_DEBUG === '1',
      saveDir: process.env.DS_SAVE_DIR || './downloads',
      threadNum: 4,
      maxSpeed: 0,
      // 0：必须全部分片成功才合并；大于 0 时允许按失败率产出 .partial 文件
      maxFailedRatio: 0,
      ffmpegPath: process.env.DS_FFMPEG_PATH || undefined,
      ytDlpPath: process.env.DS_YTDLP_PATH || process.env.YTDLP_PATH || undefined,
      downloadBackend: process.env.DS_DOWNLOAD_BACKEND === 'aria2' ? 'aria2' : 'builtin',
      aria2RpcUrl: process.env.DS_ARIA2_RPC_URL || 'http://127.0.0.1:6800/jsonrpc',
      aria2Secret: process.env.DS_ARIA2_SECRET || '',
      // 代理配置改为字符串模式：'custom', 'system', 'disabled'
      proxyMode: process.env.DS_PROXY_MODE || 'system',
      proxyUrl: process.env.DS_PROXY_URL || undefined,
      noProxy: process.env.DS_NO_PROXY || undefined,
    } as M3u8DLOptions,
  };
  /** 下载任务缓存 */
  private dlCache = new Map<string, CacheItem>();
  private subscriptionManager: SubscriptionManager;
  /** 手动与定时清理共享同一任务，避免并发扫描和重复删除 */
  private cacheCleanupPromise: Promise<CacheCleanupResult> | null = null;
  /** 正在下载的任务数量 */
  private get downloading() {
    return Array.from(this.dlCache.values()).filter(item => item.status === 'resume').length;
  }
  /** ffmpeg 的按需安装与可用性探测 */
  private ffmpegManager: FfmpegManager;
  /** 采集 API 配置管理 */
  private searchApiManager: SearchApiManager;
  constructor(opts: DLServerOptions = {}) {
    opts = Object.assign(this.options, opts);
    opts.cacheDir = resolve(opts.cacheDir);
    if (!opts.configPath) opts.configPath = resolve(opts.cacheDir, 'config.json');
    this.searchApiManager = new SearchApiManager(resolve(opts.cacheDir, 'api-sites.json'));
    this.searchApiManager.load();

    if (opts.token) opts.token = md5(opts.token.trim()).slice(0, 8);
    this.ffmpegManager = new FfmpegManager({
      cacheDir: opts.cacheDir,
      getConfiguredPath: () => this.cfg.dlOptions.ffmpegPath || '',
      getMirrorPrefix: () => this.cfg.webOptions.ffmpegMirrorPrefix || '',
      onInstalled: async path => {
        await this.saveConfig({ ffmpegPath: path } as M3u8DLOptions);
      },
      onStatus: status => this.wsSend('ffmpegStatus', status),
      onProgress: progress => this.wsSend('ffmpegProgress', progress),
    });
    installProcessGuard();
    process.on('exit', () => this.flushCacheSync());
    process.once('SIGINT', () => {
      this.flushCacheSync();
      process.exit(0);
    });
    process.once('SIGTERM', () => {
      this.flushCacheSync();
      process.exit(0);
    });
    this.init();
  }
  private async init() {
    const pkgFile = resolve(rootDir, 'package.json');
    if (await checkFileExists(pkgFile)) {
      const pkg = JSON.parse(await fsPromises.readFile(pkgFile, 'utf8'));
      this.serverInfo.version = pkg.version;
    }
    this.serverInfo.ariang = await checkFileExists(resolve(rootDir, 'client/ariang/index.html'));

    await this.loadConfig();
    if (this.cfg.dlOptions.debug) logger.updateOptions({ levelType: 'debug' });
    // 加载外部解析器插件：CLI 由 commander 的 preAction 钩子加载，服务端必须显式加载，
    // 否则 WebUI 提交的任务无法命中外部解析器
    await this.loadParserPlugins();
    await this.loadCache();
    this.subscriptionManager = new SubscriptionManager({
      filePath: resolve(this.options.cacheDir, 'subscriptions.json'),
      hasTask: url => this.dlCache.has(url),
      startDownload: (url, options) => this.startDownload(url, options),
    });
    this.subscriptionManager.load();
    await this.createApp();
    this.initRouters();
    // 重启后 pending 任务无人触发：主动调度一次，后续由完成回调接力（issue #47）
    this.startNextPending();
    this.subscriptionManager.startScheduler();

    const runCacheCleanup = () => {
      if (this.cfg.webOptions.cacheRetentionDays <= 0) return;
      void this.cleanupExpiredCache()
        .then(result => {
          if (result.removedDirectoryCount) {
            logger.info(`已清理 ${result.removedDirectoryCount} 个过期缓存目录，释放 ${formatByteSize(result.removedSize)}`);
          }
          for (const error of result.errors) logger.error('[cache:cleanup]', error);
        })
        .catch(error => logger.error('[cache:cleanup]', (error as Error).message));
    };
    runCacheCleanup();
    const cacheCleanupTimer = setInterval(runCacheCleanup, CACHE_CLEANUP_INTERVAL);
    cacheCleanupTimer.unref();

    logger.debug('Server initialized', 'cacheSize:', this.dlCache.size, this.options, this.cfg.dlOptions);

    // 初始化 global-agent 代理
    initProxy(this.cfg.dlOptions);
  }

  /**
   * 外部解析器插件来源。
   *
   * 环境变量 M3U8DL_PARSER_PLUGINS（逗号分隔）是文档化的入口，
   * config.json 中的 dlOptions.parserPlugin 作为补充，二者会合并去重。
   */
  private parserPluginSpecifiers(): string[] {
    const fromEnv = (process.env.M3U8DL_PARSER_PLUGINS || '').split(',');
    const fromConfig = this.cfg.dlOptions.parserPlugin;
    const fromConfigList = Array.isArray(fromConfig) ? fromConfig : String(fromConfig || '').split(',');
    return [...new Set([...fromEnv, ...fromConfigList].map(item => String(item).trim()).filter(Boolean))];
  }

  /**
   * 加载外部解析器插件。
   *
   * 插件加载失败只记录日志，不影响服务启动（未配置插件时不做任何处理）。
   */
  private async loadParserPlugins() {
    const specifiers = this.parserPluginSpecifiers();
    if (!specifiers.length) return;

    const lang = getLang();
    try {
      const results = await VideoParser.loadPlugins(specifiers);
      for (const result of results) {
        if (result.loaded) logger.info(t('parser.plugin.loaded', lang, { name: result.name, specifier: result.specifier }));
        else logger.error(t('parser.plugin.loadFailed', lang, { specifier: result.specifier, error: result.error }));
      }
    } catch (error) {
      logger.error('[parser] 加载解析器插件失败:', (error as Error)?.message || error);
    }
  }
  private async loadCache() {
    const cacheFile = resolve(this.options.cacheDir, 'cache.json');

    if (!(await checkFileExists(cacheFile))) return;

    try {
      const content = await fsPromises.readFile(cacheFile, 'utf8');
      if (!content.trim()) return;
      (JSON.parse(content) as [string, CacheItem][]).forEach(([url, item]) => {
        if (item.status === 'resume') item.status = 'pause';
        this.dlCache.set(url, item);
      });
    } catch (error) {
      logger.error('Load cache failed, backup and start with empty queue:', error);
      await fsPromises.rename(cacheFile, `${cacheFile}.broken-${Date.now()}`).catch((): void => void 0);
      return;
    }
    this.checkDLFileIsExists();
  }
  private checkDLFileLaest = 0;
  private checkDLFileTimer: NodeJS.Timeout = null;
  private async checkDLFileIsExists() {
    const now = Date.now();
    const interval = 1000 * 60;

    clearTimeout(this.checkDLFileTimer);
    const delay = this.checkDLFileLaest + interval - now;
    if (delay > 0) {
      this.checkDLFileTimer = setTimeout(() => {
        this.checkDLFileIsExists();
      }, delay + 100);
      return;
    }

    const tasks = [...this.dlCache.values()].map(item => () => this.checkItemStatus(item));
    await concurrency(tasks, 3);
    this.checkDLFileLaest = now;
  }
  private async checkItemStatus(item: CacheItem) {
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
  dlCacheClone() {
    const info: [string, CacheItem][] = [];
    for (const [url, v] of this.dlCache) {
      const { workPoll, ...item } = v;
      for (const [key, value] of Object.entries(item)) {
        if (typeof value === 'function') delete item[key as keyof typeof item];
      }
      info.push([url, item]);
    }
    return info;
  }
  private cacheSaveTimer: NodeJS.Timeout = null;
  private cacheLastSavedAt = 0;
  private cacheSaving = false;
  private cacheDirty = false;

  /**
   * 标记队列已变更并调度落盘：首次立即写，窗口内后续变更合并为一次写。
   * immediate 用于新增/暂停/清空等离散操作，跳过等待窗口；进度回调仍走合并写。
   */
  public saveCache(immediate = false) {
    this.cacheDirty = true;
    if (immediate) {
      if (this.cacheSaveTimer) {
        clearTimeout(this.cacheSaveTimer);
        this.cacheSaveTimer = null;
      }
      void this.flushCache();
      return;
    }
    if (this.cacheSaving || this.cacheSaveTimer) return;

    const elapsed = Date.now() - this.cacheLastSavedAt;
    if (elapsed >= CACHE_SAVE_INTERVAL) {
      void this.flushCache();
      return;
    }
    this.cacheSaveTimer = setTimeout(() => {
      this.cacheSaveTimer = null;
      void this.flushCache();
    }, CACHE_SAVE_INTERVAL - elapsed);
  }

  private async flushCache() {
    if (this.cacheSaving) return;
    this.cacheSaving = true;
    try {
      do {
        this.cacheDirty = false;
        const cacheFile = resolve(this.options.cacheDir, 'cache.json');
        const tmpFile = `${cacheFile}.${process.pid}.tmp`;
        mkdirp(dirname(cacheFile));
        await fsPromises.writeFile(tmpFile, JSON.stringify(this.dlCacheClone()));
        await fsPromises.rename(tmpFile, cacheFile);
        this.cacheLastSavedAt = Date.now();
      } while (this.cacheDirty);
    } catch (error) {
      logger.error('Save cache failed:', error);
      if (!this.cacheSaveTimer) {
        this.cacheSaveTimer = setTimeout(() => {
          this.cacheSaveTimer = null;
          void this.flushCache();
        }, 5000);
      }
    } finally {
      this.cacheSaving = false;
    }
  }

  /** 正常退出前同步落盘（覆盖 CLI 的 process.exit() 与 SIGTERM/SIGINT） */
  private flushCacheSync() {
    clearTimeout(this.cacheSaveTimer);
    this.cacheSaveTimer = null;
    if (!this.cacheDirty) return;
    try {
      const cacheFile = resolve(this.options.cacheDir, 'cache.json');
      const tmpFile = `${cacheFile}.${process.pid}.tmp`;
      mkdirp(dirname(cacheFile));
      writeFileSync(tmpFile, JSON.stringify(this.dlCacheClone()));
      renameSync(tmpFile, cacheFile);
      this.cacheDirty = false;
      this.cacheLastSavedAt = Date.now();
    } catch (error) {
      logger.error('Flush cache on exit failed:', error);
    }
  }
  private async loadConfig(configPath?: string) {
    try {
      if (!configPath) configPath = this.options.configPath;
      if (await checkFileExists(configPath)) assign(this.cfg, JSON.parse(await fsPromises.readFile(configPath, 'utf8')));
      // 请求头统一为字符串，便于前端编辑与展示
      this.cfg.dlOptions.headers = headersToText(this.cfg.dlOptions.headers);
    } catch (error) {
      logger.error('Load config failed:', error);
    }
  }
  async saveConfig(config: M3u8DLOptions & { cacheRetentionDays?: number }, configPath?: string) {
    if (!configPath) configPath = this.options.configPath;

    if (config.cacheRetentionDays !== undefined) {
      const days = Number(config.cacheRetentionDays);
      if (!Number.isFinite(days) || days < 0 || days > 3650) throw new Error('缓存保留天数必须为 0-3650 之间的数字');
      config.cacheRetentionDays = Math.floor(days);
    }

    // 验证 ffmpegPath 是否存在。允许 `ffmpeg` 这类系统命令名（无路径分隔符）
    if (config.ffmpegPath?.trim()) {
      const ffmpegPath = config.ffmpegPath.trim();
      if (!isCommandName(ffmpegPath)) {
        if (!(await checkFileExists(ffmpegPath))) {
          throw new Error(`ffmpeg 路径不存在: ${ffmpegPath}`);
        }
        // 检查是否为文件（不是目录）
        const stats = await fsPromises.stat(ffmpegPath);
        if (!stats.isFile()) {
          throw new Error(`ffmpeg 路径不是文件: ${ffmpegPath}`);
        }
      }
    }

    for (const [key, value] of Object.entries(config)) {
      // 请求头统一以 `Key: Value` 文本保存，方便前端编辑
      if (key === 'headers') {
        this.cfg.dlOptions.headers = headersToText(value as M3u8DLOptions['headers']);
        continue;
      }
      // 侧栏隐藏项只接受字符串数组并去重
      if (key === 'sidebarHiddenItems') {
        const hidden = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
        this.cfg.webOptions.sidebarHiddenItems = [...new Set(hidden)];
        continue;
      }
      // @ts-expect-error 忽略类型错误
      if (key in this.cfg.webOptions) this.cfg.webOptions[key] = value;
      // @ts-expect-error 忽略类型错误
      else this.cfg.dlOptions[key] = value;
    }

    this.invalidateFfmpegCache();

    mkdirp(dirname(configPath));
    const result = await fsPromises.writeFile(configPath, JSON.stringify(this.cfg, null, 2));

    // 重新初始化代理
    await initProxy(this.cfg.dlOptions);

    return result;
  }

  /** 未完成任务可恢复下载所需的缓存。仅接受缓存根目录下的 URL 哈希目录，避免误保护或误删其他文件。 */
  private getProtectedCachePaths() {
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

    for (const item of this.dlCache.values()) {
      if (item.status === 'done') continue;
      addPath(item.cacheDir);
      for (const path of item.cacheDirs || []) addPath(path);
      // 尚未产生首个进度回调时还没有实际路径，先按原始任务地址保护默认目录
      addPath(resolve(root, md5(item.url, false)));
    }
    return protectedPaths;
  }

  private async inspectStorage(): Promise<{ usage: StorageUsage; cleanable: CacheDirectoryUsage[] }> {
    const root = resolve(this.options.cacheDir);
    mkdirp(root);
    const retentionDays = Math.max(0, Math.floor(Number(this.cfg.webOptions.cacheRetentionDays) || 0));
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

  private cleanupExpiredCache(): Promise<CacheCleanupResult> {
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

  private async createApp() {
    const { default: express } = await import('express');
    const { WebSocketServer } = await import('ws');
    const app = express();
    const server = app.listen(this.options.port, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : this.options.port;
      this.serverInfo.accessUrls = getLocalAccessUrls(port);
      logger.info(`Server running on port ${green(port)}`);
    });
    const wss = new WebSocketServer({ server });
    const hasLocalCdnDir = await checkFileExists(resolve(rootDir, 'client/local/cdn'));

    this.app = app;
    this.wss = wss as never;

    app.use(async (req, res, next) => {
      // 处理 SPA 路由：根路径和 /page/* 路径都返回 index.html
      const isIndexPage = ['/', '/index.html'].includes(req.path) || req.path.startsWith('/page/');
      const isPlayPage = req.path.startsWith('/play.html');
      const isApi = req.path.startsWith('/api/');

      if (!isApi && (isIndexPage || isPlayPage)) {
        let htmlContent = await fsPromises.readFile(resolve(rootDir, `client/${isPlayPage ? 'play' : 'index'}.html`), 'utf-8');

        if (hasLocalCdnDir) {
          // 提取所有 zstatic.net 的 js 和 css 资源地址，若子路径存在于 local/cdn 目录下则替换为本地路径
          const zstaticRegex = /https:\/\/s4\.zstatic\.net\/ajax\/libs\/[^\s"'`<>]+\.(js|css)/g;
          const zstaticMatches = htmlContent.match(zstaticRegex);

          if (zstaticMatches) {
            for (const match of zstaticMatches) {
              const relativePath = match.split('libs/')[1];
              const localPath = resolve(rootDir, `client/local/cdn/${relativePath}`);
              if (await checkFileExists(localPath)) {
                htmlContent = htmlContent.replaceAll(match, `/local/cdn/${relativePath}`);
              }
            }

            htmlContent = htmlContent.replaceAll(/integrity="[^"]+"\n?/g, '');
          }
        }

        res.setHeader('content-type', 'text/html').send(htmlContent);
      } else {
        next();
      }
    });

    app.use(express.json());
    app.use(express.static(resolve(rootDir, 'client')));

    app.use((req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Cache-Control', 'no-cache');

      if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
      }

      if (this.options.token && req.headers.authorization !== this.options.token) {
        const ignorePaths = ['/healthcheck', '/localplay'];
        if (!ignorePaths.some(d => req.url.includes(d))) {
          const lang = this.getLangFromRequest(req);
          const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
          logger.warn('Unauthorized access:', clientIp, req.url, req.headers.authorization);
          res.status(401).json({ message: t('api.error.unauthorized', lang), code: 1008 });
          return;
        }
      }

      next();
    });

    wss.on('connection', (ws, req) => {
      const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
      logger.info('Client connected:', clientIp, req.url);

      if (this.options.token) {
        const token = getUrlParams(req.url).token;
        if (!token || token !== this.options.token) {
          logger.error('Unauthorized client:', req.socket.remoteAddress);
          ws.close(1008, 'Unauthorized');
          return;
        }
      }

      this.checkDLFileIsExists();
      ws.send(JSON.stringify({ type: 'serverInfo', data: this.serverInfo }));
      ws.send(JSON.stringify({ type: 'tasks', data: Object.fromEntries(this.dlCacheClone()) }));
    });
    wss.on('close', () => logger.info('WebSocket server closed'));
    wss.on('error', err => logger.error('WebSocket server error:', err));
    wss.on('listening', () => logger.info(`WebSocket server listening on port ${green(this.options.port)}`));

    return { app, wss };
  }
  private async startDownload(url: string, options?: M3u8DLOptions) {
    if (!url) return logger.error('[satartDownload]Invalid URL:', url);
    options = options || {};

    // 任务显式提供的请求头（含空串）优先；未提供时回退到全局默认请求头
    const mergedHeaders = resolveHeaders(options.headers, this.cfg.dlOptions.headers);

    if (url.endsWith('.html')) {
      const item = Array.from(await getM3u8Urls({ url, headers: mergedHeaders }))[0];
      if (!item) return logger.error('[startDownload]不是有效(包含)M3U8的地址:', url);
      url = item[0];
      if (!options.filename) options.filename = item[1];
    }

    // 注意：请求头已单独解析为最终生效值，避免展开 options 时被任务参数覆盖
    const mergedOptions: M3u8DLOptions = { ...this.cfg.dlOptions, ...options, cacheDir: this.options.cacheDir };
    if (Object.keys(mergedHeaders).length) mergedOptions.headers = mergedHeaders;
    else delete mergedOptions.headers;

    // config.json 中可能残留旧的 ffmpegPath（如 WebUI 曾下载到 /app/bin/ffmpeg 但镜像重建后文件不存在）。
    // 用 configured → managed → system 的探测结果作为最终生效路径，避免状态显示可用但下载仍使用失效路径。
    const ffmpegBin = this.resolveFfmpegBin(mergedOptions.ffmpegPath || '');
    if (ffmpegBin) mergedOptions.ffmpegPath = ffmpegBin;
    else delete mergedOptions.ffmpegPath;

    const { options: dlOptions } = await formatOptions(url, mergedOptions);
    if (!dlOptions.saveDir) dlOptions.saveDir = this.cfg.dlOptions.saveDir;
    const cacheItem = this.dlCache.get(url) || { options, dlOptions, status: 'pending', url };
    logger.debug('startDownload', url, dlOptions, cacheItem.status);

    if (cacheItem.status === 'resume') return;

    if (cacheItem.localVideo) {
      if (await checkFileExists(cacheItem.localVideo)) {
        if (cacheItem.status === 'done') return;
      } else {
        delete cacheItem.localVideo;
        if (cacheItem.endTime) delete cacheItem.endTime;
      }
    } else if (!this.dlCache.has(url)) {
      // 如果本地视频已存在，则重命名 filename
      const localVideo = resolve(dlOptions.saveDir, dlOptions.filename);
      const hasSameNameVideo = [...this.dlCache.values()].some(
        d => d.dlOptions.saveDir === dlOptions.saveDir && d.dlOptions.filename === dlOptions.filename
      );

      if (hasSameNameVideo || (await checkFileExists(localVideo))) {
        const ext = extname(localVideo) || '';
        dlOptions.filename = `${basename(localVideo, ext)}.${Date.now()}${ext}`;
        logger.info('存在重名视频，重命名filename：', gray(localVideo), '->', cyan(dlOptions.filename));
      }
    }

    cacheItem.status = this.downloading >= this.cfg.webOptions.maxDownloads ? 'pending' : 'resume';
    // pending 优先级靠后
    if (cacheItem.status === 'pending' && this.dlCache.has(url)) this.dlCache.delete(url);
    this.dlCache.set(url, cacheItem);
    // pending 任务也必须立即落盘：否则重启后队列里未启动的任务全部丢失（issue #47）
    this.saveCache(true);
    this.wsSend('progress', url);

    if (cacheItem.status === 'pending') return;

    let workPoll: M3u8WorkerPool = cacheItem.workPoll;
    const opts: M3u8DLOptions = {
      ...dlOptions,
      showProgress: dlOptions.debug || this.options.debug,
      onCacheDir: cacheDir => {
        const item = this.dlCache.get(url);
        if (!item) return;
        if (!item.cacheDirs) item.cacheDirs = [];
        if (item.cacheDirs.includes(cacheDir)) return;
        item.cacheDirs.push(cacheDir);
        this.saveCache(true);
      },
      onInited: (stats, _i, wp) => {
        workPoll = wp;
        const item = this.dlCache.get(url);
        if (item && stats.cacheDir) item.cacheDir = stats.cacheDir;
      },
      onProgress: (_finished, _total, current, stats) => {
        const item = this.dlCache.get(url);
        if (!item) return false; // 已删除
        const status = item.status || 'resume';

        if (!item.cacheDir && current?.tsOut) item.cacheDir = dirname(current.tsOut);
        Object.assign(item, { ...stats, dlOptions, status, workPoll, url });
        this.dlCache.set(url, item);
        this.saveCache();
        this.wsSend('progress', url);

        return status !== 'pause';
      },
    };
    const afterDownload = async (r: M3u8DLResult, url: string) => {
      // aria2 等外部后端在暂停/删除后异步退出：保留暂停状态，且不要把已删除任务重新写回队列
      if (r.paused) {
        const current = this.dlCache.get(url);
        if (current) {
          current.status = 'pause';
          current.errmsg = '';
          delete current.endTime;
          this.dlCache.set(url, current);
          this.wsSend('progress', url);
          this.saveCache(true);
        }
        this.startNextPending();
        return;
      }

      const item = this.dlCache.get(url) || cacheItem;

      if (r.filepath && (await checkFileExists(r.filepath))) {
        item.localVideo = r.filepath;
        item.downloadedSize = (await fsPromises.stat(r.filepath)).size;
      } else if (!r.errmsg && opts.convert !== false) r.errmsg = '下载失败';

      item.endTime = Date.now();
      item.errmsg = r.errmsg;
      // 非致命告警：可选步骤失败（如缺少 ffmpeg 未能合并外挂音轨），不影响任务成功状态
      item.warnings = r.warnings;
      item.status = r.isExist ? 'done' : r.errmsg ? 'error' : 'done';
      logger.info('Download complete:', item.status, red(r.errmsg), gray(url), cyan(r.filepath));

      this.dlCache.set(url, item);
      this.wsSend('progress', url);
      this.saveCache(true);
      this.startNextPending();

      const event = item.status === 'done' ? 'success' : 'error';
      if (this.cfg.webOptions.notifyType && ['all', event].includes(this.cfg.webOptions.notifyEvents)) {
        const title = t(event === 'success' ? 'download.status.completed' : 'download.status.failed', getLang());
        const message = item.options?.filename || item.dlOptions?.filename || item.url;
        void sendNotification(this.cfg.webOptions, {
          event,
          title: `[m3u8-dl] ${title}`,
          message: event === 'success' ? message : `${message}\n${item.errmsg || ''}`,
          url: item.url,
          localVideo: item.localVideo,
          error: item.errmsg,
        }).catch(error => logger.error('[notification]', error?.message || error));
      }
    };

    try {
      // 下载过程中的异步异常必须在此捕获：否则会变成未处理的 Promise 拒绝，
      // 在旧版本中会直接终止服务进程（Docker 环境下表现为容器反复重启）
      let settled = false;
      const settle = (r: M3u8DLResult): Promise<void> | void => {
        if (settled) return;
        settled = true;
        return afterDownload(r, url);
      };
      const onError = (error: Error) => {
        logger.error('下载失败:', error?.stack || error?.message || error);
        settle({ filepath: '', errmsg: error?.message || String(error) });
      };

      if (dlOptions.type === 'parser') {
        console.log('\n\nDownloading with VideoParser\n\n', dlOptions, url);
        VideoParser.download(url, opts)
          .then(r => settle(r))
          .catch(onError);
      } else if (dlOptions.type === 'file') {
        fileDownload(url, opts)
          .then(r => settle(r))
          .catch(onError);
      } else {
        m3u8Download(url, opts)
          .then(r => settle(r))
          .catch(onError);
      }
    } catch (error) {
      afterDownload({ filepath: '', errmsg: (error as Error).message }, url);
      logger.error('下载失败:', error);
    }
  }
  startNextPending() {
    // 找到一个 pending 的任务，开始下载
    const nextItem = this.dlCache.entries().find(([_url, d]) => d.status === 'pending');
    if (nextItem) {
      this.startDownload(nextItem[0], nextItem[1].options);
      this.wsSend('progress', nextItem[0]);
    }
  }
  /** 当前 ffmpeg 检测状态（配置路径优先，其次托管路径，最后系统 PATH） */
  private currentFfmpegStatus() {
    return this.ffmpegManager.status;
  }

  /** 解析最终生效的 ffmpeg 路径：命中缓存时不再重复起子进程探测 */
  private resolveFfmpegBin(configured: string) {
    return this.ffmpegManager.resolveBin(configured);
  }

  /** 配置或安装变化后清除 ffmpeg 相关缓存 */
  private invalidateFfmpegCache() {
    this.ffmpegManager.invalidateCache();
  }

  /** 下载源：自定义加速前缀优先，其后为内置镜像与官方源 */
  private ffmpegSources() {
    return this.ffmpegManager.sources;
  }

  private getLangFromRequest(req: Request): string {
    // Try to get lang from query parameter
    const queryLang = req.query?.lang as string;
    if (queryLang && LANG_CODES.has(queryLang)) {
      return queryLang;
    }

    // Try to get lang from body
    const bodyLang = (req.body as { lang?: string })?.lang;
    if (bodyLang && LANG_CODES.has(bodyLang)) {
      return bodyLang;
    }

    // Try to get lang from Accept-Language header
    const acceptLanguage = req.headers['accept-language'];
    if (acceptLanguage) {
      const langCode = acceptLanguage.toLowerCase().split(',')[0].split('-')[0].trim();
      if (LANG_CODES.has(langCode)) {
        return langCode;
      }
    }

    // Fallback to default
    return getLang();
  }

  private wsSend(type = 'progress', data?: unknown) {
    if (type === 'tasks' && !data) {
      data = Object.fromEntries(this.dlCacheClone());
    } else if (type === 'progress' && typeof data === 'string') {
      const item = this.dlCache.get(data);
      if (!item) return;

      const { workPoll, ...stats } = item;
      data = [{ ...stats, url: data }];
    }

    // 广播进度信息给所有客户端
    this.wss.clients.forEach(client => {
      if (client.readyState === 1) client.send(JSON.stringify({ type, data }));
    });
  }
  /**
   * 注册全部 REST 路由。
   *
   * 按功能域拆成多个注册方法，避免单个方法膨胀到无法维护；
   * 新增路由请放进语义最接近的那一个。
   */
  private initRouters() {
    this.registerBaseRouters();
    this.registerStorageRouters();
    this.registerSearchRouters();
    this.registerSubscriptionRouters();
    this.registerFfmpegRouters();
    this.registerTaskRouters();
    this.registerLocalRouters();
  }

  /** 健康检查与服务端配置 */
  private registerBaseRouters() {
    const { app } = this;

    app.get('/healthcheck', (_req, res) => {
      res.json({ message: 'ok', code: 0 });
    });

    app.post('/api/config', async (req, res) => {
      const lang = this.getLangFromRequest(req);
      try {
        const config = req.body as M3u8DLOptions;
        // 必须等待保存完成，否则保存失败（如 ffmpeg 路径不存在）时前端仍会收到成功提示
        await this.saveConfig(config);
        res.json({ message: t('api.success.configUpdated', lang), code: 0 });
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : t('api.error.configSaveFailed', lang);
        logger.error('[saveConfig]', errorMessage);
        res.status(400).json({ message: errorMessage, code: 1 });
      }
    });

    app.get('/api/config', (_req, res) => {
      res.json({ code: 0, data: { ...this.cfg.dlOptions, ...this.cfg.webOptions, headers: headersToText(this.cfg.dlOptions.headers) } });
    });
  }

  /** 磁盘用量统计与过期缓存清理 */
  private registerStorageRouters() {
    const { app } = this;

    app.get('/api/storage', async (_req, res) => {
      const lang = this.getLangFromRequest(_req);
      try {
        const { usage } = await this.inspectStorage();
        res.json({ code: 0, data: usage });
      } catch (error) {
        logger.error('[storage:stats]', error);
        res.status(500).json({ code: 1, message: `${t('api.error.storageStatsFailed', lang)}: ${(error as Error).message}` });
      }
    });

    app.post('/api/storage/cleanup', async (_req, res) => {
      const lang = this.getLangFromRequest(_req);
      if (this.cfg.webOptions.cacheRetentionDays <= 0) {
        res.status(400).json({ code: 1, message: t('api.error.cacheCleanupDisabled', lang) });
        return;
      }

      try {
        const result = await this.cleanupExpiredCache();
        const message = t('api.success.cacheCleaned', lang, {
          count: result.removedDirectoryCount,
          size: formatByteSize(result.removedSize),
        });
        res.json({
          code: result.errors.length ? 1 : 0,
          message: result.errors.length ? `${message}: ${result.errors.join('; ')}` : message,
          data: result,
        });
      } catch (error) {
        logger.error('[storage:cleanup]', error);
        res.status(500).json({ code: 1, message: (error as Error).message });
      }
    });
  }

  /** 采集站搜索、通知测试与 yt-dlp 状态 */
  private registerSearchRouters() {
    const { app } = this;

    app.post('/api/notify/test', async (req, res) => {
      const lang = this.getLangFromRequest(req);
      try {
        await sendNotification(this.cfg.webOptions, {
          event: 'test',
          title: `[m3u8-dl] ${t('download.status.notificationTest', lang)}`,
          message: t('download.status.notificationConfigured', lang),
        });
        res.json({ code: 0, message: t('api.success.notificationSent', lang) });
      } catch (error) {
        logger.error('[notification:test]', error);
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });

    app.get('/api/search/apis', (_req, res) => {
      res.json({ code: 0, data: this.searchApiManager.list() });
    });

    app.post('/api/search/apis/probe', async (req, res) => {
      try {
        const input = req.body?.url ?? req.body?.api ?? req.body?.domain ?? '';
        const data = await this.searchApiManager.probe(String(input));
        res.json({ code: 0, data });
      } catch (error) {
        logger.error('[search-api:probe]', error);
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });

    app.post('/api/search/apis', (req, res) => {
      try {
        const data = this.searchApiManager.add(req.body || {});
        res.json({ code: 0, data });
      } catch (error) {
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });

    app.patch('/api/search/apis/:id', (req, res) => {
      try {
        const data = this.searchApiManager.update(req.params.id, req.body || {});
        res.json({ code: 0, data });
      } catch (error) {
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });

    app.delete('/api/search/apis/:id', (req, res) => {
      const lang = this.getLangFromRequest(req);
      const removed = this.searchApiManager.remove(req.params.id);
      if (!removed) {
        res.status(404).json({ code: 1, message: t('search.siteNotFound', lang) });
        return;
      }
      res.json({ code: 0, data: { id: req.params.id } });
    });

    app.post('/api/search', async (req, res) => {
      const lang = this.getLangFromRequest(req);
      try {
        const keyword = String(req.body?.keyword || '');
        const apiIds: string[] = Array.isArray(req.body?.apiIds) ? req.body.apiIds.map(String) : [];
        let sites: CollectionSearchSiteTarget[] = [];

        if (apiIds.length) {
          sites = apiIds.flatMap(id => {
            const site = this.searchApiManager.get(id);
            return site ? [site] : [];
          });
          if (!sites.length) {
            res.status(400).json({ code: 1, message: t('search.siteNotFound', lang) });
            return;
          }
        } else if (req.body?.api) {
          const api = normalizeCollectionApiInput(String(req.body.api));
          sites = [{ name: new URL(api).hostname.replace(/^www\./i, ''), api }];
        } else {
          sites = this.searchApiManager.list().filter(site => site.enabled);
        }

        if (!sites.length) {
          res.status(400).json({ code: 1, message: t('search.noSites', lang) });
          return;
        }

        const data = await searchCollectionSites(sites, keyword);
        res.json({ code: 0, data });
      } catch (error) {
        logger.error('[collection:search]', error);
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });

    app.post('/api/search/detail', async (req, res) => {
      const lang = this.getLangFromRequest(req);
      try {
        const { apiId, api, id } = req.body || {};
        let siteApi = api;
        if (apiId) {
          const site = this.searchApiManager.get(String(apiId));
          if (!site) {
            res.status(400).json({ code: 1, message: t('search.siteNotFound', lang) });
            return;
          }
          siteApi = site.api;
        }
        if (!siteApi) {
          res.status(400).json({ code: 1, message: t('search.apiUrlInvalid', lang) });
          return;
        }
        const data = await getCollectionDetail(String(siteApi), id);
        res.json({ code: 0, data });
      } catch (error) {
        logger.error('[collection:detail]', error);
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });

    app.get('/api/ytdlp/status', async (_req, res) => {
      const path = this.cfg.dlOptions.ytDlpPath || 'yt-dlp';
      try {
        const version = await getYtDlpVersion(path);
        res.json({ code: 0, data: { available: true, version, path } });
      } catch {
        res.json({ code: 0, data: { available: false, version: '', path } });
      }
    });
  }

  /** 播放页订阅：列表、增删改与手动检查 */
  private registerSubscriptionRouters() {
    const { app } = this;

    app.get('/api/subscriptions', (_req, res) => {
      res.json({ code: 0, data: this.subscriptionManager.list() });
    });
    app.post('/api/subscriptions', (req, res) => {
      try {
        res.json({ code: 0, data: this.subscriptionManager.add(req.body) });
      } catch (error) {
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });
    app.patch('/api/subscriptions/:id', (req, res) => {
      try {
        res.json({ code: 0, data: this.subscriptionManager.update(req.params.id, req.body) });
      } catch (error) {
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });
    app.delete('/api/subscriptions/:id', (req, res) => {
      const lang = this.getLangFromRequest(req);
      const removed = this.subscriptionManager.remove(req.params.id);
      res.json({ code: removed ? 0 : 1, message: removed ? undefined : t('subscription.notFound', lang) });
    });
    app.post('/api/subscriptions/:id/check', async (req, res) => {
      try {
        const data = await this.subscriptionManager.check(req.params.id);
        res.json({ code: 0, data });
      } catch (error) {
        res.status(400).json({ code: 1, message: (error as Error).message });
      }
    });
  }

  /** ffmpeg 按需安装：状态、下载源、版本、路径校验、下载与取消 */
  private registerFfmpegRouters() {
    const { app } = this;

    app.get('/api/ffmpeg/status', (_req, res) => {
      res.json({ code: 0, data: this.currentFfmpegStatus() });
    });

    app.get('/api/ffmpeg/sources', (_req, res) => {
      res.json({ code: 0, data: this.ffmpegSources() });
    });

    app.get('/api/ffmpeg/latest', async (_req, res) => {
      res.json({ code: 0, data: await getLatestFfmpegRelease() });
    });

    app.post('/api/ffmpeg/check', async (req, res) => {
      const lang = this.getLangFromRequest(req);
      const filepath = String((req.body as { path?: string })?.path || '').trim();
      if (!filepath) {
        res.json({ code: 0, data: this.currentFfmpegStatus() });
        return;
      }
      // 允许填写 `ffmpeg` 这类系统命令名（无路径分隔符），否则只校验实际文件
      if (!isCommandName(filepath) && !(await checkFileExists(filepath))) {
        res.status(400).json({ code: 1, message: t('api.error.ffmpegPathInvalid', lang) });
        return;
      }
      this.invalidateFfmpegCache();
      const version = getFfmpegVersion(filepath);
      if (!version) {
        res.status(400).json({ code: 1, message: t('api.error.ffmpegPathInvalid', lang) });
        return;
      }
      res.json({ code: 0, data: { ...this.currentFfmpegStatus(), available: true, version, path: filepath, source: 'configured' } });
    });

    app.post('/api/ffmpeg/download', async (req, res) => {
      const lang = this.getLangFromRequest(req);
      if (this.ffmpegManager.isDownloading) {
        res.status(400).json({ code: 1, message: t('api.error.ffmpegBusy', lang) });
        return;
      }

      const body = req.body as { sourceId?: string; url?: string; release?: string };
      try {
        // 下载在后台进行，立即返回；进度与结果经 WebSocket 广播
        this.ffmpegManager.startDownload(body, lang);
      } catch (error) {
        res.status(400).json({ code: 1, message: (error as Error).message });
        return;
      }
      res.json({ code: 0, message: t('api.success.ffmpegDownloadStarted', lang) });
    });

    app.post('/api/ffmpeg/cancel', (_req, res) => {
      this.ffmpegManager.cancel();
      res.json({ code: 0 });
    });
  }

  /** 下载任务与队列：列表、队列状态、清队列、下载、暂停、恢复、删除、重命名 */
  private registerTaskRouters() {
    const { app } = this;

    // API to get all download progress
    app.get('/api/tasks', (_req, res) => {
      res.json({ code: 0, data: Object.fromEntries(this.dlCacheClone()) });
    });

    // API to get queue status
    app.get('/api/queue/status', (_req, res) => {
      const pendingTasks = Array.from(this.dlCache.entries()).filter(([_, item]) => item.status === 'pending');
      const activeTasks = Array.from(this.dlCache.entries()).filter(([_, item]) => item.status === 'resume');

      res.json({
        code: 0,
        data: {
          queueLength: pendingTasks.length,
          activeDownloads: activeTasks.map(([url]) => url),
          maxConcurrent: this.cfg.webOptions.maxDownloads,
        },
      });
    });

    // API to clear queue
    app.post('/api/queue/clear', (req, res) => {
      let count = 0;
      for (const [url, item] of this.dlCache.entries()) {
        if (item.status === 'pending') {
          this.dlCache.delete(url);
          count++;
        }
      }

      if (count) {
        this.saveCache(true);
        this.wsSend('tasks');
      }
      const lang = this.getLangFromRequest(req);
      res.json({ message: t('api.success.queueCleared', lang, { count }), code: 0 });
    });

    // API to update task priority
    // app.post('/api/priority', (req, res) => {
    //   const { url, priority } = req.body;
    //   const item = this.dlCache.get(url);
    //   if (!item) {
    //     res.json({ message: '任务不存在', code: 1 });
    //     return;
    //   }

    //   item.options.priority = priority;
    //   this.saveCache();
    //   res.json({ message: '已更新任务优先级', code: 0 });
    // });

    // API to start m3u8 download
    app.post('/api/download', async (req, res) => {
      const { list = [] } = req.body;
      const lang = this.getLangFromRequest(req);

      try {
        let duplicateCount = 0;
        let startedCount = 0;
        let failedCount = 0;
        let firstError = '';
        const downloadList: Array<{ url: string; options: M3u8DLOptions }> = [];
        // 与 CLI 批量下载（m3u8-batch-download.ts）保持一致：集号在整个提交列表内连续递增
        let episodeOffset = 0;

        for (const item of list) {
          const { url, ...options } = item;
          if (!url) continue;

          try {
            const headers = resolveHeaders(options.headers, this.cfg.dlOptions.headers);
            const sources = await VideoParser.expand(url, headers, options.bilibiliPages);
            for (const source of sources) {
              const taskOptions = applyEpisodeNumbering(options, {
                totalUrls: list.length,
                totalSources: sources.length,
                offset: episodeOffset,
              });
              downloadList.push({ url: source.url, options: taskOptions });
              episodeOffset++;
            }
          } catch (error) {
            failedCount++;
            firstError ||= (error as Error)?.message || String(error);
          }
        }

        const expandFailedCount = failedCount;

        // 检查并统计重复的 URL，但仍允许下载
        const downloadPromises = downloadList.map(({ url, options }) => {
          if (this.dlCache.has(url)) duplicateCount++;
          else startedCount++;
          // 必须等待任务写入 dlCache 后再广播，否则前端收不到新任务
          return this.startDownload(url, options);
        });

        // 使用 allSettled：部分失败时仍广播已入库任务，避免整批 500 导致前端回滚/丢状态
        const settled = await Promise.allSettled(downloadPromises);
        for (const result of settled) {
          if (result.status === 'rejected') {
            failedCount++;
            firstError ||= result.reason instanceof Error ? result.reason.message : String(result.reason || '');
          }
        }

        const totalCount = downloadList.length + expandFailedCount;
        if (failedCount === totalCount && totalCount > 0) {
          res.status(500).json({
            code: 1,
            message: `${t('api.error.downloadFailed', lang)}: ${firstError}`,
            failedCount,
          });
          return;
        }

        let message = '';
        if (duplicateCount > 0) {
          message = `${t('api.success.downloadStarted', lang, { count: downloadList.length })}，${t('api.error.duplicateDownload', lang, { count: duplicateCount })}`;
        } else {
          message = t('api.success.downloadStarted', lang, { count: downloadList.length });
        }
        if (failedCount > 0) {
          message = `${message}，${t('api.error.downloadFailed', lang)}: ${failedCount}`;
        }

        res.json({
          message,
          code: 0,
          duplicateCount,
          startedCount,
          failedCount,
        });
        this.wsSend('tasks');
      } catch (error) {
        res.status(500).json({
          code: 1,
          message: `${t('api.error.downloadFailed', lang)}: ${(error as Error).message || ''}`,
        });
      }
    });

    // API to pause download
    app.post('/api/pause', (req, res) => {
      const { urls, all = false } = req.body;
      const urlsToPause: string[] = all ? [...this.dlCache.keys()] : urls;
      const list: CacheItem[] = [];

      for (const url of urlsToPause) {
        const item = this.dlCache.get(url);
        if (['resume', 'pending'].includes(item?.status)) {
          m3u8DLStop(url, item.workPoll);
          item.status = item.tsSuccess > 0 && item.tsSuccess === item.tsCount ? 'done' : 'pause';
          const { workPoll, ...tItem } = item;
          list.push(tItem);
        }
      }

      if (list.length) {
        this.saveCache(true);
        this.wsSend('progress', list);
        this.startNextPending();
      }
      const lang = this.getLangFromRequest(req);
      res.json({ message: t('api.success.paused', lang, { count: list.length }), code: 0, count: list.length });
    });

    // API to resume download
    app.post('/api/resume', (req, res) => {
      const { urls, all = false } = req.body;
      const urlsToResume: string[] = all ? [...this.dlCache.keys()] : urls;
      const list: CacheItem[] = [];

      for (const url of urlsToResume) {
        const item = this.dlCache.get(url);
        if (['pause', 'error'].includes(item?.status)) {
          this.startDownload(url, item.options);
          const { workPoll, ...t } = item;
          list.push(t);
        } else console.log(item?.status, url);
      }

      if (list.length) {
        this.saveCache(true);
        this.wsSend('progress', list);
      }
      const lang = this.getLangFromRequest(req);
      res.json({
        message: list.length ? t('api.success.resumed', lang, { count: list.length }) : t('api.success.noResumableTasks', lang),
        code: 0,
        count: list.length,
      });
    });

    // API to delete download
    app.post('/api/delete', async (req, res) => {
      const { urls, deleteCache = false, deleteVideo = false } = req.body;
      const urlsToDelete = urls as string[];
      const list: string[] = [];
      const errors: string[] = [];

      for (const url of urlsToDelete) {
        const item = this.dlCache.get(url);
        if (item) {
          logger.info('delete download task:', gray(url), cyan(item.status), cyan(item.localVideo), deleteCache, deleteVideo);
          m3u8DLStop(url, item.workPoll);
          this.dlCache.delete(url);
          list.push(item.url);

          if (deleteCache) {
            try {
              const cacheDir = item.cacheDir;
              if (cacheDir && (await checkFileExists(cacheDir))) {
                await fsPromises.rm(cacheDir, { recursive: true, force: true });
                logger.info('删除缓存目录：', gray(cacheDir));
              }
            } catch (error) {
              const errorMsg = `删除缓存目录失败: ${(error as Error).message}`;
              logger.error(errorMsg, gray(item.cacheDir));
              errors.push(errorMsg);
            }
          }

          if (deleteVideo) {
            try {
              // 优先使用 item.localVideo（实际文件路径）
              if (item.localVideo) {
                const filepath = item.localVideo;
                if (await checkFileExists(filepath)) {
                  try {
                    await fsPromises.rm(filepath, { recursive: true, force: true });
                    logger.info('删除文件：', gray(filepath));
                  } catch (error) {
                    const errorMsg = `删除文件失败: ${filepath}, 错误: ${(error as Error).message}`;
                    logger.error(errorMsg);
                    errors.push(errorMsg);
                    // 如果直接删除失败，可能是文件被占用
                  }
                }
              } else {
                // 如果 localVideo 不存在，尝试使用 dlOptions 构建路径（格式化后的参数更准确）
                const saveDir = item.dlOptions?.saveDir || item.options?.saveDir;
                const filename = item.dlOptions?.filename || item.options?.filename;

                if (saveDir && filename) {
                  // 尝试多种可能的扩展名
                  for (const ext of ['', '.ts', '.mp4']) {
                    const filepath = resolve(saveDir, filename + ext);
                    if (await checkFileExists(filepath)) {
                      try {
                        await fsPromises.rm(filepath, { recursive: true, force: true });
                        logger.info('删除文件：', gray(filepath));
                        break; // 找到并删除后退出循环
                      } catch (error) {
                        const errorMsg = `删除文件失败: ${filepath}, 错误: ${(error as Error).message}`;
                        logger.error(errorMsg);
                        errors.push(errorMsg);
                      }
                    }
                  }
                } else {
                  const errorMsg = `无法确定文件路径: saveDir=${saveDir}, filename=${filename}`;
                  logger.warn(errorMsg, gray(url));
                  errors.push(errorMsg);
                }
              }
            } catch (error) {
              const errorMsg = `删除视频文件时发生错误: ${(error as Error).message}`;
              logger.error(errorMsg, gray(url));
              errors.push(errorMsg);
            }
          }
        }
      }

      if (list.length) {
        this.wsSend('delete', list);
        this.saveCache(true);
        this.startNextPending();
      }
      const lang = this.getLangFromRequest(req);
      const message = errors.length
        ? `${t('api.success.deleted', lang, { count: list.length })}，但有 ${errors.length} 个错误: ${errors.join('; ')}`
        : t('api.success.deleted', lang, { count: list.length });
      res.json({ message, code: errors.length > 0 ? 1 : 0, count: list.length, errors: errors.length > 0 ? errors : undefined });
    });

    // API to rename download file
    app.post('/api/rename', async (req, res) => {
      const { url, newFilename } = req.body;
      const lang = this.getLangFromRequest(req);

      if (!url || !newFilename) {
        res.json({ code: 1001, message: t('api.error.invalidParams', lang) });
        return;
      }

      // 检查新文件名是否包含非法字符
      const invalidChars = /[<>:"/\\|?*]/;
      if (invalidChars.test(newFilename)) {
        res.json({ code: 1004, message: t('api.error.invalidFilename', lang) });
        return;
      }

      const item = this.dlCache.get(url);
      if (!item) {
        res.json({ code: 1002, message: t('api.error.taskNotFound', lang) });
        return;
      }

      await this.checkItemStatus(item);

      // 只允许重命名已完成且状态正常的任务
      if (item.status !== 'done' || item.errmsg) {
        logger.error('rename failed:', item.status, red(item.errmsg), gray(url));
        res.json({ code: 1003, message: t('api.error.onlyRenameCompleted', lang) });
        return;
      }

      try {
        const oldPath = item.localVideo;
        const oldDir = dirname(oldPath);
        // 必须用 extname 取扩展名：文件名可能不带点（如 type=file 且用户未填扩展名），
        // 用 split('.').pop() 会把整条路径当成扩展名，拼出非法的新路径导致 rename 报 ENOENT
        const oldExt = extname(oldPath);
        const newExt = extname(newFilename);
        const newFilenameBase = newExt ? basename(newFilename, newExt) : newFilename;
        // 优先保留原文件的实际扩展名；原文件无扩展名时沿用用户输入里的扩展名
        const newPath = resolve(oldDir, `${newFilenameBase}${oldExt || newExt}`);

        if (!newFilenameBase.trim()) {
          res.json({ code: 1004, message: t('api.error.invalidFilename', lang) });
          return;
        }

        // 新旧文件名一致时无需 rename（否则会被当成“文件已存在”而失败）
        if (newPath !== oldPath) {
          // 检查新文件名是否已存在
          if (await checkFileExists(newPath)) {
            res.json({ code: 1007, message: t('api.error.fileExists', lang) });
            return;
          }

          // 重命名文件
          await fsPromises.rename(oldPath, newPath);
          logger.debug('重命名文件：', gray(oldPath), '->', cyan(newPath));

          // 更新任务信息。dlOptions 是删除/续传时重建文件路径的优先来源，必须同步，
          // 否则 localVideo 失效后会按旧文件名去找文件
          item.localVideo = newPath;
          item.options.filename = item.filename = basename(newPath);
          if (item.dlOptions) item.dlOptions.filename = item.filename;

          this.dlCache.set(url, item);
          this.saveCache(true);
          this.wsSend('progress', url);
        }

        res.json({ message: t('api.success.renamed', lang), code: 0 });
      } catch (error) {
        logger.error('重命名失败:', error);
        res.json({ code: 1006, message: t('api.error.renameFailed', lang, { error: (error as Error).message }) });
      }
    });
  }

  /** 边下边播的本地文件服务与网页嗅探 */
  private registerLocalRouters() {
    const { app } = this;

    app.get(/^\/localplay\/(.*)$/, async (req, res) => {
      let filepath = decodeURIComponent(req.params[0]);

      if (filepath) {
        // 无扩展名时默认按 .m3u8 处理（原来用 split('.').pop()，无点时会把文件名本身当成扩展名，兜底分支永远不会命中）
        let ext = extname(filepath).slice(1).toLowerCase();
        if (!ext) {
          ext = 'm3u8';
          if (!(await checkFileExists(filepath))) filepath += '.m3u8';
        }

        const allowedDirs = [this.options.cacheDir, this.cfg.dlOptions.saveDir];

        if (!(await checkFileExists(filepath))) {
          for (const dir of allowedDirs) {
            const tpath = resolve(dir, filepath);
            if (await checkFileExists(tpath)) {
              filepath = tpath;
              break;
            }
          }
        } else {
          filepath = resolve(filepath);
          const isAllow = !this.options.limitFileAccess || allowedDirs.some(d => filepath.startsWith(resolve(d)));

          if (!isAllow) {
            logger.error('[Localplay] Access denied:', filepath);
            const lang = this.getLangFromRequest(req);
            res.send({ message: t('api.error.accessDenied', lang), code: 403 });
            return;
          }
        }

        if (await checkFileExists(filepath)) {
          const stats = await fsPromises.stat(filepath);
          const headers = new Headers({
            'Last-Modified': stats.mtime.toUTCString(),
            'Access-Control-Allow-Headers': '*',
            'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': 'true',
            'Content-Length': String(stats.size),
            'Content-Type':
              ext === 'ts' ? 'video/mp2t' : ext === 'm3u8' ? 'application/vnd.apple.mpegurl' : ext === 'mp4' ? 'video/mp4' : 'text/plain',
          });
          res.setHeaders(headers);

          if (ext === 'm3u8' || ('ts' === ext && stats.size < 1024 * 1024 * 3)) {
            const data = await fsPromises.readFile(filepath);
            res.send(data);
            logger.debug('[Localplay]file sent:', gray(filepath), 'Size:', stats.size, 'bytes');
          } else {
            res.sendFile(filepath);
          }
          return;
        }
      }

      logger.error('[Localplay]file not found:', red(filepath));
      const lang = this.getLangFromRequest(req);
      res.status(404).send({ message: t('api.error.notFound', lang), code: 404 });
    });

    app.post('/api/getM3u8Urls', (req, res) => {
      const { url, headers, subUrlRegex } = req.body;
      const lang = this.getLangFromRequest(req);

      if (!url) {
        res.json({ code: 1001, message: t('api.error.invalidUrl', lang) });
      } else {
        // 任务显式提供的请求头（含空串）优先；未提供时回退到全局默认请求头
        const mergedHeaders = resolveHeaders(headers, this.cfg.dlOptions.headers);
        getM3u8Urls({ url, headers: mergedHeaders, subUrlRegex })
          .then(d => res.json({ code: 0, data: Array.from(d) }))
          .catch(err => res.json({ code: 401, message: (err as Error).message }));
      }
    });
  }
}
