/** 抓取条目用于比较的最小结构（避免依赖浏览器侧完整类型） */
export interface MediaLinkLike {
  url: string;
  title: string;
  type: string;
  headers?: Record<string, string>;
}

/** 比较两个请求头对象是否一致 */
export function sameHeaders(a: Record<string, string> = {}, b: Record<string, string> = {}): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  return keysA.length === keysB.length && keysA.every(key => a[key] === b[key]);
}

/** 重复抓取时判断条目是否真的需要更新（决定是否刷新列表与时间戳） */
export function hasMediaLinkChanged(existing: MediaLinkLike | undefined, next: MediaLinkLike): boolean {
  if (!existing) return true;
  return (
    existing.url !== next.url ||
    existing.title !== next.title ||
    existing.type !== next.type ||
    !sameHeaders(existing.headers, next.headers)
  );
}
