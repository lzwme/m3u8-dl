import type { OutgoingHttpHeaders } from 'node:http';
import type { ServerConfig } from '../types/contract.js';
import { getLang, t } from './i18n.js';
import { isOkStatus, request } from './utils.js';

export type NotificationConfig = Pick<
  ServerConfig,
  | 'notifyType'
  | 'notifyEvents'
  | 'notifyWebhookUrl'
  | 'notifyBarkUrl'
  | 'notifyTelegramToken'
  | 'notifyTelegramChatId'
  | 'notifyFeishuUrl'
  | 'notifyWecomUrl'
>;

/** 通知级别：决定渠道卡片颜色，也用于「每日汇总」判断是否即时发送 */
export type NotificationLevel = 'info' | 'warning' | 'error';

export interface NotificationPayload {
  event: 'test' | 'success' | 'error' | 'digest';
  title: string;
  message: string;
  url?: string;
  localVideo?: string;
  error?: string;
  level?: NotificationLevel;
}

/**
 * 发送通知请求。
 *
 * 复用 `utils.ts` 的统一请求封装，从而沿用仓库既有的重定向、超时与代理行为，
 * 不在此处另行实现 HTTP 客户端。
 */
async function requestNotification(url: string, method: 'GET' | 'POST', body?: Record<string, unknown>) {
  const lang = getLang();
  const target = new URL(url);
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error(t('notifier.urlSchemeUnsupported', lang));

  const headers: OutgoingHttpHeaders = body ? { 'content-type': 'application/json; charset=utf-8' } : {};

  let response: Awaited<ReturnType<typeof request.request<string>>>;
  try {
    response = await request.request<string>(method, target.toString(), body, { headers, timeout: 10_000 });
  } catch (error) {
    if ((error as Error)?.message === 'timeout') throw new Error(t('notifier.requestTimeout', lang));
    throw error;
  }

  if (!isOkStatus(response.response.statusCode)) {
    throw new Error(
      t('notifier.requestFailed', lang, {
        status: response.response.statusCode,
        body: response.buffer?.toString('utf8').slice(0, 300) || '',
      })
    );
  }

  return response.buffer?.toString('utf8') || '';
}

/**
 * 校验机器人 Webhook 响应体中的业务错误码。
 *
 * 飞书与企业微信在参数或配置错误时仍可能返回 HTTP 200，
 * 需检查 JSON 中的 `code`、`errcode` 或 `StatusCode` 字段。
 */
function assertWebhookResponse(responseBody: string, lang: string) {
  if (!responseBody.trim()) return;

  let data: unknown;
  try {
    data = JSON.parse(responseBody);
  } catch {
    return;
  }
  if (!data || typeof data !== 'object') return;

  const payload = data as Record<string, unknown>;
  const rawCode = payload.errcode ?? payload.code ?? payload.StatusCode;
  if (rawCode === undefined || rawCode === null) return;

  const code = Number(rawCode);
  if (!Number.isFinite(code) || code === 0) return;

  const message = String(payload.errmsg ?? payload.msg ?? payload.StatusMessage ?? responseBody.slice(0, 300));
  throw new Error(t('notifier.responseError', lang, { message }));
}

/** 发送任务通知。调用方负责按 notifyEvents 过滤成功/失败事件。 */
export async function sendNotification(config: NotificationConfig, payload: NotificationPayload) {
  const lang = getLang();
  const body = { ...payload, timestamp: Date.now() };
  const text = `${payload.title}\n${payload.message}`;

  if (config.notifyType === 'webhook') {
    if (!config.notifyWebhookUrl?.trim()) throw new Error(t('notifier.webhookUrlRequired', lang));
    await requestNotification(config.notifyWebhookUrl.trim(), 'POST', body);
    return;
  }

  if (config.notifyType === 'bark') {
    if (!config.notifyBarkUrl?.trim()) throw new Error(t('notifier.barkUrlRequired', lang));
    const url = `${config.notifyBarkUrl.trim().replace(/\/$/, '')}/${encodeURIComponent(payload.title)}/${encodeURIComponent(
      payload.message
    )}?group=m3u8-dl`;
    await requestNotification(url, 'GET');
    return;
  }

  if (config.notifyType === 'telegram') {
    if (!config.notifyTelegramToken?.trim() || !config.notifyTelegramChatId?.trim()) {
      throw new Error(t('notifier.telegramCredentialsRequired', lang));
    }
    await requestNotification(`https://api.telegram.org/bot${config.notifyTelegramToken.trim()}/sendMessage`, 'POST', {
      chat_id: config.notifyTelegramChatId.trim(),
      text,
      disable_web_page_preview: true,
    });
    return;
  }

  if (config.notifyType === 'feishu') {
    const url = config.notifyFeishuUrl?.trim();
    if (!url) throw new Error(t('notifier.feishuUrlRequired', lang));
    const level = payload.level || (payload.event === 'error' ? 'error' : 'info');
    const template = level === 'error' ? 'red' : level === 'warning' ? 'orange' : 'green';
    const responseBody = await requestNotification(url, 'POST', {
      msg_type: 'interactive',
      card: {
        config: { wide_screen_mode: true },
        header: {
          template,
          title: { tag: 'plain_text', content: payload.title },
        },
        elements: [{ tag: 'div', text: { tag: 'lark_md', content: payload.message || payload.title } }],
      },
    });
    assertWebhookResponse(responseBody, lang);
    return;
  }

  if (config.notifyType === 'wecom') {
    const url = config.notifyWecomUrl?.trim();
    if (!url) throw new Error(t('notifier.wecomUrlRequired', lang));
    const level = payload.level || (payload.event === 'error' ? 'error' : 'info');
    const color = level === 'error' || level === 'warning' ? 'warning' : 'info';
    const content = [`### <font color="${color}">${payload.title}</font>`, payload.message].filter(Boolean).join('\n');
    const responseBody = await requestNotification(url, 'POST', {
      msgtype: 'markdown',
      markdown: { content },
    });
    assertWebhookResponse(responseBody, lang);
    return;
  }

  throw new Error(t('notifier.typeRequired', lang));
}
