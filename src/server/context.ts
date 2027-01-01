import type { ServerConfig } from '../types/contract.js';
import type { M3u8DLOptions } from '../types/m3u8.js';

/** 服务端 webOptions 的运行时结构（config.json 中可由 WebUI 修改的部分） */
export type ServerWebOptions = Pick<
  ServerConfig,
  | 'maxDownloads'
  | 'cacheRetentionDays'
  | 'showPreview'
  | 'showLocalPlay'
  | 'githubMirrorPrefix'
  | 'ffmpegMirrorPrefix'
  | 'notifyType'
  | 'notifyEvents'
  | 'notifyDigest'
  | 'notifyWebhookUrl'
  | 'notifyBarkUrl'
  | 'notifyTelegramToken'
  | 'notifyTelegramChatId'
  | 'notifyFeishuUrl'
  | 'notifyWecomUrl'
  | 'sidebarHiddenItems'
>;

/** 服务端运行期配置：config.json 的结构 */
export interface ServerRuntimeConfig {
  webOptions: ServerWebOptions;
  dlOptions: M3u8DLOptions;
}

/** 允许通过 /api/config 修改的 webOptions 键（不依赖运行时对象是否恰好已有该属性） */
export const SERVER_WEB_OPTION_KEYS = [
  'maxDownloads',
  'cacheRetentionDays',
  'showPreview',
  'showLocalPlay',
  'githubMirrorPrefix',
  'ffmpegMirrorPrefix',
  'notifyType',
  'notifyEvents',
  'notifyDigest',
  'notifyWebhookUrl',
  'notifyBarkUrl',
  'notifyTelegramToken',
  'notifyTelegramChatId',
  'notifyFeishuUrl',
  'notifyWecomUrl',
  'sidebarHiddenItems',
] as const satisfies readonly (keyof ServerWebOptions)[];

/**
 * 允许通过 /api/config 修改的 dlOptions 键。
 *
 * 不含 filename/type/library/cacheDir 等按任务决定或服务端接管的参数，也不含回调函数。
 */
export const SERVER_DL_OPTION_KEYS = [
  'debug',
  'threadNum',
  'maxSpeed',
  'quality',
  'audioTrack',
  'subtitle',
  'embedSubtitle',
  'priority',
  'saveDir',
  'ignoreSegments',
  'filterAds',
  'delCache',
  'maxFailedRatio',
  'force',
  'headers',
  'play',
  'live',
  'liveDuration',
  'convert',
  'ffmpegPath',
  'ytDlpPath',
  'bilibiliPages',
  'parserPlugin',
  'downloadBackend',
  'aria2RpcUrl',
  'aria2Secret',
  'lang',
  'proxyMode',
  'proxyUrl',
  'noProxy',
] as const satisfies readonly (keyof M3u8DLOptions)[];

/** GET /api/config 回显给前端、但不应写回 config.json 的派生字段 */
export const SERVER_DERIVED_CONFIG_KEYS = new Set(['host', 'sensitiveHasValue', 'tokenConfigured']);
