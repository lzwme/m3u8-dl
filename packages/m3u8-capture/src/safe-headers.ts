const SAFE_CAPTURE_HEADERS = new Set(['user-agent', 'referer', 'origin', 'accept', 'accept-language', 'accept-encoding', 'range']);

/** 仅保留跨域下载所需的非敏感请求头，页面中的 Cookie/Authorization/API Key 一律丢弃 */
export function filterSafeCaptureHeaders(headers: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([key]) => SAFE_CAPTURE_HEADERS.has(key.toLowerCase())));
}
