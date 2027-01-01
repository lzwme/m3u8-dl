/**
 * 站点登录态（Cookie）模型与请求头安全工具。
 *
 * 设计要点（借鉴 yt-dlp 的 CookieJar 与 mediago 的公私头分离）：
 * - Cookie 是**结构化数据**（域 / 路径 / secure / 过期时间），而不是一串 `Cookie:` 文本。
 *   请求时按目标 URL 匹配，避免把 A 站登录态发给 CDN 或第三方域名。
 * - 请求头分两类：**安全头白名单**可明文持久化与回显，其余一律视为私密，
 *   对外只回显占位符，保存时占位符表示「保持原值」。
 */

import type { OutgoingHttpHeaders } from 'node:http';
import { formatHeaders, headersToText } from './utils.js';

/** 结构化 Cookie 条目，语义与 Netscape `cookies.txt` 一致 */
export interface CookieEntry {
  name: string;
  value: string;
  /** 所属域。`.bilibili.com` 与 `bilibili.com` 都视为包含子域 */
  domain: string;
  /** 路径，默认 `/` */
  path?: string;
  /** 仅在 https 请求中发送 */
  secure?: boolean;
  /** 过期时间（秒级时间戳）；0 或 undefined 表示会话 Cookie */
  expires?: number;
}

/**
 * 允许明文持久化与回显的请求头白名单。
 *
 * 与 mediago 的 `sensitiveDiscoveryHeader` 保持同一思路：只有这些头是「安全」的，
 * 其余（Cookie / Authorization / 自定义 API Key 等）全部按私密处理。
 */
const SAFE_HEADER_NAMES = new Set(['user-agent', 'referer', 'origin', 'accept', 'accept-language', 'accept-encoding', 'range']);

/** 私密请求头的脱敏占位值。保存时提交该值（或空值）表示「不修改」 */
export const REDACTED_VALUE = '***';

/** 判断请求头是否属于可明文回显的安全头 */
export function isSafeHeader(name: string) {
  return SAFE_HEADER_NAMES.has(
    String(name || '')
      .trim()
      .toLowerCase()
  );
}

/** 单条请求头。key 保留原始大小写用于展示，比较时统一转小写 */
export interface HeaderEntry {
  key: string;
  value: string;
}

/**
 * 解析 `Key: Value` 换行分隔的请求头文本。
 *
 * 同名（不区分大小写）时后者覆盖前者，与 HTTP 请求头语义一致。
 */
export function parseHeaderLines(text?: string): HeaderEntry[] {
  const entries: HeaderEntry[] = [];
  const index = new Map<string, number>();

  String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .forEach(line => {
      const idx = line.indexOf(':');
      if (idx <= 0) return;
      const key = line.slice(0, idx).trim();
      if (!key) return;
      const value = line.slice(idx + 1).trim();
      const lower = key.toLowerCase();

      if (index.has(lower)) {
        entries[index.get(lower) as number].value = value;
      } else {
        index.set(lower, entries.length);
        entries.push({ key, value });
      }
    });

  return entries;
}

/** 将请求头条目还原为 `Key: Value` 文本 */
export function formatHeaderLines(entries: HeaderEntry[]) {
  return entries.map(entry => `${entry.key}: ${entry.value}`).join('\n');
}

/**
 * 脱敏请求头文本：安全头保持原值，其余请求头的值替换为占位符。
 *
 * 用于 `/api/config`、`/api/tasks` 与 WebSocket 广播，避免登录态随接口外泄。
 */
export function redactHeaderText(text?: string) {
  if (!text) return '';
  return formatHeaderLines(parseHeaderLines(text).map(entry => (isSafeHeader(entry.key) ? entry : { ...entry, value: REDACTED_VALUE })));
}

/**
 * 合并「前端提交的请求头文本」与「服务端已有文本」。
 *
 * 私密请求头若提交的是占位符或空值，则保留服务端原值；用户显式删除某行时该请求头随之删除。
 */
export function mergeRedactedHeaderText(incoming?: string, existing?: string) {
  const prev = new Map(parseHeaderLines(existing).map(entry => [entry.key.toLowerCase(), entry.value]));

  return formatHeaderLines(
    parseHeaderLines(incoming).map(entry => {
      if (isSafeHeader(entry.key)) return entry;
      const isPlaceholder = !entry.value || entry.value === REDACTED_VALUE;
      const old = prev.get(entry.key.toLowerCase());
      return isPlaceholder && old ? { ...entry, value: old } : entry;
    })
  );
}

/** 脱敏请求头（`dlOptions.headers` 可能是对象或 `Key: Value` 文本两种形态） */
export function redactHeadersObject(headers?: Record<string, unknown> | string | null) {
  if (!headers) return headers;
  if (typeof headers === 'string') return redactHeaderText(headers);

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    result[key] = isSafeHeader(key) ? value : REDACTED_VALUE;
  }
  return result;
}

/**
 * 生成可安全写入日志的选项快照。
 *
 * 结构化 Cookie（`options.cookies`）包含明文值，任何日志都不应输出；
 * `headers` 可能是对象或 `Key: Value` 文本，统一脱敏后再记录。
 */
export function sanitizeOptionsForLog<T extends object>(options?: T | null): Record<string, unknown> | undefined {
  if (!options) return undefined;
  const result: Record<string, unknown> = { ...(options as unknown as Record<string, unknown>) };
  for (const key of ['cookies', 'token', 'secret', 'password', 'aria2Secret']) delete result[key];
  if (result.headers) result.headers = redactHeadersObject(result.headers as Record<string, unknown> | string);
  return result;
}

/** 解析 Netscape `cookies.txt` 的一行；非法行返回 null */
function parseNetscapeLine(line: string): CookieEntry | null {
  const isHttpOnly = line.startsWith('#HttpOnly_');
  const raw = isHttpOnly ? line.slice('#HttpOnly_'.length) : line;
  if (!raw.trim() || raw.startsWith('#')) return null;

  const parts = raw.split('\t');
  if (parts.length !== 7) return null;

  const [domain, , path, secure, expires, name, value] = parts;
  if (!domain || !name) return null;

  const expiresNum = Number(expires);
  return {
    name,
    value,
    domain,
    path: path || '/',
    secure: secure.toUpperCase() === 'TRUE',
    expires: Number.isFinite(expiresNum) && expiresNum > 0 ? expiresNum : 0,
  };
}

/**
 * 解析用户粘贴的 Cookie 文本。
 *
 * 同时支持两种形态：
 * - `Cookie: a=1; b=2`（或直接 `a=1; b=2`），此时全部归入 `defaultDomain`
 * - Netscape `cookies.txt`（含 `#HttpOnly_` 前缀），保留各自的域与过期时间
 */
export function parseCookieText(text: string, defaultDomain: string): CookieEntry[] {
  const entries: CookieEntry[] = [];
  const normalized = String(text || '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!normalized) return entries;

  const domain = String(defaultDomain || '')
    .trim()
    .toLowerCase();
  const lines = normalized.split('\n');

  // 存在制表符分隔的 7 列行时按 Netscape 解析，逐行处理可与普通行混排
  for (const line of lines) {
    const netscape = line.includes('\t') ? parseNetscapeLine(line) : null;
    if (netscape) {
      entries.push(netscape);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    // 跳过 `Cookie:` 前缀；其它 `Key: Value` 形式（如误粘贴的请求头）同样跳过
    if (/^[a-z-]+\s*:/i.test(trimmed)) {
      if (!/^cookie\s*:/i.test(trimmed)) continue;
    }

    for (const pair of trimmed.replace(/^cookie\s*:/i, '').split(';')) {
      const idx = pair.indexOf('=');
      if (idx <= 0) continue;
      const name = pair.slice(0, idx).trim();
      if (!name) continue;
      entries.push({ name, value: pair.slice(idx + 1).trim(), domain, path: '/', secure: false, expires: 0 });
    }
  }

  return entries;
}

/** 导出为 Netscape `cookies.txt` 内容（供 yt-dlp `--cookies` 使用） */
export function toNetscapeCookies(cookies: CookieEntry[]) {
  const lines = ['# Netscape HTTP Cookie File', '# Generated by m3u8-dl. Do not edit.', ''];

  for (const cookie of cookies) {
    if (!cookie?.name) continue;
    const domain = String(cookie.domain || '').trim();
    lines.push(
      [
        domain,
        domain.startsWith('.') ? 'TRUE' : 'FALSE',
        cookie.path || '/',
        cookie.secure ? 'TRUE' : 'FALSE',
        String(cookie.expires && cookie.expires > 0 ? Math.floor(cookie.expires) : 0),
        cookie.name,
        cookie.value ?? '',
      ].join('\t')
    );
  }

  return `${lines.join('\n')}\n`;
}

/** Cookie 域是否匹配目标主机（含子域） */
export function domainMatches(host: string, domain: string) {
  const target = String(host || '')
    .trim()
    .toLowerCase();
  const source = String(domain || '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  if (!target || !source) return false;
  return target === source || target.endsWith(`.${source}`);
}

/** RFC 6265 的路径匹配：cookie 路径必须是请求路径的前缀且落在边界上 */
export function pathMatches(requestPath: string, cookiePath: string) {
  const path = cookiePath || '/';
  const target = requestPath || '/';
  if (path === '/' || target === path) return true;
  if (!target.startsWith(path)) return false;
  return path.endsWith('/') || target[path.length] === '/';
}

/**
 * 取目标 URL 上生效的 Cookie。
 *
 * 过滤规则与浏览器一致：secure 仅 https、过期不发送、域与路径需匹配；
 * 同名 Cookie 保留路径更长、域更具体的那一个。
 */
export function getCookiesForUrl(cookies: CookieEntry[], url: string, now = Date.now()): CookieEntry[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }

  const host = parsed.hostname.toLowerCase();
  const isSecure = parsed.protocol === 'https:';
  const pathname = parsed.pathname || '/';
  const picked = new Map<string, CookieEntry>();

  for (const cookie of cookies || []) {
    if (!cookie?.name) continue;
    if (cookie.secure && !isSecure) continue;
    if (cookie.expires && cookie.expires > 0 && cookie.expires * 1000 <= now) continue;
    if (!domainMatches(host, cookie.domain)) continue;
    if (!pathMatches(pathname, cookie.path || '/')) continue;

    const previous = picked.get(cookie.name);
    if (!previous) {
      picked.set(cookie.name, cookie);
      continue;
    }

    const prevPath = (previous.path || '/').length;
    const nextPath = (cookie.path || '/').length;
    const prevDomain = String(previous.domain || '').replace(/^\./, '').length;
    const nextDomain = String(cookie.domain || '').replace(/^\./, '').length;
    if (nextPath > prevPath || (nextPath === prevPath && nextDomain >= prevDomain)) picked.set(cookie.name, cookie);
  }

  return [...picked.values()];
}

/** 生成目标 URL 的 `Cookie` 请求头；无匹配 Cookie 时返回空串 */
export function getCookieHeaderForUrl(cookies: CookieEntry[], url: string, now = Date.now()) {
  const matched = getCookiesForUrl(cookies, url, now);
  if (!matched.length) return '';
  return matched.map(cookie => `${cookie.name}=${cookie.value}`).join('; ');
}

/** Cookie 名称列表（用于对外展示，不含值） */
export function getCookieNames(cookies: CookieEntry[]) {
  return [...new Set((cookies || []).map(cookie => cookie.name).filter(Boolean))];
}

/** 最早的非会话 Cookie 过期时间（秒级时间戳）；全是会话 Cookie 时返回 undefined */
export function getEarliestExpiry(cookies: CookieEntry[]) {
  const expires = (cookies || []).map(cookie => cookie.expires || 0).filter(value => value > 0);
  return expires.length ? Math.min(...expires) : undefined;
}

export interface ResolveRequestHeadersInput {
  /** 请求目标地址，用于按域/路径匹配账号 Cookie */
  url: string;
  /** 任务显式提供的请求头；`undefined` 表示未填写（回退默认），空串表示不使用默认 */
  taskHeaders?: OutgoingHttpHeaders | string | null;
  /** 全局默认请求头 */
  defaultHeaders?: OutgoingHttpHeaders | string;
  /** 账号库中的结构化 Cookie */
  cookies?: CookieEntry[];
}

/**
 * 解析最终生效的请求头：**账号 Cookie < 默认请求头 < 任务请求头**。
 *
 * - 任务显式提供请求头（含空串）时以任务为准，不再回退默认头（与既有契约一致）。
 * - 任务头是文本时，客户端回显的脱敏占位符（`***`）会被还原为默认头里的真实值：
 *   前端展示的是脱敏后的默认请求头，直接提交不能把 `***` 发给站点。
 * - 账号 Cookie 只在匹配目标 URL 的域/路径时注入，且任务头里显式写了 `Cookie` 时以任务为准。
 */
export function resolveRequestHeaders({ url, taskHeaders, defaultHeaders, cookies }: ResolveRequestHeadersInput) {
  const source = taskHeaders !== undefined && taskHeaders !== null ? taskHeaders : defaultHeaders;
  const restored =
    typeof source === 'string' ? mergeRedactedHeaderText(source, headersToText(defaultHeaders as OutgoingHttpHeaders)) : source;
  const resolved = Object.fromEntries(Object.entries(formatHeaders(restored as OutgoingHttpHeaders)).filter(([, value]) => value));

  const cookie = cookies?.length ? getCookieHeaderForUrl(cookies, url) : '';
  if (cookie && !('cookie' in resolved)) resolved.cookie = cookie;

  return resolved;
}
