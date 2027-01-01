/**
 * 站点规则核心：规范化、合并与 host 匹配。
 *
 * 服务端（`src/lib/site-rules.ts`）与油猴脚本（`packages/m3u8-capture/src/site-rules.ts`）
 * 共用同一实现，避免规则语义在两端漂移。仅依赖纯 JS，不引入 Node/DOM API。
 */

export interface SiteRule {
  /** 站点主机匹配：域名后缀（如 `bilibili.com`）或 `/regex/` */
  host: string;
  /** 标题优先选择器（按顺序尝试，命中即作为标题基准） */
  titleSelectors?: string[];
  /** 从解析出的标题中移除的正则（字符串形式） */
  titleStripPatterns?: string[];
  /** 额外的媒体 URL 匹配正则；命中即视为媒体链接 */
  mediaUrlPatterns?: string[];
  /** 额外媒体扩展名（不含点） */
  mediaExts?: string[];
  /** 排除页面的 URL 正则；命中则脚本不生效 */
  excludeUrlPatterns?: string[];
}

export interface SiteRuleset {
  version: number;
  updatedAt?: string;
  rules: SiteRule[];
}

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
