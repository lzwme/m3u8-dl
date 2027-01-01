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

/** 把 headers 对象转为 `Key: Value` 换行文本 */
function headersToText(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
}

/**
 * 构造提交项：Cookie 不随任务传递，由 WebUI 账号库按站点域自动注入。
 * 其余捕获头（Referer / UA / Authorization 等）仅在 captureHeaders 开启时传递。
 */
export function buildSubmitItems(
  items: SubmitItemSource[],
  { captureHeaders, referer }: { captureHeaders: boolean; referer: string }
): SubmitItem[] {
  return items.map(item => {
    const entry: SubmitItem = { url: item.url };
    if (item.title) entry.filename = item.title;
    if (captureHeaders) {
      const safe = Object.fromEntries(Object.entries(item.headers || {}).filter(([key]) => key.toLowerCase() !== 'cookie'));
      const headers = headersToText(safe) || headersToText({ referer: item.pageUrl || referer });
      if (headers) entry.headers = headers;
    }
    return entry;
  });
}
