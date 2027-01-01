import { hasMediaLinkChanged } from './link-diff';
import { getActiveSiteRule } from './site-rules';
import { composeMediaTitle, resolveMediaTitle } from './title';
import type { LinkData, MediaLink } from './types';
import { upsertMediaLink } from './ui';
import { applyTitleReplaceRules, getMediaExtReg, isInIframeMode, normalizeUrl, shouldExcludePageUrl, toAbsoluteUrl } from './utils';

/** 存储抓取的媒体链接 Map，键为归一化 URL */
export const mediaLinks = new Map<string, MediaLink>();

/** 添加媒体链接；重复抓取且内容未变时不更新时间戳、不触发重渲染 */
export function addMediaLink(url: string, title = '', headers: Record<string, string> = {}): void {
  const absoluteUrl = toAbsoluteUrl(url);
  if (!absoluteUrl) return;
  url = extractMediaUrlFromParams(absoluteUrl) || absoluteUrl;
  if (shouldExcludePageUrl(url)) return;

  const normalizedUrl = normalizeUrl(url);
  const item = mediaLinks.get(normalizedUrl) || ({} as MediaLink);
  // 显式标题 > 页面标题 > 历史标题；替换规则只在此处统一应用一次
  const finalTitle = composeMediaTitle(title, resolveMediaTitle(), item.title);
  const mergedHeaders = { ...(item.headers || {}), ...headers };
  const nextTitle = applyTitleReplaceRules(finalTitle).trim();
  const nextType = getFileType(url) || item.type || '';

  if (!hasMediaLinkChanged(item, { url, title: nextTitle, type: nextType, headers: mergedHeaders })) {
    return;
  }

  const linkData: LinkData = {
    // 仅首次发现时设置时间戳，避免定时重复扫描打乱列表顺序
    timestamp: item.timestamp || Date.now(),
    url: url,
    pageUrl: window.location.href,
    title: nextTitle,
    type: nextType,
    headers: mergedHeaders,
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
  upsertMediaLink(normalizedUrl, linkData);
}

/** 由 PerformanceResourceTiming 补充资源大小；仅在变化时触发局部更新 */
export function updateMediaLinkSize(normalizedUrl: string, size: number): void {
  const item = mediaLinks.get(normalizedUrl);
  if (!item || !size || item.size === size) return;
  item.size = size;
  upsertMediaLink(normalizedUrl, item);
}

/** 删除单条媒体链接 */
export function removeMediaLink(normalizedUrl: string): boolean {
  if (!mediaLinks.delete(normalizedUrl)) return false;
  upsertMediaLink(normalizedUrl, undefined);
  return true;
}

/** 获取单条媒体链接的归一化键 */
export function getMediaLinkKey(url: string): string {
  return normalizeUrl(url);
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

  // 站点规则：站点自定义的媒体 URL 模式与扩展名
  const rule = getActiveSiteRule();
  if (rule) {
    for (const pattern of rule.mediaUrlPatterns || []) {
      try {
        if (new RegExp(pattern, 'i').test(absoluteUrl)) return true;
      } catch (_e) {
        // 忽略无效正则
      }
    }
    if (rule.mediaExts?.length && new RegExp(`\\.(${rule.mediaExts.join('|')})(\\?|$|#)`, 'i').test(lowerUrl)) return true;
  }

  return false;
}

/** 获取文件类型 */
export function getFileType(url: string): string {
  if (!url || typeof url !== 'string') return 'media';

  const lowerUrl = url.toLowerCase();
  const matched = lowerUrl.match(getMediaExtReg());
  if (matched?.[1]) return matched[1].toLowerCase();

  const rule = getActiveSiteRule();
  if (rule?.mediaExts?.length) {
    const ruleMatch = lowerUrl.match(new RegExp(`\\.(${rule.mediaExts.join('|')})(\\?|$|#)`, 'i'));
    if (ruleMatch?.[1]) return ruleMatch[1].toLowerCase();
  }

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
