import { randomUUID } from 'node:crypto';
import { existsSync, promises as fsPromises, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { mkdirp } from '@lzwme/fe-utils';
import {
  type CookieEntry,
  domainMatches,
  getCookieHeaderForUrl,
  getCookieNames,
  getEarliestExpiry,
  parseCookieText,
} from '../lib/credentials.js';
import { getLang, t } from '../lib/i18n.js';
import { getRetry, logger } from '../lib/utils.js';
import { ACCOUNT_SITE_IDS, ACCOUNT_SITE_META } from '../shared/account-sites.js';
import type { AccountInput, AccountProfile, AccountSite, AccountStatus } from '../types/contract.js';

/** 各站点 Cookie 的默认域，用于把用户粘贴的 Cookie 串归入正确的域 */
export const ACCOUNT_SITE_DOMAINS = Object.fromEntries(ACCOUNT_SITE_IDS.map(site => [site, ACCOUNT_SITE_META[site].domain])) as Record<
  AccountSite,
  string
>;

/** 各站点的规范页面地址：读取浏览器 Cookie、打开登录页时使用 */
export const ACCOUNT_SITE_URLS = Object.fromEntries(ACCOUNT_SITE_IDS.map(site => [site, ACCOUNT_SITE_META[site].url])) as Record<
  AccountSite,
  string
>;

/** 落盘形态：Cookie 明文只存在本文件（权限 0600），对外一律只回显脱敏后的 profile */
interface AccountRecord {
  id: string;
  site: AccountSite;
  label: string;
  status: AccountStatus;
  /** 是否为该站点的默认账号（每个站点最多一个） */
  isDefault?: boolean;
  checkedAt?: number;
  createdAt: number;
  updatedAt: number;
  cookies: CookieEntry[];
}

interface AccountsFile {
  version: number;
  accounts: AccountRecord[];
}

/** B 站登录态校验结果 */
interface VerifyResult {
  status: AccountStatus;
  /** 登录昵称，可用于账号展示名 */
  nickname?: string;
}

/** 账号解析结果：除 Cookie 外带上状态与名称，便于调用方给出告警 */
export interface ResolvedAccount {
  id: string;
  site: AccountSite;
  label: string;
  status: AccountStatus;
  cookies: CookieEntry[];
}

/**
 * 站点账号库：登录态（Cookie）的持久化、选择与校验。
 *
 * - 独立文件 `<cacheDir>/accounts.json`，与 `config.json` / `cache.json` 分离，权限 0600。
 * - 对外只暴露 `AccountProfile`（含 Cookie 名称，不含值），Cookie 明文不进入任何 API 响应。
 * - 任务只保存账号 id，下载时按目标 URL 的域/路径注入 Cookie。
 */
export class CredentialsManager {
  private readonly records = new Map<string, AccountRecord>();

  constructor(private readonly filePath: string) {}

  /** 同步读取账号库；文件不存在或损坏时保持为空，不影响服务启动 */
  load() {
    try {
      if (!existsSync(this.filePath)) return;
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as AccountsFile;
      for (const record of raw?.accounts || []) {
        if (record?.id && Array.isArray(record.cookies)) this.records.set(record.id, record);
      }
    } catch (error) {
      logger.error('[accounts]读取账号库失败:', (error as Error)?.message || error);
    }
  }

  /** 账号列表（脱敏） */
  list(): AccountProfile[] {
    return [...this.records.values()].map(record => this.toProfile(record));
  }

  /** 按 id 取账号（脱敏） */
  get(id: string): AccountProfile | undefined {
    const record = this.records.get(id);
    return record ? this.toProfile(record) : undefined;
  }

  /**
   * 选择任务使用的账号。
   *
   * 选择策略（唯一实现，勿在别处另写）：
   * 1. 显式账号 id → 直接使用
   * 2. 显式站点名 → 该站点的默认账号
   * 3. 未指定 → 按目标地址域名匹配站点 → 该站点的默认账号
   *
   * 站点内没有默认账号时退化为「最近更新的账号」，保证结果稳定可预期，
   * 不依赖账号的写入顺序。
   */
  resolve(idOrSite: string | undefined, url: string): ResolvedAccount | undefined {
    const toResult = (record?: AccountRecord) =>
      record ? { id: record.id, site: record.site, label: record.label, status: record.status, cookies: record.cookies } : undefined;

    const wanted = String(idOrSite || '').trim();
    if (wanted) {
      const byId = this.records.get(wanted);
      if (byId) return toResult(byId);
      // 仅接受已知站点名，避免把任意字符串当成站点
      return ACCOUNT_SITE_DOMAINS[wanted as AccountSite] ? toResult(this.pickForSite(wanted as AccountSite)) : undefined;
    }

    let host = '';
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      return undefined;
    }

    const site = (Object.keys(ACCOUNT_SITE_DOMAINS) as AccountSite[]).find(item => domainMatches(host, ACCOUNT_SITE_DOMAINS[item]));
    return site ? toResult(this.pickForSite(site)) : undefined;
  }

  /**
   * 选择账号并给出需要告知用户的告警。
   *
   * 账号缺失或登录态过期都会让任务静默变成「匿名下载」，因此必须显式告警：
   * - 显式指定了账号但解析不到（账号被删除 / id 写错）
   * - 解析到的账号最近一次校验为已过期
   *
   * 未指定账号且站点没有可用账号属于正常情况，不产生告警。
   */
  resolveWithWarnings(idOrSite: string | undefined, url: string): { account?: ResolvedAccount; warnings: string[] } {
    const lang = getLang();
    const wanted = String(idOrSite || '').trim();
    const account = this.resolve(idOrSite, url);
    const warnings: string[] = [];

    if (wanted && !account) warnings.push(t('account.warning.notFound', lang, { ref: wanted }));
    else if (account?.status === 'expired') warnings.push(t('account.warning.expired', lang, { label: account.label }));

    return { account, warnings };
  }

  /**
   * 取站点内应使用的账号：默认账号优先，否则取最近更新的一个。
   *
   * 同站点存在多个账号但未设默认时，「最近更新」比「先写入」更符合直觉
   * （用户刚导入/刚校验过的账号通常是当前在用的那个）。
   */
  private pickForSite(site: AccountSite): AccountRecord | undefined {
    const list = [...this.records.values()].filter(record => record.site === site);
    if (!list.length) return undefined;

    const preferred = list.find(record => record.isDefault);
    if (preferred) return preferred;

    return list.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))[0];
  }

  /**
   * 设置或取消站点默认账号。
   *
   * 每个站点最多一个默认账号：设置新默认时自动清除同站点旧默认。
   * 默认标记属于偏好设置，**不刷新 `updatedAt`**：否则会扰动「无默认账号时取最近更新」的选择结果。
   */
  async setDefault(id: string, value = true): Promise<AccountProfile> {
    const record = this.records.get(id);
    if (!record) throw new Error(t('account.error.notFound', getLang()));

    if (value) {
      for (const item of this.records.values()) {
        if (item.site === record.site && item.id !== record.id && item.isDefault) item.isDefault = false;
      }
      record.isDefault = true;
    } else {
      delete record.isDefault;
    }

    await this.persist();
    return this.toProfile(record);
  }

  /** 新增或更新账号；成功后立即校验登录态（站点支持时） */
  async upsert(input: AccountInput): Promise<AccountProfile> {
    const lang = getLang();
    const site = input?.site;
    if (!site || !ACCOUNT_SITE_DOMAINS[site]) throw new Error(t('account.error.unsupportedSite', lang));

    const existing = input.id ? this.records.get(input.id) : undefined;
    // 结构化 Cookie（浏览器会话导入）优先于文本，保留各自的域/路径/过期时间
    const parsedCookies = input.cookies?.length
      ? input.cookies
          .filter(cookie => cookie?.name && cookie?.value !== undefined)
          .map(cookie => ({
            name: String(cookie.name),
            value: String(cookie.value),
            domain: String(cookie.domain || ACCOUNT_SITE_DOMAINS[site]).toLowerCase(),
            path: cookie.path || '/',
            secure: Boolean(cookie.secure),
            expires: Number(cookie.expires) > 0 ? Math.floor(Number(cookie.expires)) : 0,
          }))
      : parseCookieText(input.cookie || '', ACCOUNT_SITE_DOMAINS[site]);
    // 编辑已有账号时允许只更新备注名：未提交新 Cookie 则沿用原登录态
    const cookies = parsedCookies.length ? parsedCookies : existing?.cookies;
    if (!cookies?.length) throw new Error(t('account.error.emptyCookie', lang));

    const now = Date.now();
    const record: AccountRecord = {
      id: existing?.id || randomUUID(),
      site,
      label: input.label?.trim() || existing?.label || site,
      status: existing?.status || 'unknown',
      isDefault: existing?.isDefault,
      checkedAt: existing?.checkedAt,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      cookies,
    };
    this.records.set(record.id, record);

    // 显式指定默认状态时以输入为准；同一站点只保留一个默认账号
    if (input.isDefault === true) record.isDefault = true;
    else if (input.isDefault === false) delete record.isDefault;
    // 无论默认状态来自显式输入还是已有账号（含修改站点），都要保证同站点互斥
    if (record.isDefault) {
      for (const item of this.records.values()) {
        if (item.site === site && item.id !== record.id) item.isDefault = false;
      }
    }

    const verified = await this.verify(record);
    if (verified.nickname && !input.label?.trim()) record.label = verified.nickname;
    record.status = verified.status;
    record.checkedAt = Date.now();

    await this.persist();
    return this.toProfile(record);
  }

  /** 删除账号 */
  async remove(id: string) {
    const removed = this.records.delete(id);
    if (removed) await this.persist();
    return removed;
  }

  /** 重新校验登录态并更新状态 */
  async check(id: string): Promise<AccountProfile> {
    const record = this.records.get(id);
    if (!record) throw new Error(t('account.error.notFound', getLang()));

    const verified = await this.verify(record);
    record.status = verified.status;
    record.checkedAt = Date.now();
    if (verified.nickname) record.label = verified.nickname;
    // 校验只更新 checkedAt/status，不刷新 updatedAt：否则自动巡检会扰动「最近更新」账号选择

    await this.persist();
    return this.toProfile(record);
  }

  /**
   * 低频巡检：把「登录态已失效」在用户发现画质降级之前暴露出来。
   *
   * 1. Cookie 自身已过期 → 直接标记 `expired`（无需网络）
   * 2. 即将过期（默认 7 天内）或从未校验过的 B 站账号 → 重新校验登录态
   *
   * `minIntervalMs` 限制同一账号的校验频率，避免定时任务反复打站点接口。
   * 返回 `changed` 供调用方决定是否广播账号状态。
   */
  async patrol({
    now = Date.now(),
    withinDays = 7,
    minIntervalMs = 12 * 60 * 60 * 1000,
  } = {}): Promise<{ changed: boolean; checked: string[] }> {
    let changed = false;
    const due: AccountRecord[] = [];

    for (const record of this.records.values()) {
      const expiresAt = getEarliestExpiry(record.cookies);
      if (expiresAt && expiresAt * 1000 <= now && record.status !== 'expired') {
        record.status = 'expired';
        changed = true;
      }

      // 仅 B 站提供登录态校验接口，其它站点只依据 Cookie 过期时间
      if (record.site !== 'bilibili') continue;
      if (record.checkedAt && now - record.checkedAt < minIntervalMs) continue;
      if (!record.checkedAt || (expiresAt && expiresAt * 1000 - now <= withinDays * 24 * 60 * 60 * 1000)) due.push(record);
    }

    if (changed) await this.persist();

    const checked: string[] = [];
    for (const record of due) {
      try {
        await this.check(record.id);
        checked.push(record.id);
      } catch (error) {
        logger.warn('[accounts]巡检校验失败:', (error as Error)?.message || error);
      }
    }

    return { changed: changed || checked.length > 0, checked };
  }

  private toProfile(record: AccountRecord): AccountProfile {
    return {
      id: record.id,
      site: record.site,
      label: record.label,
      status: record.status,
      isDefault: Boolean(record.isDefault),
      cookieNames: getCookieNames(record.cookies),
      checkedAt: record.checkedAt,
      expiresAt: getEarliestExpiry(record.cookies),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  /** 校验登录态；Cookie 已过期直接判为 `expired`，站点不支持或请求失败时返回 `unknown` */
  private async verify(record: AccountRecord): Promise<VerifyResult> {
    const expiresAt = getEarliestExpiry(record.cookies);
    if (expiresAt && expiresAt * 1000 <= Date.now()) return { status: 'expired' };
    if (record.site !== 'bilibili') return { status: 'unknown' };

    const url = 'https://api.bilibili.com/x/web-interface/nav';
    const cookie = getCookieHeaderForUrl(record.cookies, url);
    if (!cookie) return { status: 'expired' };

    try {
      const { data } = await getRetry<{ code?: number; data?: { isLogin?: boolean; uname?: string } }>(url, {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        referer: 'https://www.bilibili.com/',
        cookie,
      });

      if (data?.code === 0 && data.data?.isLogin) return { status: 'active', nickname: data.data.uname };
      return { status: 'expired' };
    } catch (error) {
      logger.warn('[accounts]校验登录态失败:', (error as Error)?.message || error);
      return { status: 'unknown' };
    }
  }

  private async persist() {
    const payload: AccountsFile = { version: 1, accounts: [...this.records.values()] };
    await mkdirp(dirname(this.filePath));

    const tmpFile = `${this.filePath}.${process.pid}.tmp`;
    await fsPromises.writeFile(tmpFile, JSON.stringify(payload, null, 2), { mode: 0o600 });
    await fsPromises.rename(tmpFile, this.filePath);
    // 临时文件的权限会随 rename 保留，这里再兜底一次，避免历史文件权限过宽
    await fsPromises.chmod(this.filePath, 0o600).catch((): void => undefined);
  }
}
