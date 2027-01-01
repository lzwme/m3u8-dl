/**
 * 站点规则消费端。
 *
 * 规则包内置一份（与仓库根目录 `site-rules.json` 同源），页面加载时优先使用本地缓存，
 * 后台从 WebUI `/api/site-rules` 拉取远程更新并覆盖缓存，24 小时内不重复请求。
 * 规则仅用于增强标题提取与媒体识别，拉取失败时回退到内置规则。
 */

import builtinSiteRules from '../../../site-rules.json';
import { STORAGE_KEY_SITE_RULES } from './config';
import { fetchSiteRulesFromWebui } from './webui';

export interface SiteRule {
  host: string;
  titleSelectors?: string[];
  titleStripPatterns?: string[];
  mediaUrlPatterns?: string[];
  mediaExts?: string[];
  excludeUrlPatterns?: string[];
}

export interface SiteRuleset {
  version: number;
  updatedAt?: string;
  rules: SiteRule[];
}

interface SiteRulesCache {
  ruleset: SiteRuleset;
  fetchedAt: number;
}

const CACHE_TTL = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidRegex(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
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

/** 远程规则覆盖同 host 的内置规则，其余保留 */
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

function matchHost(rule: SiteRule, hostname: string): boolean {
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

const builtinRuleset = normalizeSiteRuleset(builtinSiteRules);
let currentRuleset: SiteRuleset = builtinRuleset;

function readCache(): SiteRulesCache | null {
  try {
    const cached = GM_getValue(STORAGE_KEY_SITE_RULES, null as SiteRulesCache | null);
    if (!cached || !isRecord(cached)) return null;
    const fetchedAt = Number(cached.fetchedAt);
    if (!Number.isFinite(fetchedAt)) return null;
    return { ruleset: normalizeSiteRuleset(cached.ruleset), fetchedAt };
  } catch {
    return null;
  }
}

// 模块加载时同步应用本地缓存，保证首次扫描就用上已缓存的规则
const initialCache = readCache();
if (initialCache?.ruleset.rules.length) {
  currentRuleset = mergeSiteRulesets(builtinRuleset, initialCache.ruleset);
}
let rulesSignature = JSON.stringify(currentRuleset.rules);

export function getSiteRuleset(): SiteRuleset {
  return currentRuleset;
}

/** 生效规则的完整内容签名：版本号未变但选择器/清洗规则变化时也能识别 */
export function getSiteRulesSignature(): string {
  return rulesSignature;
}

/** 为指定地址解析命中的站点规则；未命中返回 undefined */
export function getSiteRuleForUrl(url?: string): SiteRule | undefined {
  try {
    const hostname = new URL(url || window.location.href).hostname;
    return currentRuleset.rules.find(rule => matchHost(rule, hostname));
  } catch {
    return undefined;
  }
}

export function getActiveSiteRule(): SiteRule | undefined {
  return getSiteRuleForUrl(window.location.href);
}

/**
 * 初始化站点规则：使用缓存并在后台从 WebUI 刷新。
 * 返回规则集合是否发生变化（变化后调用方应重新扫描页面）。
 */
export async function initSiteRules(): Promise<boolean> {
  const cached = readCache();
  const fresh = cached && Date.now() - cached.fetchedAt < CACHE_TTL;
  if (fresh) return false;

  const result = await fetchSiteRulesFromWebui();
  if (!result.ok || !result.ruleset) return false;

  const remote = normalizeSiteRuleset(result.ruleset);
  if (!remote.rules.length) return false;

  const previousSignature = rulesSignature;
  currentRuleset = mergeSiteRulesets(builtinRuleset, remote);
  rulesSignature = JSON.stringify(currentRuleset.rules);
  try {
    GM_setValue(STORAGE_KEY_SITE_RULES, { ruleset: remote, fetchedAt: Date.now() } satisfies SiteRulesCache);
  } catch {
    // 存储写入失败不影响本次会话使用
  }
  return getSiteRulesSignature() !== previousSignature;
}
