import type { YtDlpSource } from '../types/contract.js';

/**
 * GitHub release 下载源与代理前缀的通用工具。
 *
 * ffmpeg 与 yt-dlp 的下载源结构完全一致（代理镜像 + 官方兜底 + 自定义前缀），
 * 此前两边各写了一份拼接逻辑，自定义前缀还只有 ffmpeg 支持。
 * 这里收敛为单一实现，两处共用。
 */

export interface GithubMirrorPrefix {
  id: string;
  label: string;
  /** 代理前缀，后接完整 GitHub 地址（下载）或 `api.github.com/...`（查询） */
  prefix: string;
}

/**
 * GitHub 代理镜像前缀（统一维护）。
 * 国内网络直连 GitHub 常不可用，下载与版本查询共用这一份列表。
 */
export const GH_PROXY_MIRRORS: GithubMirrorPrefix[] = [
  { id: 'gh-proxy', label: 'GH Proxy（国内加速，推荐）', prefix: 'https://gh-proxy.org/' },
  { id: 'gh-proxy-com', label: 'GH Proxy（备用域名）', prefix: 'https://gh-proxy.com/' },
  { id: 'ghfast', label: 'GhFast（备用加速）', prefix: 'https://ghfast.top/' },
];

/**
 * 归一化自定义加速前缀。
 *
 * 支持三种写法：
 * - `https://gh-proxy.org/`：作为代理前缀，后面拼完整 GitHub 地址
 * - `https://gh-proxy.org/https://github.com`：已含 GitHub 根，后面拼仓库路径
 * - 完整发布目录（含 `/releases/download`），后面只拼版本与文件名
 */
export function normalizeMirrorPrefix(input: string): string {
  let value = input.trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  value = value.replace(/\/+$/, '');
  try {
    new URL(value);
    return value;
  } catch {
    return '';
  }
}

export interface CustomMirrorOptions {
  /** 仓库路径，如 `yt-dlp/yt-dlp` */
  repoPath: string;
  /** 资产占位符，ffmpeg 用 `{filename}`，yt-dlp 用 `{asset}` */
  assetPlaceholder?: string;
  label?: string;
}

/**
 * 依据自定义前缀生成下载源模板。
 *
 * 与 ffmpeg 旧实现的关键差异：自定义前缀会在**首行**拼，
 * 因此镜像代理与官方源被排在后面时仍能命中前缀（见 resolveDownloadSources）。
 */
export function getCustomMirrorSource(input: string, options: CustomMirrorOptions): YtDlpSource | null {
  const prefix = normalizeMirrorPrefix(input);
  if (!prefix) return null;

  const { repoPath } = options;
  const filename = options.assetPlaceholder || '{asset}';
  const release = '{release}';
  const label = options.label || '自定义加速前缀';

  const parsed = new URL(prefix);
  const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
  const releaseSuffix = `/${repoPath}/releases/download`;

  // 已是完整发布目录：后面只拼版本与资产
  if (pathname.endsWith(releaseSuffix)) {
    return { id: 'custom-prefix', label, url: `${prefix}/${release}/${filename}` };
  }
  // 含 github.com 根：后面拼仓库路径
  if (pathname.endsWith('/github.com') || (parsed.hostname === 'github.com' && !pathname)) {
    return { id: 'custom-prefix', label, url: `${prefix}${releaseSuffix}/${release}/${filename}` };
  }
  // 纯代理前缀：拼完整 GitHub 地址（前缀已去掉尾部斜杠，这里补回分隔符）
  return { id: 'custom-prefix', label, url: `${prefix}/https://github.com${releaseSuffix}/${release}/${filename}` };
}

/**
 * 按固定顺序组装下载源：自定义前缀 → 内置镜像 → 官方源。
 *
 * `selectedId` 用于把用户在 UI 中选的源提到最前（选中的源优先尝试，失败后再回退）。
 * 若某个源不可用（resolveSources 抛错），顺序保持不变。
 */
export function resolveDownloadSources<T extends { id: string; label: string; url: string }>(sources: T[], selectedId?: string): T[] {
  if (!selectedId) return sources;
  const index = sources.findIndex(source => source.id === selectedId);
  if (index <= 0) return sources;
  // 返回新数组：调用方可能复用原始列表（如常量池），不能就地修改
  return [sources[index], ...sources.slice(0, index), ...sources.slice(index + 1)];
}

const GITHUB_HOSTS = new Set([
  'github.com',
  'raw.githubusercontent.com',
  'githubusercontent.com',
  'api.github.com',
  'objects.githubusercontent.com',
]);

/**
 * 判断给定 URL 是否为可由 GitHub 加速前缀代理的地址。
 * 仅包含 ghproxy 类镜像支持的 github.com / githubusercontent.com 域名；
 * `*.github.io` 等 Pages 域名不在代理范围，按普通地址直接请求。
 */
export function isGithubUrl(input: string): boolean {
  try {
    const url = new URL(input.trim());
    const host = url.hostname.toLowerCase();
    if (GITHUB_HOSTS.has(host) || host.endsWith('.githubusercontent.com')) return true;
    // 已被代理过的地址：https://gh-proxy.org/https://github.com/... 或 https://gh-proxy.org/https%3A%2F%2F...
    const decoded = decodeURIComponent(url.pathname);
    if (/\/https?:\/\/(raw\.)?github(com|usercontent\.com)/i.test(decoded) || /\/github\.com\//i.test(decoded)) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * 将 `github.com/owner/repo/blob/branch/path` 网页地址转换为可直接获取原始内容的地址（保留代理前缀）。
 * `raw` 链接、raw.githubusercontent.com 与代理后的 raw 链接保持不变。
 */
export function toGithubRawUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return input.trim();
  }

  // 已是 raw 地址：只需把协议整理为标准 http(s)
  if (url.hostname.toLowerCase() === 'github.com') {
    const m = /^\/([^/]+)\/([^/]+)\/(?:raw|blob)\/(.+)$/.exec(url.pathname);
    if (m) {
      const [, owner, repo, rest] = m;
      return `https://raw.githubusercontent.com/${owner}/${repo}/${rest}${url.search}`;
    }
  }

  // 带代理前缀的 github.com 链接：https://proxy/https://github.com/owner/repo/blob/ref/file.json
  const decodedPath = decodeURIComponent(url.pathname);
  const proxied = /^(.*)(https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:raw|blob)\/(.+))$/.exec(decodedPath);
  if (proxied) {
    const [, prefixPart, , owner, repo, rest] = proxied;
    const base = `${url.origin}${prefixPart}`.replace(/\/+$/, '');
    return `${base}/https://raw.githubusercontent.com/${owner}/${repo}/${rest}`;
  }
  return input.trim();
}

/**
 * 若 URL 是 GitHub 地址且配置了全局加速前缀，则拼接代理前缀；非 GitHub 地址原样返回。
 */
export function applyGithubMirrorPrefix(url: string, mirrorPrefix: string): string {
  const clean = url.trim();
  if (!mirrorPrefix.trim()) return clean;
  if (!isGithubUrl(clean)) return clean;
  // 已包含加速前缀则不重复拼接
  const prefix = mirrorPrefix.replace(/\/+$/, '');
  if (prefix && (clean === prefix || clean.startsWith(`${prefix}/`))) return clean;

  // 代理配置形如 `https://gh-proxy.org/https://github.com`（含 /github.com 根）时，去掉 /github.com 后缀后拼完整地址
  let effectivePrefix = prefix;
  if (/\/github\.com$/i.test(effectivePrefix)) effectivePrefix = effectivePrefix.slice(0, -'/github.com'.length);
  return `${effectivePrefix}/${clean}`;
}

/**
 * 解析全局 `githubMirrorPrefix` 配置项（支持内置镜像 id、自定义前缀、旧 ffmpegMirrorPrefix 字段）。
 */
export function resolveConfiguredMirrorPrefix(webOptions: { githubMirrorPrefix?: string; ffmpegMirrorPrefix?: string }): string {
  const raw = (webOptions.githubMirrorPrefix || webOptions.ffmpegMirrorPrefix || '').trim();
  if (!raw) return '';
  const preset = GH_PROXY_MIRRORS.find(mirror => mirror.id === raw);
  return preset ? preset.prefix : normalizeMirrorPrefix(raw);
}
