import { composeMediaTitle, resolveMediaTitle } from './title';
import type { LinkData, MediaLink } from './types';
import { updateUI } from './ui';
import { applyTitleReplaceRules, getMediaExtReg, isInIframeMode, normalizeUrl, shouldExcludePageUrl, toAbsoluteUrl } from './utils';

/** 存储抓取的媒体链接 Map */
export const mediaLinks = new Map<string, MediaLink>();

/** 添加媒体链接 */
export function addMediaLink(url: string, title = '', headers: Record<string, string> = {}): void {
  const absoluteUrl = toAbsoluteUrl(url);
  if (!absoluteUrl) return;
  url = extractMediaUrlFromParams(absoluteUrl) || absoluteUrl;
  if (shouldExcludePageUrl(url)) return;

  const normalizedUrl = normalizeUrl(url);
  const item = mediaLinks.get(normalizedUrl) || ({} as MediaLink);
  // 显式标题 > 页面标题 > 历史标题；替换规则只在此处统一应用一次
  const finalTitle = composeMediaTitle(title, resolveMediaTitle(), item.title);
  const linkData: LinkData = {
    timestamp: Date.now(),
    url: url,
    pageUrl: window.location.href,
    title: applyTitleReplaceRules(finalTitle).trim(),
    type: getFileType(url) || item.type || '',
    headers: { ...(item.headers || {}), ...headers },
  };

  // 如果在 iframe 模式，发送给 top 窗口
  if (isInIframeMode) {
    try {
      if (import.meta.env.DEV) console.log('send link to top window', linkData);
      window.top!.postMessage(
        {
          type: 'm3u8-capture-link',
          data: linkData,
        },
        '*'
      );
    } catch (e) {
      console.warn('[M3U8 Capture] Failed to send link to top window:', e);
    }
    return;
  }

  mediaLinks.set(normalizedUrl, linkData);
  updateUI();
}

/** 判断是否为媒体链接 */
export function isMediaUrl(url: string | null | undefined): boolean {
  const absoluteUrl = toAbsoluteUrl(url);
  if (!absoluteUrl) return false;
  const lowerUrl = absoluteUrl.toLowerCase();

  // 使用配置的扩展名列表进行匹配
  const mediaReg = getMediaExtReg();
  if (mediaReg.test(lowerUrl)) return true;

  // 特殊处理：m3u8 可能在 URL 路径中（不一定是文件扩展名）
  if (lowerUrl.includes('.m3u8')) return true;

  return false;
}

/** 获取文件类型 */
export function getFileType(url: string): string {
  if (!url || typeof url !== 'string') return 'media';

  const lowerUrl = url.toLowerCase();
  const matched = lowerUrl.match(getMediaExtReg());
  if (matched?.[1]) return matched[1].toLowerCase();

  // 特殊处理 m3u8（可能在路径中）
  if (/m3u8/i.test(lowerUrl)) return 'm3u8';

  return 'media';
}

/** 获取媒体标题（页面标题解析结果，不含用户配置的替换规则） */
export function getMediaTitle(doc: Document = document): string {
  return resolveMediaTitle(doc);
}

/** 从 URL 参数中提取媒体链接（每个 URL 至多包含一个媒体链接） */
export function extractMediaUrlFromParams(url: string): string | null {
  if (!url || typeof url !== 'string') return null;

  try {
    const urlObj = new URL(url, window.location.href);

    // 遍历所有查询参数，找到第一个媒体链接即返回
    for (const [_key, value] of urlObj.searchParams.entries()) {
      if (!value) continue;
      if (isMediaUrl(value)) {
        const absoluteUrl = toAbsoluteUrl(value);
        if (absoluteUrl) return absoluteUrl;
      }
    }
  } catch (error) {
    // 记录警告日志，便于调试
    if (import.meta.env.DEV) {
      console.warn('[M3U8 Capture] Failed to parse URL params:', url, error);
    }
  }

  return null;
}
