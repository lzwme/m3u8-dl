/** 配置存储键名 */
export const STORAGE_KEY_WEBUI_URL = 'm3u8_capture_webui_url';
/** WebUI 访问密码（token）。保存在脚本自身 GM 存储中，不写入页面存储 */
export const STORAGE_KEY_WEBUI_TOKEN = 'm3u8_capture_webui_token';
export const STORAGE_KEY_EXCLUDE_URLS = 'm3u8_capture_exclude_urls';
export const STORAGE_KEY_PANEL_POS = 'm3u8_capture_panel_pos';
export const STORAGE_KEY_PANEL_VISIBLE = 'm3u8_capture_panel_visible';
export const STORAGE_KEY_MEDIA_EXT_LIST = 'm3u8_capture_media_ext_list';
export const STORAGE_KEY_AUTO_START = 'm3u8_capture_auto_start';
export const STORAGE_KEY_TITLE_REPLACE_RULES = 'm3u8_capture_title_replace_rules';
export const STORAGE_KEY_AUTO_CLOSE_WEBUI = 'm3u8_capture_auto_close_webui';
export const STORAGE_KEY_CAPTURE_HEADERS = 'm3u8_capture_capture_headers';
/** 下载方式：false = 跳转 WebUI（默认），true = POST 直传静默入队 */
export const STORAGE_KEY_POST_DOWNLOAD = 'm3u8_capture_post_download';
/** 站点规则包缓存（远程拉取后落本地） */
export const STORAGE_KEY_SITE_RULES = 'm3u8_capture_site_rules';

/** 默认媒体扩展名列表 */
export const DEFAULT_MEDIA_EXT_LIST = [
  'm3u8',
  'mp4',
  'mkv',
  'avi',
  'mov',
  'wmv',
  'flv',
  'webm',
  'm4v',
  'm3u',
  'm4a',
  'aac',
  'flac',
  'ape',
  'mp3',
  'wav',
  'ogg',
  'wma',
] as const;

/** 默认排除网址规则列表 */
export const DEFAULT_EXCLUDE_URLS = ['localhost:6600', '/example.com/', 'lzw.me', 'doubleclick.net'] as const;
