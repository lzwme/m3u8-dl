import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SiteRule, SiteRuleset, SiteRulesResponse } from '../types/contract.js';
import { applyGithubMirrorPrefix, isGithubUrl, resolveConfiguredMirrorPrefix, toGithubRawUrl } from './github-mirror.js';
import { isOkStatus, request } from './utils.js';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeStringList(input: unknown, validator?: (value: string) => boolean): string[] {
  if (!Array.isArray(input)) return [];
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const value = item.trim();
    if (!value) continue;
    if (validator && !validator(value)) continue;
    if (!result.includes(value)) result.push(value);
  }
  return result;
}

function isValidRegex(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

function normalizeRule(input: unknown): SiteRule | null {
  if (!isRecord(input)) return null;
  const host = typeof input.host === 'string' ? input.host.trim().toLowerCase() : '';
  if (!host) return null;
  if (host.startsWith('/') && host.endsWith('/') && !isValidRegex(host.slice(1, -1))) return null;

  const rule: SiteRule = { host };
  const titleSelectors = normalizeStringList(input.titleSelectors);
  if (titleSelectors.length) rule.titleSelectors = titleSelectors;
  const titleStripPatterns = normalizeStringList(input.titleStripPatterns, isValidRegex);
  if (titleStripPatterns.length) rule.titleStripPatterns = titleStripPatterns;
  const mediaUrlPatterns = normalizeStringList(input.mediaUrlPatterns, isValidRegex);
  if (mediaUrlPatterns.length) rule.mediaUrlPatterns = mediaUrlPatterns;
  const mediaExts = normalizeStringList(input.mediaExts, value => /^[a-z0-9]+$/i.test(value)).map(ext => ext.toLowerCase());
  if (mediaExts.length) rule.mediaExts = mediaExts;
  const excludeUrlPatterns = normalizeStringList(input.excludeUrlPatterns, isValidRegex);
  if (excludeUrlPatterns.length) rule.excludeUrlPatterns = excludeUrlPatterns;
  return rule;
}

/** 校验并规范化规则包；非法条目被丢弃而不是让整包失效 */
export function normalizeSiteRuleset(input: unknown): SiteRuleset {
  if (!isRecord(input)) return { version: 0, rules: [] };
  const version = Number(input.version);
  const rules: SiteRule[] = [];
  const seen = new Set<string>();
  if (Array.isArray(input.rules)) {
    for (const item of input.rules) {
      const rule = normalizeRule(item);
      if (!rule || seen.has(rule.host)) continue;
      seen.add(rule.host);
      rules.push(rule);
    }
  }
  return {
    version: Number.isFinite(version) && version > 0 ? Math.floor(version) : 0,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : undefined,
    rules,
  };
}

/** 合并规则包：远程同 host 规则覆盖内置规则，其余保留 */
export function mergeSiteRulesets(base: SiteRuleset, remote: SiteRuleset): SiteRuleset {
  const merged = new Map<string, SiteRule>();
  for (const rule of base.rules) merged.set(rule.host, rule);
  for (const rule of remote.rules) merged.set(rule.host, rule);
  return {
    version: Math.max(base.version, remote.version),
    updatedAt: remote.updatedAt || base.updatedAt,
    rules: [...merged.values()],
  };
}

/** 判定规则是否匹配指定 hostname（域名后缀匹配，或 `/regex/`） */
export function matchSiteRuleHost(rule: Pick<SiteRule, 'host'>, hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (rule.host.startsWith('/') && rule.host.endsWith('/') && rule.host.length > 2) {
    try {
      return new RegExp(rule.host.slice(1, -1), 'i').test(host);
    } catch {
      return false;
    }
  }
  return host === rule.host || host.endsWith(`.${rule.host}`);
}

/** 为指定 hostname 查找第一条命中的站点规则 */
export function findSiteRule(ruleset: SiteRuleset, hostname: string): SiteRule | undefined {
  return ruleset.rules.find(rule => matchSiteRuleHost(rule, hostname));
}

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

let cache: CacheState | null = null;

/** 清空远程规则缓存（测试或手动刷新时使用） */
export function clearSiteRulesCache() {
  cache = null;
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

  if (!options.forceRefresh && cache && now - cache.fetchedAt < SITE_RULES_TTL) {
    return { ...cache.response, source: 'cache' };
  }

  try {
    const requestUrl = resolveSiteRulesRequestUrl(remoteUrl, options.webOptions || {});
    const text = await (options.fetchText || defaultFetchText)(requestUrl, REQUEST_TIMEOUT);
    const remote = normalizeSiteRuleset(JSON.parse(text));
    if (!remote.rules.length) throw new Error('empty site rules');
    const response: SiteRulesResponse = {
      ruleset: mergeSiteRulesets(builtin, remote),
      source: 'remote',
      fetchedAt: now,
    };
    cache = { response, fetchedAt: now };
    return response;
  } catch (error) {
    const message = (error as Error)?.message || String(error);
    // 远程失败时若有旧缓存仍可继续用，避免网络抖动导致规则全丢
    if (cache) return { ...cache.response, source: 'cache', error: message };
    return { ruleset: builtin, source: 'builtin', error: message };
  }
}
