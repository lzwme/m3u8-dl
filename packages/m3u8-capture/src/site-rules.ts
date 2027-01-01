/**
 * 站点规则消费端。
 *
 * 规则包内置一份（与仓库根目录 `site-rules.json` 同源），页面加载时优先使用本地缓存，
 * 后台从 WebUI `/api/site-rules` 拉取远程更新并覆盖缓存，24 小时内不重复请求。
 * 规则仅用于增强标题提取与媒体识别，拉取失败时回退到内置规则。
 */

import builtinSiteRules from '../../../site-rules.json';
import {
  findSiteRule,
  matchSiteRuleHost,
  mergeSiteRulesets,
  normalizeSiteRuleset,
  type SiteRule,
  type SiteRuleset,
} from '../../../src/shared/site-rules';
import { STORAGE_KEY_SITE_RULES } from './config';
import { fetchSiteRulesFromWebui } from './webui';

export type { SiteRule, SiteRuleset };
export { findSiteRule, matchSiteRuleHost, mergeSiteRulesets, normalizeSiteRuleset };

interface SiteRulesCache {
  ruleset: SiteRuleset;
  fetchedAt: number;
}

const CACHE_TTL = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
    return findSiteRule(currentRuleset, hostname);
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
