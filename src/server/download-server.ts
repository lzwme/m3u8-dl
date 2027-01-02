import { promises as fsPromises } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { assign, formatByteSize } from '@lzwme/fe-utils';
import { cyan, gray, red } from 'console-log-colors';
import type { Express } from 'express';
import type { WebSocketServer } from 'ws';
import { getCacheDir, getDirSummary, resolveServerConfigPath } from '../lib/base-dir.js';
import { mergeRedactedHeaderText, resolveRequestHeaders, sanitizeOptionsForLog } from '../lib/credentials.js';
import { fileDownload } from '../lib/file-download.js';
import { formatOptions } from '../lib/format-options.js';
import { getM3u8Urls } from '../lib/getM3u8Urls.js';
import { GH_PROXY_MIRRORS } from '../lib/github-mirror.js';
import { getLang, t } from '../lib/i18n.js';
import { initProxy } from '../lib/init-proxy.js';
import { m3u8Download } from '../lib/m3u8-download.js';
import { NotificationDigest } from '../lib/notification-digest.js';
import { type NotificationPayload, sendNotification } from '../lib/notifier.js';
import { DEFAULT_SITE_RULES_URL, getSiteRules } from '../lib/site-rules.js';
import { checkFileExists, headersToText, logger } from '../lib/utils.js';
import type { ServerConfig, ServerInfo } from '../types/contract.js';
import type { M3u8DLOptions, M3u8DLResult, M3u8WorkerPool } from '../types/m3u8.js';
import { VideoParser } from '../video-parser/index.js';
import { clearYtDlpVersionCache } from '../video-parser/parsers/ytdlp-parser.js';
import { createServerApp, type ServerHandle } from './app.js';
import { hashToken } from './auth.js';
import { CacheStorageManager } from './cache-storage.js';
import { SERVER_DERIVED_CONFIG_KEYS, SERVER_DL_OPTION_KEYS, SERVER_WEB_OPTION_KEYS, type ServerRuntimeConfig } from './context.js';
import { ConversionManager } from './conversion-manager.js';
import { CredentialsManager } from './credentials-manager.js';
import { buildDiagnosticBundle } from './diagnostics.js';
import { FfmpegManager, isCommandName } from './ffmpeg-manager.js';
import { readJsonFile, writeJsonFileAtomic } from './json-file.js';
import { registerAccountRouters } from './routes/accounts.js';
import { registerBaseRouters } from './routes/base.js';
import { registerConversionRouters } from './routes/conversion.js';
import { registerFfmpegRouters } from './routes/ffmpeg.js';
import { registerLocalRouters } from './routes/local.js';
import { registerSearchRouters } from './routes/search.js';
import { registerStorageRouters } from './routes/storage.js';
import { registerSubscriptionRouters } from './routes/subscription.js';
import { registerTaskRouters } from './routes/tasks.js';
import { registerYtDlpRouters } from './routes/ytdlp.js';
import { SearchApiManager } from './search-api-manager.js';
import { SubscriptionManager } from './subscription-manager.js';
import { type CacheItem, sanitizeTaskItem, TaskStore } from './task-store.js';
import { YtDlpManager } from './ytdlp-manager.js';

interface DLServerOptions {
  port?: number;
  /**
   * 监听地址。默认 `127.0.0.1`，仅本机可访问。
   * 局域网访问需显式设置 `DS_HOST=0.0.0.0`（可在 WebUI 设置页切换）。
   */
  host?: string;
  cacheDir?: string;
  configPath?: string;
  debug?: boolean;
  /** 登录 token，默认取环境变量 DS_SECRET */
  token?: string;
  /**
   * @deprecated 文件访问自 1.15 起始终限制在 cacheDir / saveDir 内，此选项已失效。
   * 保留字段只为兼容仍显式传入 `DS_LIMTE_FILE_ACCESS` 的部署与文档。
   */
  limitFileAccess?: boolean;
}

const rootDir = resolve(__dirname, '../..');
const CACHE_CLEANUP_INTERVAL = 6 * 60 * 60 * 1000;
/** 账号登录态巡检间隔：Cookie 到期与 B 站登录态校验都是低频变化 */
const ACCOUNT_PATROL_INTERVAL = 6 * 60 * 60 * 1000;
/** 进度推送节流间隔：每任务最多 5 次/秒 */
const PROGRESS_PUSH_INTERVAL = 200;
/** 每日通知汇总周期与检查间隔 */
const NOTIFY_DIGEST_INTERVAL = 24 * 60 * 60 * 1000;
const NOTIFY_DIGEST_CHECK_INTERVAL = 10 * 60 * 1000;
const WEB_OPTION_KEY_SET: ReadonlySet<string> = new Set(SERVER_WEB_OPTION_KEYS);
const DL_OPTION_KEY_SET: ReadonlySet<string> = new Set(SERVER_DL_OPTION_KEYS);

/**
 * 站点规则远程地址。
 *
 * 未设置 DS_SITE_RULES_URL 时使用默认 GitHub raw 地址；显式设为空串或 off/none/disabled
 * 表示只用内置规则，不发起远程请求。
 */
function resolveSiteRulesRemoteUrl(): string {
  const raw = process.env.DS_SITE_RULES_URL;
  if (raw === undefined) return DEFAULT_SITE_RULES_URL;
  const value = raw.trim();
  if (!value || ['off', 'none', 'disabled', 'false', '0'].includes(value.toLowerCase())) return '';
  return value;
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
  /** 底层 HTTP/WS 句柄，rebind 后通过它取新的 wss */
  private serverHandle: ServerHandle | null = null;
  /** 后台周期任务句柄，close 时必须清理，避免停机后仍在巡检/写盘 */
  private digestTimer: NodeJS.Timeout | null = null;
  private cacheCleanupTimer: NodeJS.Timeout | null = null;
  private accountPatrolTimer: NodeJS.Timeout | null = null;
  /** 异步初始化完成信号（服务就绪后再访问接口/端口） */
  readonly ready: Promise<void>;
  /** DS 参数 */
  options: DLServerOptions = {
    port: Number(process.env.DS_PORT) || 6600,
    host: process.env.DS_HOST?.trim() || '127.0.0.1',
    cacheDir: getCacheDir(),
    token: process.env.DS_SECRET || process.env.DS_TOKEN || '',
    debug: process.env.DS_DEBUG === '1',
    limitFileAccess: ['1', 'true'].includes(process.env.DS_LIMTE_FILE_ACCESS),
  };
  private serverInfo: ServerInfo = {
    version: '',
    ariang: false,
    accessUrls: [],
  };
  /** 格式转换任务管理（独立于下载队列） */
  private conversionManager: ConversionManager;
  /** 各任务上次推送进度的时间戳 */
  private progressPushAt = new Map<string, number>();
  /** 各任务待定的进度推送定时器 */
  private progressPushTimers = new Map<string, NodeJS.Timeout>();
  /** 每次启动下载的代次标识（WeakMap 不写入持久化 JSON），用于丢弃旧一轮的迟到收尾 */
  private readonly taskRunIds = new WeakMap<CacheItem, number>();
  private nextTaskRunId = 0;
  private cfg: ServerRuntimeConfig = {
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
      // 通用 GitHub 加速前缀；旧字段由 saveConfig 读取时迁移
      githubMirrorPrefix: process.env.DS_GITHUB_MIRROR_PREFIX || process.env.DS_FFMPEG_MIRROR_PREFIX || '',
      /** 任务完成/失败通知 */
      notifyType: (process.env.DS_NOTIFY_TYPE || '') as ServerConfig['notifyType'],
      notifyEvents: (process.env.DS_NOTIFY_EVENTS || 'all') as ServerConfig['notifyEvents'],
      notifyDigest: process.env.DS_NOTIFY_DIGEST === 'daily' ? 'daily' : 'off',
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
      filterAds: true,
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
  /** 下载任务队列与 cache.json 持久化 */
  private taskStore: TaskStore;
  /** 分片缓存目录用量统计与过期清理 */
  private cacheStorage: CacheStorageManager;
  private subscriptionManager: SubscriptionManager;
  /** ffmpeg 的按需安装与可用性探测 */
  private ffmpegManager: FfmpegManager;
  /** yt-dlp 的按需安装与探测，结构与 FfmpegManager 对齐 */
  private ytDlpManager: YtDlpManager;
  /** 采集 API 配置管理 */
  private searchApiManager: SearchApiManager;
  /** 站点账号库：登录态（Cookie）的持久化与按域注入 */
  private credentialsManager: CredentialsManager;
  /** 每日通知汇总队列（notifyDigest=daily 时启用） */
  private notifyDigestQueue: NotificationDigest;
  /** 正在下载的任务数量 */
  private get downloading() {
    return Array.from(this.taskStore.items.values()).filter(item => item.status === 'resume').length;
  }
  constructor(opts: DLServerOptions = {}) {
    opts = Object.assign(this.options, opts);
    opts.cacheDir = resolve(opts.cacheDir);
    // 默认跟随传入/生效的 cacheDir，避免 CLI -C 指定缓存目录时配置却写到全局默认目录
    opts.configPath = resolveServerConfigPath(opts.cacheDir, opts.configPath);
    this.taskStore = new TaskStore(opts.cacheDir);
    this.cacheStorage = new CacheStorageManager({
      cacheDir: opts.cacheDir,
      getRetentionDays: () => this.cfg.webOptions.cacheRetentionDays,
      getItems: () => this.taskStore.items.values(),
    });
    this.searchApiManager = new SearchApiManager(resolve(opts.cacheDir, 'api-sites.json'));
    this.searchApiManager.load();
    this.credentialsManager = new CredentialsManager(resolve(opts.cacheDir, 'accounts.json'));
    this.credentialsManager.load();

    if (opts.token) opts.token = hashToken(opts.token);
    this.ffmpegManager = new FfmpegManager({
      cacheDir: opts.cacheDir,
      getConfiguredPath: () => this.cfg.dlOptions.ffmpegPath || '',
      getMirrorPrefix: () => this.resolveMirrorPrefix(),
      onInstalled: async path => {
        await this.saveConfig({ ffmpegPath: path } as M3u8DLOptions);
      },
      onStatus: status => this.wsSend('ffmpegStatus', status),
      onProgress: progress => this.wsSend('ffmpegProgress', progress),
    });
    this.ytDlpManager = new YtDlpManager({
      cacheDir: opts.cacheDir,
      getConfiguredPath: () => this.cfg.dlOptions.ytDlpPath || '',
      getMirrorPrefix: () => this.resolveMirrorPrefix(),
      onInstalled: async path => {
        await this.saveConfig({ ytDlpPath: path } as M3u8DLOptions);
        // 安装后解析器必须立刻用新路径，否则仍会走旧缓存
        clearYtDlpVersionCache();
      },
      onStatus: status => this.wsSend('ytdlpStatus', status),
      onProgress: progress => this.wsSend('ytdlpProgress', progress),
    });
    this.conversionManager = new ConversionManager({
      filePath: resolve(opts.cacheDir, 'conversions.json'),
      // 转换输入只能来自下载目录与缓存目录，与 /localplay 的约束一致
      getAllowedRoots: () => [this.cfg.dlOptions.saveDir, this.options.cacheDir],
      resolveFfmpeg: () => this.ffmpegManager.resolveBin(this.cfg.dlOptions.ffmpegPath || ''),
      onChange: task => this.wsSend('conversion', task),
      onProgress: (id, percent) => this.wsSend('conversionProgress', { id, percent }),
      onRemove: id => this.wsSend('conversionDelete', id),
    });
    this.notifyDigestQueue = new NotificationDigest({
      intervalMs: NOTIFY_DIGEST_INTERVAL,
      flush: async (items, summary) => {
        if (!this.cfg.webOptions.notifyType) return;
        await sendNotification(this.cfg.webOptions, {
          event: 'digest',
          level: items.some(item => item.level === 'warning') ? 'warning' : 'info',
          ...summary,
        });
      },
    });
    installProcessGuard();
    process.on('exit', () => this.taskStore.flushSync());
    process.once('SIGINT', () => {
      this.taskStore.flushSync();
      process.exit(0);
    });
    process.once('SIGTERM', () => {
      this.taskStore.flushSync();
      process.exit(0);
    });
    this.ready = this.init();
  }

  /** 关闭 HTTP/WS 监听、清理周期任务并落盘任务队列（用于优雅停机与测试清理） */
  async close(): Promise<void> {
    for (const timer of [this.digestTimer, this.cacheCleanupTimer, this.accountPatrolTimer]) {
      if (timer) clearInterval(timer);
    }
    this.digestTimer = null;
    this.cacheCleanupTimer = null;
    this.accountPatrolTimer = null;
    this.subscriptionManager?.stopScheduler();
    for (const timer of this.progressPushTimers.values()) clearTimeout(timer);
    this.progressPushTimers.clear();
    this.taskStore.flushSync();
    await this.serverHandle?.close();
    this.serverHandle = null;
    this.wss = null;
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
    await this.taskStore.load();
    this.subscriptionManager = new SubscriptionManager({
      filePath: resolve(this.options.cacheDir, 'subscriptions.json'),
      hasTask: url => this.taskStore.items.has(url),
      startDownload: (url, options) => this.startDownload(url, options),
      resolveContext: (url, options) => {
        const { account, warnings } = this.credentialsManager.resolveWithWarnings(options.accountId, url);
        return {
          headers: resolveRequestHeaders({
            url,
            taskHeaders: options.headers,
            defaultHeaders: this.cfg.dlOptions.headers,
            cookies: account?.cookies,
          }),
          warnings,
        };
      },
      // 扫描失败与账号失效都要主动通知，否则追更会静默停摆
      notify: notice => {
        const { notifyType, notifyEvents } = this.cfg.webOptions;
        if (!notifyType || !['all', 'error'].includes(notifyEvents)) return;
        this.dispatchNotification({
          event: 'error',
          level: notice.level || 'error',
          title: notice.title,
          message: notice.message,
          url: notice.url,
          error: notice.error,
        });
      },
    });
    this.subscriptionManager.load();
    const handle = await createServerApp({
      port: this.options.port,
      host: this.options.host,
      token: this.options.token,
      serverInfo: this.serverInfo,
      checkDLFiles: () => this.taskStore.checkFiles(),
      getTasks: () => Object.fromEntries(this.taskStore.cloneForClient()),
    });
    this.app = handle.app;
    this.serverHandle = handle;
    this.wss = handle.getWss() as never;
    this.options.port = handle.getPort();
    this.initRouters();
    // 重启后 pending 任务无人触发：主动调度一次，后续由完成回调接力（issue #47）
    this.startNextPending();
    this.subscriptionManager.startScheduler();

    // 每日通知汇总：周期检查队列是否到期
    this.digestTimer = setInterval(() => void this.notifyDigestQueue.flushIfDue(), NOTIFY_DIGEST_CHECK_INTERVAL);
    this.digestTimer.unref();

    const runCacheCleanup = () => {
      if (this.cfg.webOptions.cacheRetentionDays <= 0) return;
      void this.cacheStorage
        .cleanupExpiredCache()
        .then(result => {
          if (result.removedDirectoryCount) {
            logger.info(`已清理 ${result.removedDirectoryCount} 个过期缓存目录，释放 ${formatByteSize(result.removedSize)}`);
          }
          for (const error of result.errors) logger.error('[cache:cleanup]', error);
        })
        .catch(error => logger.error('[cache:cleanup]', (error as Error).message));
    };
    runCacheCleanup();
    this.cacheCleanupTimer = setInterval(runCacheCleanup, CACHE_CLEANUP_INTERVAL);
    this.cacheCleanupTimer.unref();

    // 账号巡检：Cookie 到期直接标记过期，即将到期/未校验的 B 站账号重新校验，状态变化时广播
    const runAccountPatrol = () => {
      void this.credentialsManager
        .patrol()
        .then(result => {
          if (result.changed) this.wsSend('accounts', this.credentialsManager.list());
        })
        .catch(error => logger.error('[accounts:patrol]', (error as Error)?.message || error));
    };
    runAccountPatrol();
    this.accountPatrolTimer = setInterval(runAccountPatrol, ACCOUNT_PATROL_INTERVAL);
    this.accountPatrolTimer.unref();

    const dirs = getDirSummary();
    logger.info('Server initialized', 'cacheSize:', this.taskStore.items.size);
    logger.info('[目录] baseDir:', dirs.baseDir, 'cacheDir:', dirs.cacheDir);
    logger.info('[目录] logDir:', dirs.logDir, 'binDir:', dirs.binDir);

    logger.debug('Server initialized', this.options, sanitizeOptionsForLog(this.cfg.dlOptions));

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

  private async loadConfig(configPath?: string) {
    try {
      if (!configPath) configPath = this.options.configPath;
      const config = await readJsonFile<Partial<ServerRuntimeConfig>>(configPath);
      if (config) assign(this.cfg, config);
      // 请求头统一为字符串，便于前端编辑与展示
      this.cfg.dlOptions.headers = headersToText(this.cfg.dlOptions.headers);
      this.cfg.dlOptions.ytDlpPath = this.cfg.dlOptions.ytDlpPath?.trim() || undefined;
    } catch (error) {
      logger.error('Load config failed:', error);
    }
  }
  /**
   * 取当前生效的 GitHub 下载加速前缀。
   *
   * 优先 `githubMirrorPrefix`（新字段），回退旧字段 `ffmpegMirrorPrefix`，
   * 保证升级后旧配置仍然生效。
   */
  private resolveMirrorPrefix(): string {
    const raw = (this.cfg.webOptions.githubMirrorPrefix || this.cfg.webOptions.ffmpegMirrorPrefix || '').trim();
    if (!raw) return '';
    // 前端可存内置镜像 id，也可存自定义前缀；服务端统一解析成实际前缀
    const preset = GH_PROXY_MIRRORS.find(mirror => mirror.id === raw);
    return preset ? preset.prefix : raw;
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
      // 请求头统一以 `Key: Value` 文本保存；前端回显的是脱敏文本，占位符表示「保持原值」
      if (key === 'headers') {
        if (value === undefined || value === null) continue;
        this.cfg.dlOptions.headers = mergeRedactedHeaderText(
          headersToText(value as M3u8DLOptions['headers']),
          headersToText(this.cfg.dlOptions.headers)
        );
        continue;
      }
      // 侧栏隐藏项只接受字符串数组并去重
      if (key === 'sidebarHiddenItems') {
        const hidden = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
        this.cfg.webOptions.sidebarHiddenItems = [...new Set(hidden)];
        continue;
      }
      // yt-dlp 路径去除首尾空白；空串视为未配置，统一回退到环境变量/系统 PATH
      if (key === 'ytDlpPath') {
        const ytDlpPath = typeof value === 'string' ? value.trim() : '';
        this.cfg.dlOptions.ytDlpPath = ytDlpPath || undefined;
        continue;
      }
      // 通用加速前缀：写入新字段并清除旧的 ffmpeg 专用字段，避免两处值不一致
      if (key === 'githubMirrorPrefix') {
        const prefix = typeof value === 'string' ? value.trim() : '';
        this.cfg.webOptions.githubMirrorPrefix = prefix;
        this.cfg.webOptions.ffmpegMirrorPrefix = '';
        continue;
      }
      // 用固定白名单而非 `key in this.cfg.xxx`：后者会把默认对象里尚未赋值的合法可选字段（如 convert/delCache）误拒
      const isWeb = WEB_OPTION_KEY_SET.has(key);
      const isDl = DL_OPTION_KEY_SET.has(key);
      if (!isWeb && !isDl) {
        if (!SERVER_DERIVED_CONFIG_KEYS.has(key)) logger.warn('[saveConfig] 忽略未知配置项:', key);
        continue;
      }
      if (key === 'filterAds' && typeof value !== 'boolean') {
        logger.warn('[saveConfig] filterAds 必须为布尔值，已忽略:', value);
        continue;
      }
      if (isWeb) {
        (this.cfg.webOptions as Record<string, unknown>)[key] = value;
      } else {
        (this.cfg.dlOptions as Record<string, unknown>)[key] = value;
      }
    }

    this.ffmpegManager.invalidateCache();
    clearYtDlpVersionCache();

    await writeJsonFileAtomic(configPath, this.cfg);

    // 重新初始化代理
    await initProxy(this.cfg.dlOptions);
  }

  private async startDownload(url: string, options?: M3u8DLOptions) {
    if (!url) return logger.error('[satartDownload]Invalid URL:', url);
    options = options || {};

    // 登录态来自账号库：显式指定 accountId 时按指定值取，否则按域名自动匹配。
    // 账号缺失或已过期必须显式告警，否则任务会静默变成匿名下载。
    const { account, warnings: accountWarnings } = this.credentialsManager.resolveWithWarnings(options.accountId, url);
    // 下载请求头只含默认头与任务头：账号 Cookie 不注入媒体直链，避免泄露给 CDN 等第三方域名
    const mergedHeaders = resolveRequestHeaders({
      url,
      taskHeaders: options.headers,
      defaultHeaders: this.cfg.dlOptions.headers,
    });

    if (url.endsWith('.html')) {
      // 页面嗅探需要登录态：按目标地址的作用域注入账号 Cookie
      const pageHeaders = resolveRequestHeaders({
        url,
        taskHeaders: options.headers,
        defaultHeaders: this.cfg.dlOptions.headers,
        cookies: account?.cookies,
      });
      const item = Array.from(await getM3u8Urls({ url, headers: pageHeaders }))[0];
      if (!item) return logger.error('[startDownload]不是有效(包含)M3U8的地址:', url);
      url = item[0];
      if (!options.filename) options.filename = item[1];
    }

    // 注意：请求头已单独解析为最终生效值，避免展开 options 时被任务参数覆盖
    const mergedOptions: M3u8DLOptions = { ...this.cfg.dlOptions, ...options, cacheDir: this.options.cacheDir };
    if (Object.keys(mergedHeaders).length) mergedOptions.headers = mergedHeaders;
    else delete mergedOptions.headers;
    // 账号引用写入任务参数（可落盘），结构化 Cookie 只留在内存供本次运行使用
    if (account) {
      mergedOptions.accountId = account.id;
      mergedOptions.cookies = account.cookies;
    }

    // config.json 中可能残留旧的 ffmpegPath（如 WebUI 曾下载到 /app/bin/ffmpeg 但镜像重建后文件不存在）。
    // 用 configured → managed → system 的探测结果作为最终生效路径，避免状态显示可用但下载仍使用失效路径。
    const ffmpegBin = this.ffmpegManager.resolveBin(mergedOptions.ffmpegPath || '');
    if (ffmpegBin) mergedOptions.ffmpegPath = ffmpegBin;
    else delete mergedOptions.ffmpegPath;

    const { options: dlOptions } = await formatOptions(url, mergedOptions);
    if (!dlOptions.saveDir) dlOptions.saveDir = this.cfg.dlOptions.saveDir;
    const cacheItem = this.taskStore.items.get(url) || { options, dlOptions, status: 'pending', url };
    // 日志不能打印登录态：请求头脱敏后再输出
    logger.debug('startDownload', url, sanitizeOptionsForLog(dlOptions), cacheItem.status);

    if (cacheItem.status === 'resume') return;

    if (cacheItem.localVideo) {
      if (await checkFileExists(cacheItem.localVideo)) {
        if (cacheItem.status === 'done') return;
      } else {
        delete cacheItem.localVideo;
        if (cacheItem.endTime) delete cacheItem.endTime;
      }
    } else if (!this.taskStore.items.has(url)) {
      // 如果本地视频已存在，则重命名 filename
      const localVideo = resolve(dlOptions.saveDir, dlOptions.filename);
      const hasSameNameVideo = [...this.taskStore.items.values()].some(
        d => d.dlOptions.saveDir === dlOptions.saveDir && d.dlOptions.filename === dlOptions.filename
      );

      if (hasSameNameVideo || (await checkFileExists(localVideo))) {
        const ext = extname(localVideo) || '';
        dlOptions.filename = `${basename(localVideo, ext)}.${Date.now()}${ext}`;
        logger.info('存在重名视频，重命名filename：', gray(localVideo), '->', cyan(dlOptions.filename));
      }
    }

    // 复用已有任务（重新提交/恢复）时同步最新入参，避免后续 resume 与 pending 调度沿用旧账号或请求头
    cacheItem.options = options;
    cacheItem.dlOptions = dlOptions;

    const runId = ++this.nextTaskRunId;
    this.taskRunIds.set(cacheItem, runId);
    cacheItem.status = this.downloading >= this.cfg.webOptions.maxDownloads ? 'pending' : 'resume';
    // pending 优先级靠后
    if (cacheItem.status === 'pending' && this.taskStore.items.has(url)) this.taskStore.items.delete(url);
    this.taskStore.items.set(url, cacheItem);
    // 账号告警在入队时就写入，前端无需等到下载结束才看到
    if (accountWarnings.length) cacheItem.warnings = [...new Set([...(cacheItem.warnings || []), ...accountWarnings])];
    // pending 任务也必须立即落盘：否则重启后队列里未启动的任务全部丢失（issue #47）
    this.taskStore.save(true);
    this.wsSend('progress', url);

    if (cacheItem.status === 'pending') return;

    let workPoll: M3u8WorkerPool = cacheItem.workPoll;
    const opts: M3u8DLOptions = {
      ...dlOptions,
      showProgress: dlOptions.debug || this.options.debug,
      onCacheDir: cacheDir => {
        const item = this.taskStore.items.get(url);
        if (!item) return;
        if (!item.cacheDirs) item.cacheDirs = [];
        if (item.cacheDirs.includes(cacheDir)) return;
        item.cacheDirs.push(cacheDir);
        this.taskStore.save(true);
      },
      onInited: (stats, _i, wp) => {
        workPoll = wp;
        const item = this.taskStore.items.get(url);
        if (item && stats.cacheDir) item.cacheDir = stats.cacheDir;
      },
      onProgress: (_finished, _total, current, stats) => {
        const item = this.taskStore.items.get(url);
        if (!item) return false; // 已删除
        if (this.taskRunIds.get(item) !== runId) return false; // 已有新一轮运行接管，停止旧运行
        const status = item.status || 'resume';

        if (!item.cacheDir && current?.tsOut) item.cacheDir = dirname(current.tsOut);
        Object.assign(item, { ...stats, dlOptions, status, workPoll, url });
        this.taskStore.items.set(url, item);
        this.taskStore.save();

        // 每个分片完成都会回调一次，逐条推送会随分片数线性放大 WS 压力。
        // 这里做节流：常规进度最多 5 次/秒，终态与暂停立即推送。
        const isTerminal = status === 'pause' || status === 'done' || status === 'error' || _finished >= _total;
        if (isTerminal) {
          this.flushProgress(url);
        } else {
          this.scheduleProgressPush(url);
        }

        return status !== 'pause';
      },
    };
    const afterDownload = async (r: M3u8DLResult, url: string) => {
      const current = this.taskStore.items.get(url);
      // 任务已删除或已有新一轮运行接管（runId 已变更）时，旧一轮的迟到收尾直接丢弃
      if (!current || this.taskRunIds.get(current) !== runId) return;

      // aria2 等外部后端在暂停/删除后异步退出：保留暂停状态，且不要把已删除任务重新写回队列
      if (r.paused) {
        if (current.status === 'pause') {
          current.errmsg = '';
          delete current.endTime;
          this.taskStore.items.set(url, current);
          this.wsSend('progress', url);
          this.taskStore.save(true);
        }
        this.startNextPending();
        return;
      }

      const item = this.taskStore.items.get(url) || cacheItem;

      if (r.filepath && (await checkFileExists(r.filepath))) {
        item.localVideo = r.filepath;
        item.downloadedSize = (await fsPromises.stat(r.filepath)).size;
      } else if (!r.errmsg && opts.convert !== false) r.errmsg = '下载失败';

      item.endTime = Date.now();
      item.errmsg = r.errmsg;
      if (r.adFilter) item.adFilter = r.adFilter;
      else delete item.adFilter;
      // 非致命告警：可选步骤失败（如缺少 ffmpeg 未能合并外挂音轨），不影响任务成功状态。
      // 账号相关的告警（缺失/过期）在入队时已写入，这里与下载结果合并去重。
      const warnings = [...new Set([...accountWarnings, ...(r.warnings || [])])];
      if (warnings.length) item.warnings = warnings;
      else delete item.warnings;
      item.status = r.isExist ? 'done' : r.errmsg ? 'error' : 'done';
      logger.info('Download complete:', item.status, red(r.errmsg), gray(url), cyan(r.filepath));

      this.taskStore.items.set(url, item);
      this.flushProgress(url);
      this.taskStore.save(true);
      this.startNextPending();

      const event = item.status === 'done' ? 'success' : 'error';
      const title = t(event === 'success' ? 'download.status.completed' : 'download.status.failed', getLang());
      const message = item.options?.filename || item.dlOptions?.filename || item.url;
      this.dispatchNotification({
        event,
        level: event === 'error' ? 'error' : item.warnings?.length ? 'warning' : 'info',
        title: `[m3u8-dl] ${title}`,
        message: event === 'success' ? message : `${message}\n${item.errmsg || ''}`,
        url: item.url,
        localVideo: item.localVideo,
        error: item.errmsg,
      });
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
        logger.debug('Downloading with VideoParser', sanitizeOptionsForLog(dlOptions), url);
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
    const nextItem = this.taskStore.items.entries().find(([_url, d]) => d.status === 'pending');
    if (nextItem) {
      this.startDownload(nextItem[0], nextItem[1].options);
      this.wsSend('progress', nextItem[0]);
    }
  }

  /**
   * 进度推送节流：同一任务在 PROGRESS_PUSH_INTERVAL 内最多推一次。
   * 合并同任务的多次更新，避免分片数很大时 WS 消息数线性增长。
   */
  private scheduleProgressPush(url: string) {
    const now = Date.now();
    const last = this.progressPushAt.get(url) || 0;
    if (now - last >= PROGRESS_PUSH_INTERVAL) {
      this.flushProgress(url);
      return;
    }
    // 已有待推送的定时器则复用，只更新「需要推送」的事实
    if (this.progressPushTimers.has(url)) return;
    const timer = setTimeout(
      () => {
        this.progressPushTimers.delete(url);
        this.flushProgress(url);
      },
      PROGRESS_PUSH_INTERVAL - (now - last)
    );
    timer.unref();
    this.progressPushTimers.set(url, timer);
  }

  /** 立即推送并记录时间，同时清掉该任务上待定的定时器 */
  private flushProgress(url: string) {
    this.progressPushAt.set(url, Date.now());
    const timer = this.progressPushTimers.get(url);
    if (timer) {
      clearTimeout(timer);
      this.progressPushTimers.delete(url);
    }
    this.wsSend('progress', url);
  }

  /** 切换监听地址（WebUI 设置「局域网访问」后调用）。返回实际端口。 */
  async rebindHost(host: string, port?: number): Promise<number> {
    if (!this.serverHandle) throw new Error('服务尚未启动');
    const previousHost = this.options.host || '127.0.0.1';
    const nextPort = port || this.options.port || 6600;
    try {
      const actualPort = await this.serverHandle.rebind(host, nextPort);
      this.options.host = host;
      this.options.port = actualPort;
      this.wss = this.serverHandle.getWss() as never;
      return actualPort;
    } catch (error) {
      this.options.host = previousHost;
      this.wss = this.serverHandle.getWss() as never;
      throw error;
    }
  }

  private wsSend(type = 'progress', data?: unknown) {
    // rebind 后 this.wss 指向新实例，统一从这里取；服务关闭后可能为空，直接忽略
    const wss = this.serverHandle?.getWss() || this.wss;
    if (!wss) return;
    if (type === 'tasks' && !data) {
      data = Object.fromEntries(this.taskStore.cloneForClient());
    } else if (type === 'progress' && typeof data === 'string') {
      const item = this.taskStore.items.get(data);
      if (!item) return;

      data = [{ ...sanitizeTaskItem(item, { redact: true }), url: data }];
    }

    // 广播进度信息给所有客户端
    wss.clients.forEach(client => {
      if (client.readyState === 1) client.send(JSON.stringify({ type, data }));
    });
  }

  /**
   * 统一发送通知（含每日汇总与级别过滤）。
   *
   * - 错误级别始终即时发送；
   * - `notifyDigest=daily` 时，info/warning 级别进入每日汇总队列，避免批量任务刷屏。
   */
  private dispatchNotification(payload: NotificationPayload) {
    const { notifyType, notifyEvents, notifyDigest } = this.cfg.webOptions;
    if (!notifyType) return;
    if (!['test', 'digest'].includes(payload.event) && !['all', payload.event].includes(notifyEvents)) return;

    const level = payload.level || (payload.event === 'error' ? 'error' : 'info');
    if (notifyDigest === 'daily' && level !== 'error' && !['test', 'digest'].includes(payload.event)) {
      this.notifyDigestQueue.add({
        level: level === 'warning' ? 'warning' : 'info',
        title: payload.title,
        message: payload.message,
        url: payload.url,
      });
      return;
    }

    void sendNotification(this.cfg.webOptions, payload).catch(error => logger.error('[notification]', error?.message || error));
  }
  /**
   * 注册全部 REST 路由。
   *
   * 按功能域拆成多个注册函数，避免单个方法膨胀到无法维护；
   * 新增路由请放进语义最接近的那一个。
   */
  private initRouters() {
    const { app } = this;
    registerBaseRouters(app, {
      cfg: this.cfg,
      saveConfig: config => this.saveConfig(config),
      getHost: () => this.options.host || '127.0.0.1',
      getPort: () => this.options.port || 0,
      rebindHost: host => this.rebindHost(host),
      getToken: () => this.options.token,
      getDiagnostics: () =>
        buildDiagnosticBundle({
          version: this.serverInfo.version,
          cfg: this.cfg,
          host: this.options.host || '127.0.0.1',
          port: this.options.port || 0,
          tokenConfigured: Boolean(this.options.token),
          tasks: this.taskStore.cloneForClient().map(([, item]) => item as unknown as Record<string, unknown>),
          accounts: this.credentialsManager.list(),
          ffmpeg: this.ffmpegManager.status,
          ytDlp: this.ytDlpManager.status,
        }),
      getSiteRules: refresh =>
        getSiteRules({
          forceRefresh: refresh,
          remoteUrl: resolveSiteRulesRemoteUrl(),
          webOptions: this.cfg.webOptions,
        }),
    });
    // 目录汇总：便于排查「文件到底写哪了」
    app.get('/api/env', (_req, res) => {
      res.json({ code: 0, data: { ...getDirSummary(), host: this.options.host || '127.0.0.1', port: this.options.port } });
    });
    registerStorageRouters(app, {
      cfg: this.cfg,
      cacheStorage: this.cacheStorage,
    });
    registerSearchRouters(app, {
      cfg: this.cfg,
      searchApiManager: this.searchApiManager,
      credentialsManager: this.credentialsManager,
    });
    registerAccountRouters(app, {
      credentialsManager: this.credentialsManager,
      wsSend: (type, data) => this.wsSend(type, data),
    });
    registerSubscriptionRouters(app, {
      subscriptionManager: this.subscriptionManager,
    });
    registerFfmpegRouters(app, {
      ffmpegManager: this.ffmpegManager,
    });
    registerYtDlpRouters(app, {
      ytDlpManager: this.ytDlpManager,
    });
    registerTaskRouters(app, {
      cfg: this.cfg,
      taskStore: this.taskStore,
      credentialsManager: this.credentialsManager,
      startDownload: (url, options) => this.startDownload(url, options),
      startNextPending: () => this.startNextPending(),
      wsSend: (type, data) => this.wsSend(type, data),
    });
    registerLocalRouters(app, {
      cfg: this.cfg,
      credentialsManager: this.credentialsManager,
      options: {
        cacheDir: this.options.cacheDir,
        limitFileAccess: this.options.limitFileAccess,
      },
    });
    registerConversionRouters(app, {
      conversionManager: this.conversionManager,
      getAllowedRoots: () => [this.cfg.dlOptions.saveDir, this.options.cacheDir],
    });
  }
}
