import { t } from './i18n';

/**
 * 站点 Cookie 读取。
 *
 * 优先使用 `GM_cookie`（可读取 HttpOnly Cookie），不可用或未获授权时降级为 `document.cookie`。
 * 兼容不同用户脚本管理器与版本的调用形态（函数式 / 对象方法 + 回调 / Promise），
 * 参考 https://github.com/lzwme/violentmonkey-scripts 的 cookie-storage-inspector 实现。
 */

/** 读取到的 Cookie，字段与 WebUI 账号库的结构化 Cookie 对齐 */
export interface CapturedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  /** 过期时间（秒级时间戳）；0 表示会话 Cookie */
  expires: number;
}

export interface ReadCookiesResult {
  cookies: CapturedCookie[];
  /** `gm`：来自 GM_cookie（可能含 HttpOnly）；`document`：降级为 document.cookie */
  source: 'gm' | 'document';
  /** GM_cookie 不可用或调用失败的原因，用于提示用户 */
  error?: string;
  /** 读取到的 HttpOnly Cookie 数量；为 0 时提示可能未开启扩展权限 */
  httpOnlyCount: number;
}

/** GM_cookie 的运行时形态（不同管理器/版本差异较大，这里只声明用到的方法） */
interface CookieApi {
  list?: (details: Record<string, unknown>, callback?: (cookies: unknown, error?: unknown) => void) => unknown;
  (action: string, details: Record<string, unknown>, callback?: (cookies: unknown, error?: unknown) => void): unknown;
}

interface RawCookie {
  name?: string;
  value?: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expirationDate?: number;
}

/** 取可用的 Cookie API：兼容 `GM_cookie` 与 `GM.cookie` */
function getCookieApi(): CookieApi | null {
  const scope = globalThis as unknown as { GM_cookie?: CookieApi; GM?: { cookie?: CookieApi } };
  if (typeof scope.GM_cookie !== 'undefined' && scope.GM_cookie) return scope.GM_cookie;
  if (scope.GM?.cookie) return scope.GM.cookie;
  return null;
}

/** 统一 callback / Promise / 函数式三种调用形态，并加超时保护 */
function gmCookieList(api: CookieApi, details: Record<string, unknown>, timeout = 6000): Promise<RawCookie[]> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const ok = (list: unknown) => {
      if (settled) return;
      const cookies = Array.isArray(list) ? list : (list as { cookies?: unknown })?.cookies;
      if (!Array.isArray(cookies)) return;
      settled = true;
      resolve(cookies as RawCookie[]);
    };

    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error || t('cookies.unknownError'))));
    };

    const onCallback = (list: unknown, error?: unknown) => (error ? fail(error) : ok(list));
    const bindPromise = (result: unknown) => {
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        (result as Promise<unknown>).then(ok, fail);
      }
    };

    try {
      const objectApi = api as { list?: (details: Record<string, unknown>, callback?: unknown) => unknown };
      if (typeof api === 'function') bindPromise(api('list', details, onCallback));
      else if (typeof objectApi.list === 'function') bindPromise(objectApi.list(details, onCallback));
      else fail(t('cookies.apiUnavailable'));
    } catch (error) {
      fail(error);
    }

    setTimeout(() => fail(t('cookies.timeout')), timeout);
  });
}

function normalizeCookie(raw: RawCookie): CapturedCookie {
  return {
    name: String(raw.name || ''),
    value: raw.value == null ? '' : String(raw.value),
    domain: String(raw.domain || ''),
    path: raw.path || '/',
    secure: Boolean(raw.secure),
    httpOnly: Boolean(raw.httpOnly),
    expires: Number(raw.expirationDate) > 0 ? Math.floor(Number(raw.expirationDate)) : 0,
  };
}

/** Cookie 域是否属于目标站点（含子域） */
export function belongsToSite(cookieDomain: string, siteDomain: string): boolean {
  const domain = String(cookieDomain || '')
    .replace(/^\./, '')
    .toLowerCase();
  const site = String(siteDomain || '')
    .replace(/^\./, '')
    .toLowerCase();
  if (!domain || !site) return false;
  // 与服务端 credentials.domainMatches 保持一致：只允许 cookie 域等于站点或其子域，
  // 禁止父域匹配（如站点 bilibili.com 不应接受 domain=com 的 Cookie）
  return domain === site || domain.endsWith(`.${site}`);
}

function parseDocumentCookie(): CapturedCookie[] {
  return document.cookie
    .split(';')
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => {
      const index = item.indexOf('=');
      return {
        name: index < 0 ? item : item.slice(0, index),
        value: index < 0 ? '' : item.slice(index + 1),
        domain: location.hostname,
        path: '/',
        secure: location.protocol === 'https:',
        httpOnly: false,
        expires: 0,
      };
    });
}

/**
 * 读取属于目标站点的 Cookie。
 *
 * 依次尝试 `{ url }` → `{ domain }` → `{}`，任何一次成功即返回；
 * 全部失败或 API 不可用时降级为 `document.cookie`（此时拿不到 HttpOnly Cookie）。
 * 结果只保留目标站点域的 Cookie，避免把其它站点的登录态一并提交。
 */
export async function readSiteCookies(siteDomain: string): Promise<ReadCookiesResult> {
  const api = getCookieApi();
  let error = '';

  if (api) {
    const attempts: Record<string, unknown>[] = [{ url: location.href }, { domain: location.hostname }, {}];

    for (const details of attempts) {
      try {
        const list = await gmCookieList(api, details);
        const cookies = list.map(normalizeCookie).filter(item => item.name && belongsToSite(item.domain, siteDomain));
        if (cookies.length) {
          return { cookies, source: 'gm', httpOnlyCount: cookies.filter(item => item.httpOnly).length };
        }
        error = t('cookies.noSiteCookie');
      } catch (e) {
        error = (e as Error)?.message || String(e);
      }
    }
  } else {
    error = t('cookies.gmUnavailable');
  }

  const cookies = parseDocumentCookie().filter(item => belongsToSite(item.domain, siteDomain));
  return { cookies, source: 'document', error, httpOnlyCount: 0 };
}
