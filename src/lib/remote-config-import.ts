import { applyGithubMirrorPrefix, isGithubUrl, resolveConfiguredMirrorPrefix, toGithubRawUrl } from './github-mirror.js';
import { getLang, t } from './i18n.js';

/** 从远程配置中解析出的采集站条目 */
export interface RemoteConfigSite {
  /** 站点名称 */
  name: string;
  /** 采集 API 地址（作为唯一标识） */
  api: string;
  /** 站点主页（如有） */
  home?: string;
  /** 是否启用（远程配置里的 enable=0 表示禁用） */
  enabled?: boolean;
  /** 备注信息（如不可用原因） */
  remark?: string;
}

export interface RemoteConfigParseResult {
  sites: RemoteConfigSite[];
  /** 识别命中的格式名称，用于界面提示 */
  format: 'remote-config' | 'ziyuanzhan' | 'generic-list' | 'unknown';
  /** 原始顶层字段，便于错误提示 */
  keys: string[];
}

export interface RemoteConfigFetchResult {
  ok: boolean;
  error?: string;
  url?: string;
  requestUrl?: string;
  mirrorApplied?: boolean;
  format?: RemoteConfigParseResult['format'];
  sites?: RemoteConfigSite[];
  /** 重复或无效被跳过的条数 */
  skipped?: number;
}

const REQUEST_TIMEOUT = 15000;

const GITHUB_MIRROR_ENV_HINT = 'github.com / raw.githubusercontent.com';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

/** 仅接受 http/https 的采集 API 地址（允许无协议域名自动补 https） */
export function normalizeImportedApiUrl(input: string): string {
  let raw = String(input || '').trim();
  if (!raw) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) return '';
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw.replace(/^\/+/, '')}`;
  try {
    const url = new URL(raw);
    if (!/^https?:$/.test(url.protocol) || !url.hostname) return '';
    // 采集站 API 必须带有效域名（localhost 除外）
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return '';
    return url.toString();
  } catch {
    return '';
  }
}

function parseEnableValue(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (['0', 'false', 'no', 'off', 'disabled'].includes(v)) return false;
    if (['1', 'true', 'yes', 'on', 'enabled'].includes(v)) return true;
  }
  return undefined;
}

function normalizeImportedSite(record: Record<string, unknown>): RemoteConfigSite | null {
  // 兼容 remote-config.json（api/desc/home）与 ziyuanzhan（api/name/link/description/speed/status 等）
  const apiRaw = pickString(record, ['api', 'apiUrl', 'api_url', 'url', 'vod_api', 'vodApi', 'collect_api', 'collectApi', 'interface']);
  const api = normalizeImportedApiUrl(apiRaw);
  if (!api) return null;

  const name = pickString(record, ['name', 'desc', 'title', 'label', 'site_name', 'siteName', 'vod_name']) || '';
  const home = pickString(record, ['home', 'link', 'homepage', 'site', 'site_url', 'siteUrl', 'website']);
  let enabled = parseEnableValue(record.enable ?? record.enabled);
  // ziyuanzhan 等在线探活列表：status === 'down' 时默认不勾选（用户仍可手动勾选导入）
  const statusText = typeof record.status === 'string' ? record.status.trim().toLowerCase() : '';
  if (enabled === undefined && statusText === 'down') enabled = false;
  const remark = pickString(record, ['remark', 'note', 'description', 'desc', 'error']);

  return {
    name,
    api,
    home: home || undefined,
    enabled,
    remark: remark || undefined,
  };
}

function collectCandidateArrays(root: unknown): { list: unknown[]; format: RemoteConfigParseResult['format'] }[] {
  const found: { list: unknown[]; format: RemoteConfigParseResult['format'] }[] = [];
  if (Array.isArray(root)) {
    found.push({ list: root, format: 'generic-list' });
    return found;
  }
  if (!isRecord(root)) return found;

  // remote-config.json：{ apiSites: [...] }
  if (Array.isArray(root.apiSites)) found.push({ list: root.apiSites, format: 'remote-config' });
  if (Array.isArray(root.sites)) found.push({ list: root.sites, format: 'remote-config' });
  if (Array.isArray(root.apis)) found.push({ list: root.apis, format: 'remote-config' });
  // ziyuanzhan：latest.json 用 resources；top-rated.json 用 data
  if (Array.isArray(root.resources)) found.push({ list: root.resources, format: 'ziyuanzhan' });
  const data = root.data;
  if (Array.isArray(data)) found.push({ list: data, format: 'ziyuanzhan' });
  else if (isRecord(data)) {
    // 兼容 { data: { resources/sites/list: [...] } } 的包裹结构
    for (const key of ['apiSites', 'sites', 'apis', 'resources', 'list', 'items']) {
      if (Array.isArray(data[key])) found.push({ list: data[key] as unknown[], format: 'ziyuanzhan' });
    }
  }
  for (const key of ['list', 'items', 'result', 'results']) {
    if (!('data' in root) && Array.isArray(root[key])) found.push({ list: root[key] as unknown[], format: 'generic-list' });
  }
  return found;
}

/**
 * 解析远程配置 JSON 文本，兼容以下格式：
 * - `{ apiSites: [{ url, desc, home, enable, remark }] }`（本仓库 test/remote-config.json）
 * - `{ resources: [...] }`（ziyuanzhan/latest.json）
 * - `{ total, data: [...] }`（ziyuanzhan/top-rated.json）
 * - 纯数组或 `{ sites | apis | list | items | resources }` 等包装
 */
export function parseRemoteConfigText(text: string): RemoteConfigParseResult {
  let root: unknown;
  try {
    root = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(t('search.import.invalidJson', getLang()));
  }

  const candidates = collectCandidateArrays(root);
  if (!candidates.length) {
    const keys = isRecord(root) ? Object.keys(root) : [];
    throw new Error(t('search.import.unsupportedFormat', getLang(), { keys: keys.join(', ') || 'N/A' }));
  }

  // 取第一个能解析出条目的候选数组
  for (const candidate of candidates) {
    const sites: RemoteConfigSite[] = [];
    const seen = new Set<string>();
    for (const item of candidate.list) {
      if (!isRecord(item)) continue;
      const site = normalizeImportedSite(item);
      if (!site) continue;
      if (seen.has(site.api)) continue;
      seen.add(site.api);
      sites.push(site);
    }
    if (sites.length) {
      return { sites, format: candidate.format, keys: isRecord(root) ? Object.keys(root) : [] };
    }
  }

  return { sites: [], format: candidates[0].format, keys: isRecord(root) ? Object.keys(root) : [] };
}

/** 根据当前全局配置解析导入请求地址：GitHub 链接自动拼接加速前缀，并将 blob 网页链接转为 raw */
export function resolveRemoteConfigRequestUrl(
  input: string,
  webOptions: { githubMirrorPrefix?: string; ffmpegMirrorPrefix?: string }
): string {
  const clean = String(input || '').trim();
  if (!clean) throw new Error(t('search.import.urlRequired', getLang()));
  // 显式给了非 http(s) 协议头（如 ftp://）直接拒绝，不自动补全 https
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(clean) && !/^https?:\/\//i.test(clean)) {
    throw new Error(t('search.import.urlInvalid', getLang()));
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
  } catch {
    throw new Error(t('search.import.urlInvalid', getLang()));
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error(t('search.import.urlInvalid', getLang()));
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') throw new Error(t('search.import.urlInvalid', getLang()));

  const mirrorPrefix = resolveConfiguredMirrorPrefix(webOptions);
  let target = url.toString();

  // GitHub 网页 / raw 地址可自动转成 raw 内容地址；非 GitHub 地址保持原样
  if (isGithubUrl(target)) {
    target = toGithubRawUrl(target);
    target = applyGithubMirrorPrefix(target, mirrorPrefix);
  }
  return target;
}

/** 拉取并解析远程配置（服务端侧） */
export async function fetchRemoteConfig(
  input: string,
  webOptions: { githubMirrorPrefix?: string; ffmpegMirrorPrefix?: string },
  fetcher: (url: string, timeout: number) => Promise<string>
): Promise<RemoteConfigFetchResult> {
  let requestUrl = '';
  try {
    requestUrl = resolveRemoteConfigRequestUrl(input, webOptions);
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }

  const mirrorPrefix = resolveConfiguredMirrorPrefix(webOptions);
  const mirrorApplied =
    Boolean(mirrorPrefix) && isGithubUrl(String(input || '').trim()) && requestUrl.startsWith(`${mirrorPrefix.replace(/\/+$/, '')}/`);
  try {
    const text = await fetcher(requestUrl, REQUEST_TIMEOUT);
    const parsed = parseRemoteConfigText(text);
    const seen = new Set<string>();
    const sites: RemoteConfigSite[] = [];
    for (const site of parsed.sites) {
      if (seen.has(site.api)) continue;
      seen.add(site.api);
      sites.push(site);
    }
    if (!sites.length) {
      return { ok: false, requestUrl, error: t('search.import.emptyResult', getLang()) };
    }
    return { ok: true, url: String(input || '').trim(), requestUrl, mirrorApplied, format: parsed.format, sites, skipped: 0 };
  } catch (error) {
    const message = (error as Error)?.message || String(error);
    const mirrorHint = mirrorApplied ? ` (${GITHUB_MIRROR_ENV_HINT})` : '';
    return { ok: false, requestUrl, error: t('search.import.fetchFailed', getLang(), { message: `${message}${mirrorHint}` }) };
  }
}
