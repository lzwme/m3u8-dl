import { DEFAULT_EXCLUDE_URLS } from './config';
import { getSiteRuleForUrl } from './site-rules';
import { getExcludeUrls, getMediaExtList, getTitleReplaceRules, getWebuiUrl } from './storage';
import type { EventCoordinates } from './types';

export const IS_DEV = import.meta.env.DEV;

// 缓存媒体扩展名正则表达式，避免频繁读取存储
let cachedMediaReg: RegExp | null = null;
let lastExtListHash = '';

/** 检查是否在 iframe 中且可以访问 window.top */
export const isInIframeMode = window.top && window.top !== window.self;

/** 使用 GM_addElement 创建 style 或 script 元素，避免 CSP 拦截 */
export function addCssOrScript(key: string, parentEl: HTMLElement = document.head, type: 'css' | 'script' = 'css'): Promise<HTMLElement> {
  // 如果 key 长度小于 50，则认为是资源文本，否则认为是字符串
  const textContent = key.length < 50 ? GM_getResourceText(key) : key;
  return Promise.resolve(
    GM_addElement(parentEl, type === 'css' ? 'style' : 'script', {
      type: type === 'css' ? 'text/css' : 'text/javascript',
      textContent: textContent,
    }) as HTMLElement
  );
}

/** 获取媒体扩展名正则表达式 */
export function getMediaExtReg(): RegExp {
  const extList = getMediaExtList();
  const currentHash = extList.join(',');

  // 如果配置未变化，使用缓存的正则表达式
  if (lastExtListHash === currentHash && cachedMediaReg) {
    return cachedMediaReg;
  }

  // 配置变化或首次加载，重新生成正则表达式
  cachedMediaReg = new RegExp(`\\.(${extList.join('|')})(\\?|$|#)`, 'i');
  lastExtListHash = currentHash;

  return cachedMediaReg;
}

/** 检查当前 URL 是否应该被排除 */
export function shouldExcludePageUrl(url?: string): boolean {
  const currentUrl = url || window.location.href;

  // 检查是否是 WEBUI_URL
  if (currentUrl.startsWith(getWebuiUrl())) return true;

  // 站点规则：站点自定义的排除页面
  const siteRule = getSiteRuleForUrl(currentUrl);
  for (const pattern of siteRule?.excludeUrlPatterns || []) {
    try {
      if (new RegExp(pattern, 'i').test(currentUrl)) return true;
    } catch (_e) {
      // 忽略无效正则
    }
  }

  const excludeRules: string[] = [...DEFAULT_EXCLUDE_URLS];
  // 检查是否匹配排除规则列表
  const excludeUrls = getExcludeUrls();
  if (excludeUrls.trim()) {
    excludeRules.push(
      ...excludeUrls
        .split('\n')
        .map(rule => rule.trim())
        .filter(rule => rule)
    );
  }

  for (const rule of excludeRules) {
    try {
      if (currentUrl.includes(rule)) return true;

      // 支持正则表达式（以 / 开头和结尾）
      if (rule.startsWith('/') && rule.endsWith('/')) {
        const regex = new RegExp(rule.slice(1, -1));
        if (regex.test(currentUrl)) return true;
      }
    } catch (e) {
      // 正则表达式错误，记录警告日志
      console.warn('[M3U8 Capture] 排除规则格式错误:', rule, e);
    }
  }

  return false;
}

/** 复制到剪贴板 */
export function copyToClipboard(text: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => resolve(true))
        .catch(() => {
          fallbackCopy(text) ? resolve(true) : reject(new Error('复制失败'));
        });
    } else {
      fallbackCopy(text) ? resolve(true) : reject(new Error('复制失败'));
    }
  });
}

/** 降级复制方案（使用 document.execCommand） */
function fallbackCopy(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length); // 兼容移动端
    const success = document.execCommand('copy');
    document.body.removeChild(textarea);
    return success;
  } catch (e) {
    console.error('[M3U8 Capture] fallbackCopy failed:', e);
    return false;
  }
}

/** 将可能为相对路径的 URL 解析为绝对 http(s) 地址；无效或非 http(s) 时返回空字符串 */
export function toAbsoluteUrl(url: string | null | undefined, base: string = window.location.href): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, base);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

/** 用于去重的 URL 规范化函数 */
export function normalizeUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    // 保留基础路径，去除查询参数中的时间戳等动态参数
    return `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`;
  } catch {
    return url;
  }
}

/** 获取事件坐标（支持鼠标和触摸事件） */
export function getEventCoordinates(e: MouseEvent | TouchEvent): EventCoordinates {
  if ('touches' in e && e.touches.length > 0) {
    return { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  if ('changedTouches' in e && e.changedTouches.length > 0) {
    return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
  }
  return { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
}

/** 应用标题替换规则 */
export function applyTitleReplaceRules(title: string): string {
  if (!title || typeof title !== 'string' || title === 'NaN' || title === 'undefined') return '';

  const rules = getTitleReplaceRules();
  if (!rules.trim()) return title;

  try {
    // 分割规则，支持逗号分割
    const ruleList = rules
      .split(/,|\n/)
      .map(rule => rule.trim())
      .filter(rule => rule);

    let result = title;
    for (const rule of ruleList) {
      if (!rule) continue;

      try {
        // 检查是否是正则表达式（以 / 开头和结尾）
        if (rule.startsWith('/') && rule.endsWith('/') && rule.length > 2) {
          const lastSlashIndex = rule.lastIndexOf('/');
          const pattern = rule.slice(1, lastSlashIndex);
          const flags = rule.slice(lastSlashIndex + 1);
          const regex = new RegExp(pattern, flags);
          result = result.replace(regex, '');
        } else {
          // 普通文本替换
          result = result.replaceAll(rule, '');
        }
      } catch (e) {
        // 记录警告日志
        console.warn('[M3U8 Capture] 标题替换规则格式错误:', rule, e);
      }
    }

    // 清理多余空格
    result = result.replace(/\s+/g, ' ').trim();
    return result;
  } catch (e) {
    // 记录警告日志
    console.warn('[M3U8 Capture] 应用标题替换规则失败:', e);
    return title;
  }
}

/** 清理文本：压缩连续空白并去除首尾空格 */
export function cleanText(text: string | null | undefined): string {
  if (!text) return '';
  return String(text).replace(/\s+/g, ' ').trim();
}

/** HTML 转义，防止标题/URL 中的引号破坏 DOM 结构 */
export function escapeHtml(str: string | null | undefined): string {
  if (str == null) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function isEmptyObject(obj: Record<string, unknown> | unknown[] | null | undefined): boolean {
  if (obj == null) return true;
  if (Array.isArray(obj)) return obj.length === 0;
  return Object.keys(obj).length === 0;
}

export function headersToString(headers: Record<string, string> | undefined, urlEncode = false): string {
  if (!headers || isEmptyObject(headers)) return '';

  const result = Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');

  return urlEncode ? encodeURIComponent(result) : result;
}
