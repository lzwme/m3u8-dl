import type { CookieEntry } from '../../../lib/credentials.js';
import { getLang, t } from '../../../lib/i18n.js';
import { logger, request } from '../../../lib/utils.js';
import { BILI_UA } from './api.js';

const PASSPORT = 'https://passport.bilibili.com';
const DEFAULT_DOMAIN = '.bilibili.com';

/** 扫码登录状态 */
export type QrLoginStatus = 'pending' | 'scanned' | 'success' | 'expired' | 'error';

export interface QrCodeInfo {
  /** 扫码地址，前端据此渲染二维码 */
  url: string;
  /** 轮询用的二维码 key */
  key: string;
}

export interface QrPollResult {
  status: QrLoginStatus;
  /** 接口返回的提示文案，便于前端展示 */
  message?: string;
  /** 登录成功时解析出的 Cookie */
  cookies: CookieEntry[];
}

interface QrGenerateResponse {
  code?: number;
  message?: string;
  data?: { url?: string; qrcode_key?: string };
}

interface QrPollResponse {
  code?: number;
  message?: string;
  data?: { url?: string; code?: number; message?: string; refresh_token?: string };
}

const HEADERS = { 'user-agent': BILI_UA, referer: `${PASSPORT}/` };

/** 轮询返回码 → 状态（0 成功；86090 已扫码待确认；86101 未扫码；86038 二维码已过期） */
export function toQrLoginStatus(code: number): QrLoginStatus {
  if (code === 0) return 'success';
  if (code === 86090) return 'scanned';
  if (code === 86101) return 'pending';
  if (code === 86038) return 'expired';
  return 'error';
}

/**
 * 解析 `Set-Cookie` 响应头。
 *
 * 只取第一条 `name=value` 与 Domain/Path/Max-Age/Expires/Secure 属性，
 * 域缺省时归入 `.bilibili.com`，过期时间缺省视为会话 Cookie。
 */
export function parseSetCookieHeader(values: string[], now = Date.now()): CookieEntry[] {
  const entries: CookieEntry[] = [];

  for (const raw of values || []) {
    const [pair, ...attrs] = String(raw || '').split(';');
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;

    const name = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (!name) continue;

    let domain = DEFAULT_DOMAIN;
    let path = '/';
    let secure = false;
    let expires = 0;

    for (const attr of attrs) {
      const [key, val = ''] = attr.split('=');
      const lower = key.trim().toLowerCase();
      if (lower === 'domain' && val.trim()) domain = val.trim().toLowerCase();
      else if (lower === 'path' && val.trim()) path = val.trim();
      else if (lower === 'secure') secure = true;
      else if (lower === 'max-age') {
        const seconds = Number(val);
        if (Number.isFinite(seconds) && seconds > 0) expires = Math.floor(now / 1000 + seconds);
      } else if (lower === 'expires' && !expires) {
        const timestamp = Date.parse(val);
        if (Number.isFinite(timestamp)) expires = Math.floor(timestamp / 1000);
      }
    }

    entries.push({ name, value, domain, path, secure, expires });
  }

  return entries;
}

/** 申请登录二维码 */
export async function createQrCode(): Promise<QrCodeInfo> {
  const res = await request.request<QrGenerateResponse>(
    'GET',
    `${PASSPORT}/x/passport-login/web/qrcode/generate`,
    null,
    { headers: HEADERS, rejectUnauthorized: false },
    false
  );

  const data = res.data;
  if (data?.code !== 0 || !data.data?.url || !data.data?.qrcode_key) {
    throw new Error(data?.message || t('account.error.qrCodeFailed', getLang()));
  }

  return { url: data.data.url, key: data.data.qrcode_key };
}

/** 轮询扫码结果；登录成功时返回解析出的 Cookie */
export async function pollQrCode(key: string): Promise<QrPollResult> {
  const url = `${PASSPORT}/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(key)}`;
  const res = await request.request<QrPollResponse>('GET', url, null, { headers: HEADERS, rejectUnauthorized: false }, false);

  const data = res.data;
  if (data?.code !== 0 || !data.data) {
    return { status: 'error', message: data?.message || t('account.error.qrPollFailed', getLang()), cookies: [] };
  }

  const status = toQrLoginStatus(Number(data.data.code));
  const message = data.data.message || undefined;
  if (status !== 'success') return { status, message, cookies: [] };

  const setCookie = res.response?.headers?.['set-cookie'];
  const cookies = parseSetCookieHeader(Array.isArray(setCookie) ? setCookie : setCookie ? [String(setCookie)] : []);
  if (!cookies.length) {
    logger.warn('[bilibili]扫码登录成功但未取到 Set-Cookie');
    return { status: 'error', message: t('account.error.qrLoginNoCookie', getLang()), cookies: [] };
  }

  return { status: 'success', message, cookies };
}
