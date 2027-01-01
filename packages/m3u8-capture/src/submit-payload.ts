/** 浏览器自动附带、下载时无意义的传输噪音头（小写） */
const NOISE_HEADER_KEYS = new Set([
  'accept',
  'accept-encoding',
  'accept-language',
  'connection',
  'content-length',
  'upgrade-insecure-requests',
]);

/**
 * 过滤捕获到的请求头：只剔除传输噪音头与 `sec-*` 安全上下文头，
 * Cookie / Authorization / 自定义认证头等一律保留，兼容未知站点的鉴权场景。
 */
export function filterHeaders(headers: Record<string, string> | Headers): Record<string, string> {
  const headerObj: Record<string, string> = {};

  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    headers.forEach((value, key) => {
      headerObj[key.toLowerCase()] = value;
    });
  } else {
    const source = headers as Record<string, string>;
    Object.keys(source).forEach(key => {
      headerObj[key.toLowerCase()] = source[key];
    });
  }

  Object.keys(headerObj).forEach(key => {
    if (NOISE_HEADER_KEYS.has(key) || key.startsWith('sec-') || headerObj[key] == null) {
      delete headerObj[key];
    }
  });

  return headerObj;
}

/** 将请求头对象拼接为 `Key: Value` 换行文本；可按需做 URL 编码 */
export function headersToString(headers: Record<string, string> | undefined, urlEncode = false): string {
  if (!headers) return '';
  const text = Object.entries(headers)
    .filter(([, value]) => value != null)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
  if (!text) return '';

  return urlEncode ? encodeURIComponent(text) : text;
}

/** 提交到 /api/download 的单项数据 */
export interface SubmitItem {
  url: string;
  filename?: string;
  headers?: string;
}

/** 构造提交项所需的输入 */
export interface SubmitItemSource {
  url: string;
  title?: string;
  pageUrl?: string;
  headers?: Record<string, string>;
}

/**
 * 构造提交项：仅在 captureHeaders 开启时传递捕获到的请求头。
 * 只剔除传输噪音头，Cookie / Authorization 等认证头原样保留，
 * 账号库没有对应登录态时也能用抓取到的请求头正常下载；
 * 未捕获到请求头时回退为站点 Referer。
 */
export function buildSubmitItems(
  items: SubmitItemSource[],
  { captureHeaders, referer }: { captureHeaders: boolean; referer: string }
): SubmitItem[] {
  return items.map(item => {
    const entry: SubmitItem = { url: item.url };
    if (item.title) entry.filename = item.title;
    if (captureHeaders) {
      const headers = headersToString(filterHeaders(item.headers || {})) || headersToString({ referer: item.pageUrl || referer });
      if (headers) entry.headers = headers;
    }
    return entry;
  });
}

/**
 * 构造跳转模式 URL hash 中的请求头文本（已 URL 编码）。
 * 同样只剔除噪音头、保留 Cookie 等认证头；未捕获到请求头时回退为当前页面 Referer。
 */
export function buildJumpHeadersText(headers: Record<string, string> | undefined, fallbackReferer: string): string {
  const source = headers && Object.keys(headers).length ? headers : { referer: fallbackReferer };
  return headersToString(filterHeaders(source), true);
}
