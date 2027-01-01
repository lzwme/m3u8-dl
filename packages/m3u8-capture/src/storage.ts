import {
  DEFAULT_MEDIA_EXT_LIST,
  STORAGE_KEY_AUTO_CLOSE_WEBUI,
  STORAGE_KEY_AUTO_START,
  STORAGE_KEY_CAPTURE_HEADERS,
  STORAGE_KEY_EXCLUDE_URLS,
  STORAGE_KEY_MEDIA_EXT_LIST,
  STORAGE_KEY_PANEL_POS,
  STORAGE_KEY_PANEL_VISIBLE,
  STORAGE_KEY_POST_DOWNLOAD,
  STORAGE_KEY_TITLE_REPLACE_RULES,
  STORAGE_KEY_WEBUI_TOKEN,
  STORAGE_KEY_WEBUI_URL,
} from './config';
import type { PanelPosition } from './types';

/** 获取 webui 地址 */
export function getWebuiUrl(): string {
  return GM_getValue(STORAGE_KEY_WEBUI_URL, 'http://localhost:6600').replace(/\/$/, '');
}

/** 设置 webui 地址 */
export function setWebuiUrl(url: string): void {
  GM_setValue(STORAGE_KEY_WEBUI_URL, url.trim().replace(/\/$/, ''));
}

/** 获取 WebUI 访问密码（token）。仅在脚本自身存储中保存，不写入页面 localStorage */
export function getWebuiToken(): string {
  return GM_getValue(STORAGE_KEY_WEBUI_TOKEN, '').trim();
}

/** 设置 WebUI 访问密码（token） */
export function setWebuiToken(token: string): void {
  GM_setValue(STORAGE_KEY_WEBUI_TOKEN, token.trim());
}

/** 获取排除网址规则列表 */
export function getExcludeUrls(): string {
  return GM_getValue(STORAGE_KEY_EXCLUDE_URLS, '');
}

/** 设置排除网址规则列表 */
export function setExcludeUrls(urls: string): void {
  GM_setValue(STORAGE_KEY_EXCLUDE_URLS, urls);
}

/** 获取媒体扩展名列表 */
export function getMediaExtList(): string[] {
  const saved = GM_getValue(STORAGE_KEY_MEDIA_EXT_LIST, [] as string[]);

  // 严格验证返回值类型
  if (Array.isArray(saved) && saved.length > 0) {
    // 验证每个元素都是有效的扩展名
    const isValid = saved.every(item => typeof item === 'string' && /^[a-z0-9]+$/i.test(item));
    if (isValid) {
      return saved;
    }
    // 如果验证失败，记录警告并返回默认值
    console.warn('[M3U8 Capture] Invalid media extension list in storage, using defaults');
  }

  return [...DEFAULT_MEDIA_EXT_LIST];
}

/** 设置媒体扩展名列表 */
export function setMediaExtList(extList: string[]): string[] | null {
  if (Array.isArray(extList) && extList.length > 0) {
    // 清理和验证扩展名
    const cleaned = extList.map(ext => ext.trim().toLowerCase()).filter(ext => ext && /^[a-z0-9]+$/i.test(ext));
    GM_setValue(STORAGE_KEY_MEDIA_EXT_LIST, cleaned);
    return cleaned;
  }
  return null;
}

/** 获取面板位置 */
export function getPanelPosition(): PanelPosition | null {
  const saved = GM_getValue(STORAGE_KEY_PANEL_POS, null);

  // 验证类型
  if (saved && typeof saved === 'object' && 'x' in saved && 'y' in saved) {
    const pos = saved as PanelPosition;
    if (typeof pos.x === 'number' && typeof pos.y === 'number') {
      return pos;
    }
  }

  return null;
}

/** 设置面板位置 */
export function setPanelPosition(pos: PanelPosition): void {
  GM_setValue(STORAGE_KEY_PANEL_POS, pos);
}

/** 获取面板可见性 */
export function getPanelVisible(): boolean {
  return GM_getValue(STORAGE_KEY_PANEL_VISIBLE, false);
}

/** 设置面板可见性 */
export function setPanelVisible(visible: boolean): void {
  GM_setValue(STORAGE_KEY_PANEL_VISIBLE, visible);
}

/** 获取是否自动下载 */
export function getAutoStart(): boolean {
  return GM_getValue(STORAGE_KEY_AUTO_START, false);
}

/** 设置是否自动下载 */
export function setAutoStart(autoStart: boolean): void {
  GM_setValue(STORAGE_KEY_AUTO_START, autoStart);
}

/** 获取标题替换规则 */
export function getTitleReplaceRules(): string {
  return GM_getValue(STORAGE_KEY_TITLE_REPLACE_RULES, '');
}

/** 设置标题替换规则 */
export function setTitleReplaceRules(rules: string): void {
  GM_setValue(STORAGE_KEY_TITLE_REPLACE_RULES, rules);
}

/** 获取是否自动关闭WebUI */
export function getAutoCloseWebui(): boolean {
  return GM_getValue(STORAGE_KEY_AUTO_CLOSE_WEBUI, false);
}

/** 设置是否自动关闭WebUI */
export function setAutoCloseWebui(autoClose: boolean): void {
  GM_setValue(STORAGE_KEY_AUTO_CLOSE_WEBUI, autoClose);
}

/** 获取是否抓取请求 header */
export function getCaptureHeaders(): boolean {
  return GM_getValue(STORAGE_KEY_CAPTURE_HEADERS, false);
}

/** 设置是否抓取请求 header */
export function setCaptureHeaders(capture: boolean): void {
  GM_setValue(STORAGE_KEY_CAPTURE_HEADERS, capture);
}

/** 是否使用 POST 直传下载（默认 false，保留跳转 WebUI 模式） */
export function getPostDownload(): boolean {
  return GM_getValue(STORAGE_KEY_POST_DOWNLOAD, false);
}

/** 设置下载方式 */
export function setPostDownload(enabled: boolean): void {
  GM_setValue(STORAGE_KEY_POST_DOWNLOAD, enabled);
}
