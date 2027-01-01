import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findSiteRule, matchSiteRuleHost, mergeSiteRulesets, normalizeSiteRuleset, type SiteRuleset } from '../shared/site-rules.js';
import type { SiteRulesResponse } from '../types/contract.js';
import { applyGithubMirrorPrefix, isGithubUrl, resolveConfiguredMirrorPrefix, toGithubRawUrl } from './github-mirror.js';
import { isOkStatus, request } from './utils.js';

export { findSiteRule, matchSiteRuleHost, mergeSiteRulesets, normalizeSiteRuleset };

/**
 * 站点规则包。
 *
 * 默认规则来自仓库根目录 `site-rules.json`（与服务端、油猴脚本共享同一份数据），
 * 运行时可从远程地址拉取更新（`DS_SITE_RULES_URL`，默认指向 GitHub raw），
 * 从而新站点适配无需发版。远程拉取失败时回退到内置规则，不影响正常使用。
 */

export const DEFAULT_SITE_RULES_URL = 'https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/site-rules.json';
/** 远程规则缓存有效期：6 小时 */
export const SITE_RULES_TTL = 6 * 60 * 60 * 1000;

const REQUEST_TIMEOUT = 10_000;

const builtinPath = resolve(__dirname, '../../site-rules.json');

/** 读取随仓库发布的内置规则包；文件缺失或损坏时返回空规则 */
export function loadBuiltinSiteRules(filePath: string = builtinPath): SiteRuleset {
  try {
    if (!existsSync(filePath)) return { version: 0, rules: [] };
    return normalizeSiteRuleset(JSON.parse(readFileSync(filePath, 'utf8')));
  } catch {
    return { version: 0, rules: [] };
  }
}

/** 解析远程规则地址：GitHub 链接自动转为 raw 并应用加速前缀 */
export function resolveSiteRulesRequestUrl(
  remoteUrl: string,
  webOptions: { githubMirrorPrefix?: string; ffmpegMirrorPrefix?: string }
): string {
  const clean = remoteUrl.trim();
  if (!/^https?:\/\//i.test(clean)) throw new Error('invalid site rules url');
  if (!isGithubUrl(clean)) return clean;
  const mirrorPrefix = resolveConfiguredMirrorPrefix(webOptions);
  return applyGithubMirrorPrefix(toGithubRawUrl(clean), mirrorPrefix);
}

type TextFetcher = (url: string, timeout: number) => Promise<string>;

async function defaultFetchText(url: string, timeout: number): Promise<string> {
  const response = await request.request<string>('GET', url, null, { timeout });
  if (!isOkStatus(response.response.statusCode)) {
    throw new Error(`HTTP ${response.response.statusCode || 0}`);
  }
  return response.buffer?.toString('utf8') || '';
}

export interface GetSiteRulesOptions {
  /** 强制忽略缓存重新拉取远程规则 */
  forceRefresh?: boolean;
  /** 远程规则地址；为空表示只用内置规则 */
  remoteUrl?: string;
  webOptions?: { githubMirrorPrefix?: string; ffmpegMirrorPrefix?: string };
  /** 测试注入用的文本抓取器 */
  fetchText?: TextFetcher;
  now?: () => number;
}

interface CacheState {
  response: SiteRulesResponse;
  fetchedAt: number;
}

const cache = new Map<string, CacheState>();

/** 清空远程规则缓存（测试或手动刷新时使用） */
export function clearSiteRulesCache() {
  cache.clear();
}

/**
 * 获取当前生效的站点规则包。
 *
 * 优先级：远程规则（有缓存且未过期时直接用缓存）合并内置规则；
 * 远程不可用时回退到内置规则并带上 error，避免影响正常抓取。
 */
export async function getSiteRules(options: GetSiteRulesOptions = {}): Promise<SiteRulesResponse> {
  const builtin = loadBuiltinSiteRules();
  const remoteUrl = (options.remoteUrl || '').trim();
  const now = (options.now || Date.now)();

  if (!remoteUrl) {
    return { ruleset: builtin, source: 'builtin' };
  }

  let requestUrl = '';
  try {
    requestUrl = resolveSiteRulesRequestUrl(remoteUrl, options.webOptions || {});
  } catch (error) {
    const message = (error as Error)?.message || String(error);
    return { ruleset: builtin, source: 'builtin', error: message };
  }

  // 缓存以最终请求地址为键：切换 DS_SITE_RULES_URL 或镜像配置后不会误用旧缓存
  const cached = cache.get(requestUrl);
  if (!options.forceRefresh && cached && now - cached.fetchedAt < SITE_RULES_TTL) {
    return { ...cached.response, source: 'cache' };
  }

  try {
    const text = await (options.fetchText || defaultFetchText)(requestUrl, REQUEST_TIMEOUT);
    const remote = normalizeSiteRuleset(JSON.parse(text));
    if (!remote.rules.length) throw new Error('empty site rules');
    const response: SiteRulesResponse = {
      ruleset: mergeSiteRulesets(builtin, remote),
      source: 'remote',
      fetchedAt: now,
    };
    cache.set(requestUrl, { response, fetchedAt: now });
    return response;
  } catch (error) {
    const message = (error as Error)?.message || String(error);
    // 远程失败时若有旧缓存仍可继续用，避免网络抖动导致规则全丢
    if (cached) return { ...cached.response, source: 'cache', error: message };
    return { ruleset: builtin, source: 'builtin', error: message };
  }
}
