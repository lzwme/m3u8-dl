/**
 * 与 WebUI 服务端的直接通信（GM_xmlhttpRequest，绕过页面 CORS）。
 *
 * POST 直传模式下，抓到的链接直接入队，不再打开新标签页，也不再让请求头进入 URL。
 */

import { t } from './i18n';
import { getCaptureHeaders, getWebuiToken, getWebuiUrl } from './storage';
import { buildSubmitItems, type SubmitItem } from './submit-payload';
import type { LinkData } from './types';

export type { SubmitItem };

export interface SubmitResultEntry {
  url: string;
  ok: boolean;
  count?: number;
  duplicate?: boolean;
  error?: string;
}

export interface SubmitResponse {
  ok: boolean;
  status: number;
  message: string;
  results: SubmitResultEntry[];
}

interface JsonResponse {
  status: number;
  text: string;
}

function requestJson(method: 'GET' | 'POST', url: string, body?: unknown): Promise<JsonResponse> {
  return new Promise((resolve, reject) => {
    const token = getWebuiToken();
    const headers: Record<string, string> = {};
    if (token) headers.authorization = token;
    if (body) headers['content-type'] = 'application/json';

    GM_xmlhttpRequest({
      method,
      url,
      headers,
      data: body ? JSON.stringify(body) : undefined,
      timeout: 20000,
      onload: response => resolve({ status: response.status, text: response.responseText || '' }),
      onerror: () => reject(new Error(t('webui.connectFailed'))),
      ontimeout: () => reject(new Error(t('webui.timeout'))),
    });
  });
}

function parsePayload(text: string): { code?: number; message?: string; results?: SubmitResultEntry[]; data?: unknown } {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
}

/** 通过 POST /api/download 静默入队；返回逐项结果以便就地展示与重试失败项 */
export async function postDownloadList(items: LinkData[]): Promise<SubmitResponse> {
  try {
    const list = buildSubmitItems(items, { captureHeaders: getCaptureHeaders(), referer: window.location.href });
    const response = await requestJson('POST', `${getWebuiUrl()}/api/download`, { list });
    if (response.status === 401) {
      return { ok: false, status: 401, message: t('webui.tokenRequired'), results: [] };
    }
    const payload = parsePayload(response.text);
    if (response.status >= 400 || payload.code !== 0) {
      return {
        ok: false,
        status: response.status,
        message: payload.message || t('webui.submitFailed', { status: response.status }),
        results: payload.results || [],
      };
    }
    return {
      ok: true,
      status: response.status,
      message: payload.message || t('webui.submitted'),
      results: payload.results || [],
    };
  } catch (error) {
    return { ok: false, status: 0, message: (error as Error).message || t('webui.genericSubmitFailed'), results: [] };
  }
}

/** 从 WebUI 拉取站点规则包（`GET /api/site-rules`） */
export async function fetchSiteRulesFromWebui(): Promise<{ ok: boolean; ruleset?: unknown; error?: string }> {
  try {
    const response = await requestJson('GET', `${getWebuiUrl()}/api/site-rules`);
    if (response.status >= 400) return { ok: false, error: `HTTP ${response.status}` };
    const payload = parsePayload(response.text);
    if (payload.code !== 0) return { ok: false, error: payload.message || 'bad response' };
    const data = (payload.data || {}) as { ruleset?: unknown };
    return { ok: true, ruleset: data.ruleset };
  } catch (error) {
    return { ok: false, error: (error as Error)?.message || 'request failed' };
  }
}

/** 检查 WebUI 地址与 token 是否可用（设置页「测试连接」使用） */
export async function checkWebuiConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await requestJson('GET', `${getWebuiUrl()}/api/config`);
    if (response.status === 401) return { ok: false, message: t('webui.tokenPartial') };
    if (response.status >= 400) return { ok: false, message: t('webui.httpError', { status: response.status }) };
    const payload = parsePayload(response.text);
    if (payload.code !== 0) return { ok: false, message: payload.message || t('webui.badResponse') };
    return { ok: true, message: t('webui.connected') };
  } catch (error) {
    return { ok: false, message: (error as Error).message || t('webui.connectError') };
  }
}
