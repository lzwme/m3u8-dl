/**
 * 与 WebUI 服务端的直接通信（GM_xmlhttpRequest，绕过页面 CORS）。
 *
 * POST 直传模式下，抓到的链接直接入队，不再打开新标签页，也不再让请求头进入 URL。
 */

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
      onerror: () => reject(new Error('无法连接 WebUI，请检查设置中的地址')),
      ontimeout: () => reject(new Error('WebUI 请求超时')),
    });
  });
}

function parsePayload(text: string): { code?: number; message?: string; results?: SubmitResultEntry[] } {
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
      return { ok: false, status: 401, message: 'WebUI 需要访问密码，请在设置中填写 token', results: [] };
    }
    const payload = parsePayload(response.text);
    if (response.status >= 400 || payload.code !== 0) {
      return {
        ok: false,
        status: response.status,
        message: payload.message || `提交失败（HTTP ${response.status}）`,
        results: payload.results || [],
      };
    }
    return {
      ok: true,
      status: response.status,
      message: payload.message || '已加入下载队列',
      results: payload.results || [],
    };
  } catch (error) {
    return { ok: false, status: 0, message: (error as Error).message || '提交失败', results: [] };
  }
}

/** 检查 WebUI 地址与 token 是否可用（设置页「测试连接」使用） */
export async function checkWebuiConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await requestJson('GET', `${getWebuiUrl()}/api/config`);
    if (response.status === 401) return { ok: false, message: '地址可达，但 WebUI 需要访问密码，请在设置中填写 token' };
    if (response.status >= 400) return { ok: false, message: `WebUI 返回异常（HTTP ${response.status}）` };
    const payload = parsePayload(response.text);
    if (payload.code !== 0) return { ok: false, message: payload.message || 'WebUI 响应格式异常' };
    return { ok: true, message: '连接成功' };
  } catch (error) {
    return { ok: false, message: (error as Error).message || '连接失败' };
  }
}
