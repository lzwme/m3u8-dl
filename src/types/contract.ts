/**
 * 前后端传输契约：REST API 与 WebSocket 消息的数据结构。
 *
 * 这是服务端与 WebUI 之间的**唯一类型真相源**：
 * - 服务端：`src/server/download-server.ts` 直接使用；
 * - WebUI：从 `@lzwme/m3u8-dl/contract` 导入类型与纯函数。
 *
 * 约束：本文件只能定义纯数据结构与不依赖后端实现的纯函数，禁止 import 后端实现模块
 * （如 `./m3u8.js`、`@lzwme/fe-utils`），否则 WebUI 侧将无法解析类型。
 */

import type { AccountSite } from '../shared/account-sites.js';
import type { SiteRule, SiteRuleset } from '../shared/site-rules.js';

export type { AccountSite, SiteRule, SiteRuleset };

/** 广告分片识别命中的规则（与 `src/lib/ad-filter.ts` 共用） */
export type AdFilterReason =
  | 'source-marker'
  | 'foreign-directory'
  | 'ad-keyword'
  | 'duplicate-uri'
  | 'fps-mismatch'
  | 'key-mismatch'
  | 'name-length'
  | 'numbering-gap'
  | 'foreign-run';

/** 广告过滤结果状态 */
export type AdFilterStatus =
  'filtered' | 'manual' | 'none' | 'disabled' | 'skipped-not-vod' | 'skipped-external-tracks' | 'aborted-few-segments' | 'aborted-ratio';

/** 一个连续疑似广告区间，时间为过滤前的原始播放列表时间轴（秒） */
export interface AdFilterRange {
  start: number;
  end: number;
  duration: number;
  count: number;
  reasons: AdFilterReason[];
}

/** 广告识别与过滤统计，随任务持久化并下发到 WebUI */
export interface AdFilterStats {
  status: AdFilterStatus;
  /** 识别到（或已剔除）的疑似广告分片数 */
  removedCount: number;
  /** 疑似广告总时长（秒） */
  removedDuration: number;
  /** 过滤前的分片总数与总时长（秒） */
  originalTsCount: number;
  originalDuration: number;
  reasons: AdFilterReason[];
  /** 连续广告区间，可用于下载前预览与回填 ignoreSegments */
  ranges: AdFilterRange[];
}

/** 把广告区间格式化为 `ignoreSegments` 可用的时间范围字符串 */
export function adRangesToIgnoreSegments(ranges: AdFilterRange[]): string {
  return ranges.map(range => `${range.start}-${range.end}`).join(',');
}

/** 下载进度统计（传输形态）。服务端的 M3u8DLProgressStats 是其必填化超集 */
export interface DownloadStats {
  /** 开始下载的时间 */
  startTime?: number;
  /** 下载完成的时间 */
  endTime?: number;
  /** 下载进度百分比 */
  progress?: number;
  /** 总 ts 数量 */
  tsCount?: number;
  /** 已下载成功的 ts 数量 */
  tsSuccess?: number;
  /** 已下载失败的 ts 数量 */
  tsFailed?: number;
  /** 视频总时长 */
  duration?: number;
  /** 视频总大小 */
  size?: number;
  /** 已下载的大小 */
  downloadedSize?: number;
  /** 平均下载速度 */
  avgSpeed?: number;
  /** 平均下载速度描述 */
  avgSpeedDesc?: string;
  /** 实时下载速度 */
  speed?: number;
  /** 实时下载速度（格式化描述） */
  speedDesc?: string;
  /** 预估剩余时间 */
  remainingTime?: number;
  /** 本地 m3u8 文件路径 */
  localM3u8?: string;
  /** 本地视频文件路径（合并后的视频文件） */
  localVideo?: string;
  /** 本地保存的文件名 */
  filename?: string;
  /** 并发下载线程数 */
  threadNum?: number;
  /** 最新的错误信息 */
  errmsg?: string;
  /**
   * 非致命告警。
   *
   * 表示「可选步骤未完成」，不影响任务的成功状态，例如：
   * 缺少 ffmpeg 导致外挂音轨未能合并、字幕未能内嵌。
   */
  warnings?: string[];
  /** 广告分片识别与过滤统计（正常信息，不影响任务成功状态） */
  adFilter?: AdFilterStats;
}

/** 任务状态 */
export type TaskStatus = 'pause' | 'resume' | 'done' | 'pending' | 'error';

/** 失败类别：用于把原始报错归类成「哪一类问题」 */
export type FailureCategory =
  'auth' | 'forbidden' | 'expired' | 'notFound' | 'segments' | 'ffmpeg' | 'parse' | 'disk' | 'network' | 'unknown';

/** 建议动作：前端据此渲染一键入口 */
export type FailureAction = 'retry' | 'account' | 'ffmpeg' | 'storage' | 'headers';

/** 失败诊断结果。仅作为建议，不改变任务的失败状态 */
export interface FailureDiagnosis {
  category: FailureCategory;
  /** 建议动作，按优先级排列 */
  actions: FailureAction[];
}

/** 普通文件下载后端 */
export type DownloadBackend = 'builtin' | 'aria2';

/** 媒体库归集、命名与 NFO 元数据选项 */
export interface MediaLibraryOptions {
  /** 剧集名称，同时作为默认归集目录 */
  series?: string;
  /** 季号，默认 1 */
  season?: number;
  /** 集号，批量下载时可作为起始集号递增 */
  episode?: number;
  /** 单集标题，默认使用原文件名 */
  episodeTitle?: string;
  /** 命名模板，支持 {series}、{season:02}、{episode:02}、{title}、{year}、{author} */
  template?: string;
  /** 下载成功后生成同名 Kodi NFO */
  nfo?: boolean;
  plot?: string;
  year?: number;
  cover?: string;
  author?: string;
}

/** 任务参数。为 M3u8DLOptions 的传输子集，避免 WebUI 依赖 Node 类型 */
export interface TaskOptions {
  filename?: string;
  url?: string;
  title?: string;
  saveDir?: string;
  ignoreSegments?: string;
  /** 是否自动识别并过滤疑似广告分片；未设置时使用服务端全局配置 */
  filterAds?: boolean;
  /** HLS 清晰度：best/worst、分辨率高度或 BANDWIDTH */
  quality?: string | number;
  /** HLS 外挂音轨名称、语言或 groupId:name；none 表示禁用 */
  audioTrack?: string;
  /** HLS 字幕轨名称、语言、groupId:name 或 default */
  subtitle?: string;
  /** B 站分 P 选择：all 或 1,3-5 */
  bilibiliPages?: string;
  /** 是否内嵌字幕到 MP4；否则保存同名 WebVTT 文件 */
  embedSubtitle?: boolean;
  /** 是否按 HLS 直播模式持续录制 */
  live?: boolean;
  /** 直播录制时长（秒），0 表示直到手动停止 */
  liveDuration?: number;
  /** 媒体库归集、命名模板与 NFO 元数据 */
  library?: MediaLibraryOptions;
  /** 请求头，`Key: Value` 每行一条。任务显式提供时以任务为准，留空串表示不使用全局默认 */
  headers?: string;
  /**
   * 站点账号 id（账号库引用）。
   *
   * 登录态只存账号库，任务仅保存引用；未指定时按目标地址的域名自动匹配账号。
   */
  accountId?: string;
  /** 普通文件下载后端；未设置时使用服务端全局配置 */
  downloadBackend?: DownloadBackend;
  aria2RpcUrl?: string;
  aria2Secret?: string;
}

/** 批量提交中单个输入项的结果 */
export interface DownloadSubmitResult {
  /** 提交时的原始地址 */
  url: string;
  /** 该项是否至少成功启动了一个任务 */
  ok: boolean;
  /** 展开出的任务数量 */
  count?: number;
  /** 该项已存在相同地址的任务 */
  duplicate?: boolean;
  /** 展开或启动失败的原因 */
  error?: string;
  /** 账号缺失/过期等非致命告警，供前端提示 */
  warnings?: string[];
}

/** 服务端下发到客户端的任务数据（CacheItem 去除内部字段后的形态） */
export interface TaskItem extends DownloadStats {
  /** 任务地址，同时作为任务的唯一标识 */
  url: string;
  status: TaskStatus;
  /** 当前任务的主缓存目录 */
  cacheDir?: string;
  /** 主视频与附属音轨实际使用的缓存目录，可能包含嵌套路径 */
  cacheDirs?: string[];
  /** 用户设置的参数 */
  options?: TaskOptions;
  /** 格式化后实际下载使用的参数 */
  dlOptions?: TaskOptions;
  /** 失败诊断：分类与建议动作，仅在任务失败时给出 */
  diagnosis?: FailureDiagnosis;
}

/** 播放页订阅。定时提取页面中的视频地址，仅将新增地址加入下载队列 */
export interface Subscription {
  id: string;
  name: string;
  url: string;
  /** 子页面地址过滤正则，仅对网页订阅生效 */
  subUrlRegex?: string;
  intervalMinutes: number;
  enabled: boolean;
  options: TaskOptions;
  /** 已发现的视频地址，用于跨重启去重 */
  knownUrls: string[];
  lastCheckAt?: number;
  lastError?: string;
  createdAt: number;
}

export interface SubscriptionCheckResult {
  found: number;
  added: number;
}

/** 下载队列状态。`GET /api/queue/status` */
export interface QueueStatus {
  queueLength: number;
  activeDownloads: string[];
  maxConcurrent: number;
}

/** 服务端信息。WebSocket `serverInfo` 消息 */
export interface ServerInfo {
  version: string;
  ariang: boolean;
  /** 可供同一局域网设备访问的 WebUI 地址，不包含访问令牌 */
  accessUrls: string[];
}

/** 服务端配置。`GET|POST /api/config`，为 webOptions 与 dlOptions 的扁平合并 */
export interface ServerConfig {
  threadNum: number;
  /** 单任务平均下载速度上限，单位字节/秒。0 表示不限速 */
  maxSpeed: number;
  saveDir: string;
  delCache: boolean;
  convert: boolean;
  /** 是否自动识别并过滤疑似广告分片（全局默认值，新建下载可单独覆盖） */
  filterAds?: boolean;
  /** 允许合并已有分片的失败比例（0-1），0 表示必须全部分片成功才合并 */
  maxFailedRatio?: number;
  /**
   * 通用 GitHub 下载加速前缀。
   *
   * 作用于所有从 GitHub 下载的资源（ffmpeg、yt-dlp 等）。
   *
   * 两种取值：
   * - 内置镜像 id（如 `gh-proxy`），见 `GET /api/github-mirrors`
   * - 用户自定义的完整前缀；三者写法均可：代理域名前缀 / 含 github.com 的镜像根 / 完整发布目录
   *
   * 空串表示直连 GitHub。
   */
  githubMirrorPrefix?: string;
  /**
   * @deprecated 已合并为 `githubMirrorPrefix`，读取时优先用新字段。
   * 保留仅为兼容旧版本写入的 config.json。
   */
  ffmpegMirrorPrefix?: string;
  showPreview: boolean;
  showLocalPlay: boolean;
  maxDownloads: number;
  /** 过期分片缓存保留天数。0 表示不自动清理，手动清理也需先设置正数 */
  cacheRetentionDays: number;
  /** 任务终态通知渠道。空字符串表示关闭通知 */
  notifyType: '' | 'webhook' | 'bark' | 'telegram' | 'feishu' | 'wecom';
  /** 触发通知的任务事件 */
  notifyEvents: 'all' | 'success' | 'error';
  /**
   * 通知聚合方式。
   *
   * - `off`：即时通知（默认）
   * - `daily`：非错误通知按天合并为一条汇总，错误仍即时发送，避免批量任务刷屏
   */
  notifyDigest?: 'off' | 'daily';
  /** 通用 Webhook 地址，以 POST JSON 发送任务信息 */
  notifyWebhookUrl: string;
  /** Bark 服务地址，需包含设备 Key，如 https://api.day.app/device-key */
  notifyBarkUrl: string;
  /** Telegram Bot Token */
  notifyTelegramToken: string;
  /** Telegram Chat ID */
  notifyTelegramChatId: string;
  /** 飞书自定义机器人 Webhook 地址 */
  notifyFeishuUrl: string;
  /** 企业微信群机器人 Webhook 地址 */
  notifyWecomUrl: string;
  ffmpegPath: string;
  /** yt-dlp 可执行文件路径，留空使用系统 PATH */
  ytDlpPath?: string;
  /** 普通文件与解析器直链下载后端 */
  downloadBackend?: DownloadBackend;
  /** aria2 JSON-RPC 地址 */
  aria2RpcUrl?: string;
  /** aria2 RPC 密钥 */
  aria2Secret?: string;
  /** 全局默认请求头。`Key: Value` 每行一条；任务未填写时生效，任务显式填写（含空串）时以任务为准 */
  headers?: string;
  /** 代理模式。可选值：custom, system, disabled */
  proxyMode?: 'custom' | 'system' | 'disabled';
  /**
   * 服务监听地址。`127.0.0.1` 仅本机；`0.0.0.0` 允许局域网访问。
   * 变更会重启 HTTP 监听（路由与中间件不变，下载任务不受影响）。
   */
  host?: string;
  /**
   * 敏感字段是否已在服务端配置。
   *
   * 明文凭据（通知 token、webhook、aria2 密钥）不再随 `/api/config` 下发，
   * 前端据此显示「已配置」；保存时留空表示不修改。
   */
  sensitiveHasValue?: Record<string, boolean>;
  /** 是否已设置访问密码。只回显布尔值，不下发明文 */
  tokenConfigured?: boolean;
  /** 代理地址（custom 模式生效） */
  proxyUrl?: string;
  /** 不走代理的地址列表 */
  noProxy?: string;
  /** 侧栏中隐藏的导航项 key；下载管理、已完成、配置设置为固定项，不可隐藏 */
  sidebarHiddenItems?: string[];
}

/** 分片缓存与所在文件系统的用量。`GET /api/storage` */
export interface StorageUsage {
  /** 所有任务分片目录的总大小（字节） */
  cacheSize: number;
  cacheDirectoryCount: number;
  /** 未完成任务占用、禁止清理的缓存大小（字节） */
  protectedSize: number;
  /** 按当前保留天数可清理的缓存大小（字节） */
  cleanableSize: number;
  cleanableDirectoryCount: number;
  /** 当前生效的缓存保留天数；0 时不计算可清理项 */
  retentionDays: number;
  diskFree: number;
  diskTotal: number;
}

/** 过期缓存清理结果。`POST /api/storage/cleanup` */
export interface CacheCleanupResult {
  usage: StorageUsage;
  removedSize: number;
  removedDirectoryCount: number;
  errors: string[];
}

/** 采集站 API 返回格式 */
export type CollectionApiType = 'json' | 'xml';

/** 已配置的采集站 API */
export interface CollectionApiSite {
  id: string;
  name: string;
  /** 规范化后的采集 API 地址 */
  api: string;
  /** 探测得到的响应格式 */
  apiType: CollectionApiType;
  /** 是否支持关键字搜索（wd 参数） */
  supportsSearch: boolean;
  /** 是否支持列表采集（ac=list） */
  supportsCollection: boolean;
  /** 是否参与搜索 */
  enabled: boolean;
  updatedAt?: number;
}

/** 新增或修改采集站 API 的输入 */
export interface CollectionApiSiteInput {
  name?: string;
  api: string;
  apiType?: CollectionApiType;
  supportsSearch?: boolean;
  supportsCollection?: boolean;
  enabled?: boolean;
}

/** 域名/地址自动探测结果。`POST /api/search/apis/probe` */
export interface CollectionApiProbeResult {
  /** 探测到的可用 API 地址 */
  api: string;
  /** 默认名称，取自域名 */
  name: string;
  apiType: CollectionApiType;
  supportsSearch: boolean;
  supportsCollection: boolean;
}

/** 健康检测中单个请求维度的实测结果 */
export interface CollectionApiCheckProbe {
  ok: boolean;
  /** 失败原因；成功时为空 */
  error?: string;
}

/** 采集站一键健康检测结果（`POST /api/search/apis/check`） */
export interface CollectionApiCheckResult {
  id: string;
  /** 配置声明的能力是否全部实测可用 */
  ok: boolean;
  /** 实测总耗时（毫秒，并行请求） */
  latencyMs: number;
  /** 实测响应格式 */
  apiType?: CollectionApiType;
  /** 列表采集接口（`ac=list`）实测结果 */
  list: CollectionApiCheckProbe;
  /** 关键字搜索接口（`wd=`）实测结果 */
  search: CollectionApiCheckProbe;
  /** 异常摘要（各失败维度原因去重合并）；ok 为 true 时为空 */
  error?: string;
}

/** 远程配置导入时解析出的单个站点（`POST /api/search/apis/import/preview`） */
export interface CollectionApiImportSite {
  name: string;
  api: string;
  home?: string;
  /** 远程配置里标明是否启用；缺省视为启用 */
  enabled?: boolean;
  remark?: string;
  /** 本次导入前已存在于本地配置 */
  exists?: boolean;
}

/** 远程配置解析预览结果（`POST /api/search/apis/import/preview`） */
export interface CollectionApiImportPreview {
  /** 用户输入的原始地址 */
  url: string;
  /** 实际请求地址（GitHub 地址会拼接全局加速前缀并转为 raw） */
  requestUrl: string;
  /** 是否应用了全局 GitHub 加速前缀 */
  mirrorApplied: boolean;
  /** 识别到的数据格式 */
  format: 'remote-config' | 'ziyuanzhan' | 'generic-list' | 'unknown';
  sites: CollectionApiImportSite[];
  total: number;
  existingCount: number;
}

/** 导入执行结果（`POST /api/search/apis/import`） */
export interface CollectionApiImportResult {
  added: CollectionApiSite[];
  /** 已存在而跳过的 API 地址 */
  skipped: string[];
  failed: { api: string; name?: string; error: string }[];
}

/** 多源搜索时单个来源的执行结果 */
export interface CollectionSearchSourceResult {
  apiId?: string;
  apiName: string;
  api: string;
  success: boolean;
  /** 本次返回的条目数 */
  count: number;
  /** 来源返回的总命中条数 */
  total?: number;
  /** 当前页码（从 1 开始） */
  page?: number;
  /** 来源返回的总页数 */
  pageCount?: number;
  error?: string;
}

/** 多源聚合搜索结果。`POST /api/search` */
export interface CollectionSearchResponse {
  items: CollectionSearchItem[];
  sources: CollectionSearchSourceResult[];
}

/** 采集站分类项（苹果 CMS `class` 数组 / XML `<ty>` 节点） */
export interface CollectionCategory {
  type_id: number | string;
  type_name: string;
  /** 父分类 id，0 或缺省表示顶级分类 */
  type_pid?: number | string;
}

/** 单源采集列表 / 单源分页结果。`POST /api/search/list` 与单源搜索 */
export interface CollectionListResult {
  items: CollectionSearchItem[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  categories: CollectionCategory[];
}

export interface CollectionSearchItem {
  vod_id: number | string;
  vod_name: string;
  type_id?: number | string;
  type_name?: string;
  /** 副标题 */
  vod_sub?: string;
  vod_en?: string;
  /** 年份 */
  vod_year?: string;
  /** 更新时间 */
  vod_time?: string;
  /** 更新备注，如「第10集」「HD」 */
  vod_remarks?: string;
  /** 封面图 URL */
  vod_pic?: string;
  /** 演员 */
  vod_actor?: string;
  /** 导演 */
  vod_director?: string;
  /** 地区 */
  vod_area?: string;
  /** 语言 */
  vod_lang?: string;
  /** 类型标签（逗号分隔） */
  vod_class?: string;
  vod_tag?: string;
  /** 豆瓣评分 */
  vod_douban_score?: string | number;
  /** 站内评分 */
  vod_score?: string | number;
  /** 是否完结（0 连载 / 1 完结，各站定义可能不同，仅透传） */
  vod_isend?: number | boolean;
  /** 简短简介 */
  vod_blurb?: string;
  vod_content?: string;
  vod_play_url?: string;
  vod_play_from?: string;
  /** 结果所属的采集 API 配置 id（聚合搜索时由服务端附加） */
  api_id?: string;
  /** 结果所属的采集 API 名称 */
  api_name?: string;
  /** 结果所属的采集 API 地址 */
  api_url?: string;
  /** 结果所属的采集 API 响应格式 */
  api_type?: CollectionApiType;
}

export interface CollectionEpisode {
  name: string;
  url: string;
  source?: string;
}

/** 按播放线路分组的剧集列表（对应 `vod_play_url` 中 `$$$` 分隔的每一段） */
export interface CollectionPlayGroup {
  /** 线路名称（来自 `vod_play_from`，缺省时为「线路 N」） */
  source: string;
  episodes: CollectionEpisode[];
}

export interface CollectionDetail {
  info: CollectionSearchItem;
  /** 全部剧集平铺列表（向后兼容） */
  episodes: CollectionEpisode[];
  /** 按线路分组的剧集列表 */
  playGroups: CollectionPlayGroup[];
}

/** ffmpeg 下载源 */
export interface FfmpegSource {
  id: string;
  label: string;
  /**
   * 下载地址。
   *
   * 模板形态含 `{release}` 与 `{filename}` 占位符；
   * `GET /api/ffmpeg/sources` 返回的是已按当前版本展开的实际地址。
   */
  url: string;
}

/** ffmpeg 最新版本查询结果 */
export interface FfmpegLatestRelease {
  /** 最新 release tag；查询失败时为内置兜底版本 */
  release: string;
  /** 是否成功从远端查询到最新版本 */
  online: boolean;
}

/** ffmpeg 检测状态 */
export interface FfmpegStatus {
  available: boolean;
  /** 解析到的 ffmpeg 版本，如 6.1.1 */
  version: string;
  /** 当前生效的可执行文件路径 */
  path: string;
  /** 路径来源：配置指定 / 应用托管 / 系统 PATH / 未找到 */
  source: 'configured' | 'managed' | 'system' | 'none';
  /** 应用托管目录中的 ffmpeg 路径（用于提示下载位置） */
  managedPath: string;
  managedExists: boolean;
  /** 内置安装器对应的 ffmpeg-static 发布版本 */
  targetVersion: string;
}

/** ffmpeg 下载进度。通过 WebSocket `ffmpegProgress` 消息广播 */
export interface FfmpegProgress {
  status: 'downloading' | 'decompressing' | 'done' | 'error';
  percent: number;
  downloaded: number;
  size: number;
  speed: number;
  source?: string;
  message?: string;
}

/** yt-dlp 下载源（与 ffmpeg 同构） */
export interface YtDlpSource {
  id: string;
  label: string;
  /** 下载地址模板，含 `{release}` 与 `{asset}` 占位符 */
  url: string;
}

/** yt-dlp 检测状态 */
export interface YtDlpStatus {
  available: boolean;
  /** 解析到的版本，形如 2026.12.12 */
  version: string;
  /** 当前生效的可执行文件路径 */
  path: string;
  /** 路径来源：配置指定 / 应用托管 / 系统 PATH / 未找到 */
  source: 'configured' | 'managed' | 'system' | 'none';
  /** 应用托管目录中的路径（用户手动放这里也能被识别） */
  managedPath: string;
  managedExists: boolean;
  /** 当前平台是否有对应的官方构建可供下载 */
  platformSupported: boolean;
  /** 是否可一键更新（托管安装且平台支持时） */
  managedUpdatable: boolean;
  /** 远端最新版本；查询失败时为空串 */
  latestVersion?: string;
  /**
   * 探测是否已完成。
   *
   * `available: false` 同时表示「确定未安装」和「还没探测完」，
   * 仅看 available 会把「检测中/检测失败」误报为「未安装」。
   * 前端应据 `probeState` 区分展示：
   * - `pending`：尚未开始或正在进行，不可断言未安装
   * - `failed`：探测过程本身出错（超时/异常），结果不可信
   * - `done`：探测完成，此时 `available` 才是结论
   */
  probeState?: 'pending' | 'done' | 'failed';
  /** 探测失败时的原因，供 UI 展示 */
  probeError?: string;
}

/** yt-dlp 下载进度 */
export interface YtDlpProgress {
  status: 'downloading' | 'verifying' | 'installing' | 'done' | 'error';
  percent: number;
  downloaded: number;
  size: number;
  speed: number;
  source?: string;
  message?: string;
}

/** REST API 统一响应结构 */
export interface ApiResponse<T = unknown> {
  code: number;
  message?: string;
  data?: T;
}

/** 支持保存登录态的站点 */

/**
 * 账号登录态。
 *
 * - `active`：最近一次校验确认已登录
 * - `expired`：Cookie 已过期或校验确认未登录
 * - `unknown`：站点未提供校验接口，仅表示 Cookie 已保存
 */
export type AccountStatus = 'active' | 'expired' | 'unknown';

/** 站点账号（对外形态，**不含 Cookie 明文**） */
export interface AccountProfile {
  id: string;
  site: AccountSite;
  /** 展示名称：登录昵称或用户备注 */
  label: string;
  status: AccountStatus;
  /**
   * 是否为该站点的默认账号。
   *
   * 每个站点最多一个默认账号；任务未显式指定账号时优先使用它。
   */
  isDefault?: boolean;
  /** 已保存的 Cookie 名称，不含值 */
  cookieNames: string[];
  /** 最近一次校验登录态的时间 */
  checkedAt?: number;
  /** 最早的非会话 Cookie 过期时间（秒级时间戳） */
  expiresAt?: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * 结构化 Cookie（传输形态）。
 *
 * 与服务端 `CookieEntry` 同构，供 Electron 会话导入等来源直接提交，
 * 避免为了保留域/路径/过期信息而序列化成文本。
 */
export interface AccountCookie {
  name: string;
  value: string;
  /** 所属域，如 `.bilibili.com` */
  domain: string;
  /** 路径，默认 `/` */
  path?: string;
  /** 仅在 https 请求中发送 */
  secure?: boolean;
  /** 过期时间（秒级时间戳）；0 或缺省表示会话 Cookie */
  expires?: number;
  /** HttpOnly Cookie，仅用于标记，不影响请求注入 */
  httpOnly?: boolean;
}

/** 新增或更新账号的输入 */
export interface AccountInput {
  /** 指定 id 时更新已有账号，否则新增一个账号 */
  id?: string;
  site: AccountSite;
  /** 用户粘贴的 Cookie 文本：`Cookie: a=1; b=2` 或 Netscape `cookies.txt` */
  cookie?: string;
  /** 结构化 Cookie（优先于 `cookie` 文本），用于浏览器会话导入等场景 */
  cookies?: AccountCookie[];
  /** 保存时同时设为该站点的默认账号；`false` 表示取消默认 */
  isDefault?: boolean;
  /** 备注名；留空时取登录昵称或站点名 */
  label?: string;
}

/** B 站扫码登录二维码 */
export interface AccountQrCode {
  /** 扫码地址，前端据此渲染二维码 */
  url: string;
  /** 轮询用的二维码 key */
  key: string;
}

/** 扫码轮询状态 */
export type AccountQrStatus = 'pending' | 'scanned' | 'success' | 'expired' | 'error';

/** 扫码轮询结果；登录成功后由服务端直接写入账号库，前端只拿到账号信息 */
export interface AccountQrPollResult {
  status: AccountQrStatus;
  message?: string;
  profile?: AccountProfile;
}

/**
 * 一键诊断包。`GET /api/diagnostics`
 *
 * 供排障反馈使用：环境信息 + 脱敏配置 + 工具状态 + 任务快照 + 账号概要 + 最近日志。
 * 任何字段都不包含 Cookie / Token 明文。
 */
export interface DiagnosticBundle {
  generatedAt: string;
  app: {
    version: string;
    node: string;
    platform: string;
    arch: string;
    release: string;
  };
  env: {
    host: string;
    port: number;
    tokenConfigured: boolean;
    dirs: {
      baseDir: string;
      cacheDir: string;
      binDir: string;
      logDir: string;
      configPath: string;
    };
  };
  tools: {
    ffmpeg: FfmpegStatus;
    ytDlp: YtDlpStatus;
  };
  config: Record<string, unknown> & { sensitiveHasValue?: Record<string, boolean> };
  tasks: Record<string, unknown>[];
  accounts: AccountProfile[];
  logs: {
    dir: string;
    file: string;
    lines: string[];
  };
}

/** `GET /api/site-rules` 响应 */
export interface SiteRulesResponse {
  ruleset: SiteRuleset;
  /** 规则来源：内置 / 远程 / 缓存 */
  source: 'builtin' | 'remote' | 'cache';
  fetchedAt?: number;
  error?: string;
}
