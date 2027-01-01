import { addMediaLink, isMediaUrl, updateMediaLinkSize } from './media';
import { filterSafeCaptureHeaders } from './safe-headers';
import { getMediaExtList } from './storage';
import { normalizeUrl, toAbsoluteUrl } from './utils';

/** 过滤不必要的 headers */
export function filterHeaders(headers: Record<string, string> | Headers): Record<string, string> {
  const headerObj: Record<string, string> = {};

  // 将 Headers 对象转换为普通对象
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      headerObj[key.toLowerCase()] = value;
    });
  } else {
    Object.keys(headers).forEach(key => {
      headerObj[key.toLowerCase()] = headers[key];
    });
  }

  // 需要排除的 header key（小写）
  const excludeKeys = [
    'accept',
    'accept-encoding',
    'accept-language',
    'connection',
    'content-length',
    'upgrade-insecure-requests',
    // 'user-agent',
  ];

  // 过滤掉不需要的 headers
  Object.keys(headerObj).forEach(key => {
    // 排除 sec-* 开头的所有 headers
    if (excludeKeys.includes(key) || key.startsWith('sec-') || headerObj[key] == null) {
      delete headerObj[key];
    }
  });

  return filterSafeCaptureHeaders(headerObj);
}

/** 初始化拦截器 */
export function initHooks(): void {
  // 拦截 XMLHttpRequest
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const xhrHeadersMap = new WeakMap<XMLHttpRequest, Record<string, string>>();
  const xhrLoadHandlers = new WeakMap<XMLHttpRequest, () => void>();

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ) {
    const previousHandler = xhrLoadHandlers.get(this);
    if (previousHandler) {
      this.removeEventListener('load', previousHandler);
      xhrLoadHandlers.delete(this);
    }

    const absoluteUrl = toAbsoluteUrl(typeof url === 'string' ? url : url.toString());
    if (absoluteUrl && isMediaUrl(absoluteUrl)) {
      // 重置 headers 存储
      xhrHeadersMap.set(this, {});

      const handler = () => {
        if (this.status >= 200 && this.status < 300) {
          const headers = xhrHeadersMap.get(this) || {};
          const filteredHeaders = filterHeaders(headers);
          addMediaLink(absoluteUrl, '', filteredHeaders);
        }
        xhrLoadHandlers.delete(this);
      };
      xhrLoadHandlers.set(this, handler);
      this.addEventListener('load', handler, { once: true });
    }
    return originalOpen.call(this, method, url, async ?? true, username, password);
  };

  // 拦截 setRequestHeader 以捕获 headers
  XMLHttpRequest.prototype.setRequestHeader = function (name: string, value: string) {
    const headers = xhrHeadersMap.get(this) || {};
    headers[name] = value;
    xhrHeadersMap.set(this, headers);
    return originalSetRequestHeader.call(this, name, value);
  };

  // 拦截 fetch
  const originalFetch = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input && typeof input === 'object' && 'url' in input
            ? input.url
            : '';
    const url = toAbsoluteUrl(rawUrl);
    if (url && isMediaUrl(url)) {
      // 获取 headers
      let headers: Record<string, string> = {};
      if (init?.headers) {
        if (init.headers instanceof Headers) {
          init.headers.forEach((value, key) => {
            headers[key] = value;
          });
        } else if (Array.isArray(init.headers)) {
          init.headers.forEach(([key, value]) => {
            headers[key] = value;
          });
        } else {
          headers = init.headers as Record<string, string>;
        }
      }
      // 如果是 Request 对象，也尝试获取 headers
      if (input instanceof Request) {
        input.headers.forEach((value, key) => {
          headers[key] = value;
        });
      }

      return originalFetch.call(this, input, init).then((response: Response) => {
        if (response.ok) {
          addMediaLink(url, '', filterHeaders(headers));
        }
        return response;
      });
    }
    return originalFetch.call(this, input, init);
  };
}

/** 监听网络请求（通过 Performance API） */
export function observeNetworkRequests(): void {
  if (typeof PerformanceObserver === 'undefined') return;

  // Performance API 无法获取请求 headers，但可补充资源大小
  const handleResource = (entry: PerformanceResourceTiming) => {
    const url = toAbsoluteUrl(entry.name);
    if (!url || !isMediaUrl(url)) return;
    addMediaLink(url);
    const size = entry.encodedBodySize || entry.transferSize;
    if (size > 0) updateMediaLinkSize(normalizeUrl(url), size);
  };

  // 先补扫脚本注入前已加载完成的资源（document-start 下通常为空，作为兜底）
  try {
    performance.getEntriesByType('resource').forEach(entry => handleResource(entry as PerformanceResourceTiming));
  } catch (_e) {
    // ignore
  }

  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      handleResource(entry as PerformanceResourceTiming);
    }
  });

  try {
    observer.observe({ entryTypes: ['resource'] });
  } catch (_e) {
    console.warn('[M3U8 Capture] PerformanceObserver not supported');
  }
}

/** 扫描页面中的媒体元素和链接 */
export function scanPageForMedias(): void {
  // 扫描 video 标签的 src
  document.querySelectorAll('video').forEach(video => {
    const title = video.getAttribute('title') || '';
    for (const candidate of [video.currentSrc, video.src]) {
      const url = toAbsoluteUrl(candidate);
      if (url && isMediaUrl(url)) addMediaLink(url, title);
    }
    // 扫描 source 标签
    video.querySelectorAll('source').forEach(source => {
      const url = toAbsoluteUrl(source.src || source.getAttribute('src'));
      if (url && isMediaUrl(url)) addMediaLink(url, title);
    });
  });

  // 扫描所有链接（相对链接按当前页面地址解析）
  document.querySelectorAll('a[href]').forEach(link => {
    const href = link.getAttribute('href');
    const absoluteUrl = toAbsoluteUrl(href);
    if (absoluteUrl && isMediaUrl(absoluteUrl)) {
      addMediaLink(absoluteUrl, link.textContent || '');
    }
  });

  // 扫描所有可能的媒体 URL（通过正则）
  // 优化：只扫描包含 http 的文本节点，避免处理整个 document.body.innerText
  if (document.body) {
    const extList = getMediaExtList();
    const extPattern = extList.join('|');
    const urlRegex = new RegExp(`https?:\\/\\/[^\\s"'<>]+\\.(${extPattern})(\\?[^\\s"'<>]*)?`, 'gi');

    // 使用 TreeWalker 高效遍历文本节点
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: node => {
        // 只处理包含 http 的文本节点
        const text = node.textContent || '';
        return text.includes('http') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });

    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent || '';
      // 跨节点复用 /g 正则时必须重置，否则 lastIndex 可能导致短文本节点漏扫
      urlRegex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = urlRegex.exec(text)) !== null) {
        addMediaLink(match[0]);
      }
    }
  }
}
