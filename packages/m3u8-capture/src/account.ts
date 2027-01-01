/**
 * 把当前站点的登录态导入 WebUI 账号库。
 *
 * Cookie 只在内存中流转：读取 → 过滤到目标站点域 → POST 到用户自己配置的 WebUI，
 * 不写入页面存储，也不上传到任何第三方服务。
 */
import { ACCOUNT_SITE_IDS, ACCOUNT_SITE_META, type AccountSite as AccountSiteId } from '../../../src/shared/account-sites';
import { type CapturedCookie, readSiteCookies } from './cookies';
import { t } from './i18n';
import { getWebuiToken, getWebuiUrl } from './storage';

export interface AccountSite {
  site: AccountSiteId;
  /** 站点根域：只提交属于该域（含子域）的 Cookie */
  domain: string;
  label: string;
}

/** 支持导入登录态的站点，与服务端账号库共用同一份站点元数据 */
export const ACCOUNT_SITES: AccountSite[] = ACCOUNT_SITE_IDS.map(site => ({
  site,
  domain: ACCOUNT_SITE_META[site].rootDomain,
  label: t(ACCOUNT_SITE_META[site].labelKey),
}));

export interface ImportAccountResult {
  ok: boolean;
  message: string;
  /** Cookie 来源：`gm` 可能含 HttpOnly，`document` 为降级结果 */
  source?: 'gm' | 'document';
  httpOnlyCount?: number;
  cookieCount?: number;
  /** 权限不足或降级时的补充说明（HttpOnly 开关路径） */
  hint?: string;
}

/** 未读到 HttpOnly Cookie 时的设置指引 */
export const HTTP_ONLY_HINT = t('account.httpOnlyHint');

/** 当前页面属于哪个支持账号导入的站点 */
export function detectAccountSite(hostname: string = location.hostname): AccountSite | null {
  const host = String(hostname || '').toLowerCase();
  return ACCOUNT_SITES.find(item => host === item.domain || host.endsWith(`.${item.domain}`)) || null;
}

interface JsonResponse {
  status: number;
  text: string;
}

/** 通过 GM_xmlhttpRequest 发送 JSON（绕过页面 CORS 限制） */
function postJson(url: string, body: unknown): Promise<JsonResponse> {
  return new Promise((resolve, reject) => {
    const token = getWebuiToken();
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers.authorization = token;

    GM_xmlhttpRequest({
      method: 'POST',
      url,
      headers,
      data: JSON.stringify(body),
      timeout: 15000,
      onload: response => resolve({ status: response.status, text: response.responseText || '' }),
      onerror: () => reject(new Error(t('webui.connectFailed'))),
      ontimeout: () => reject(new Error(t('webui.timeout'))),
    });
  });
}

/**
 * 读取当前站点 Cookie 并导入 WebUI 账号库。
 *
 * 登录态是否完整取决于扩展是否放行 HttpOnly Cookie：降级或读不到 HttpOnly 时会在 `hint` 中给出设置指引。
 */
export async function importAccountToWebUI(): Promise<ImportAccountResult> {
  const target = detectAccountSite();
  if (!target) return { ok: false, message: t('account.siteUnsupported') };

  const { cookies, source, error, httpOnlyCount } = await readSiteCookies(target.domain);
  if (!cookies.length) {
    return {
      ok: false,
      message: t('account.noCookie', { site: target.label, error: error ? ` (${error})` : '' }),
      source,
      cookieCount: 0,
      hint: source === 'document' ? HTTP_ONLY_HINT : undefined,
    };
  }

  let response: JsonResponse;
  try {
    response = await postJson(`${getWebuiUrl()}/api/accounts`, { site: target.site, cookies: cookies as CapturedCookie[] });
  } catch (e) {
    return {
      ok: false,
      message: (e as Error)?.message || t('account.webuiRequestFailed'),
      source,
      cookieCount: cookies.length,
      httpOnlyCount,
    };
  }

  let payload: { code?: number; message?: string; data?: { label?: string; status?: string } } = {};
  try {
    payload = JSON.parse(response.text || '{}');
  } catch {
    return { ok: false, message: t('account.badResponse', { status: response.status }), source, cookieCount: cookies.length };
  }

  if (response.status === 401) {
    return { ok: false, message: t('account.tokenRequired'), source, cookieCount: cookies.length, httpOnlyCount };
  }

  if (payload.code !== 0 || !payload.data) {
    return {
      ok: false,
      message: payload.message || t('account.importFailedWithStatus', { status: response.status }),
      source,
      cookieCount: cookies.length,
      httpOnlyCount,
    };
  }

  const incomplete = source === 'document' || httpOnlyCount === 0;
  return {
    ok: true,
    message: t('account.importedMessage', { label: payload.data.label || target.label, count: cookies.length }),
    source,
    cookieCount: cookies.length,
    httpOnlyCount,
    hint: incomplete ? t('account.incompleteHint', { hint: HTTP_ONLY_HINT }) : undefined,
  };
}
