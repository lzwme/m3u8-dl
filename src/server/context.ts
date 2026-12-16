import type { ServerConfig } from '../types/contract.js';
import type { M3u8DLOptions } from '../types/m3u8.js';

/** 服务端 webOptions 的运行时结构（config.json 中可由 WebUI 修改的部分） */
export type ServerWebOptions = Pick<
  ServerConfig,
  | 'maxDownloads'
  | 'cacheRetentionDays'
  | 'showPreview'
  | 'showLocalPlay'
  | 'ffmpegMirrorPrefix'
  | 'notifyType'
  | 'notifyEvents'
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
