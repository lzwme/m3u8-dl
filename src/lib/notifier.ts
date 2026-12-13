import type { OutgoingHttpHeaders } from 'node:http';
import type { ServerConfig } from '../types/contract.js';
import { getLang, t } from './i18n.js';
import { isOkStatus, request } from './utils.js';

export type NotificationConfig = Pick<
  ServerConfig,
  'notifyType' | 'notifyEvents' | 'notifyWebhookUrl' | 'notifyBarkUrl' | 'notifyTelegramToken' | 'notifyTelegramChatId'
>;

export interface NotificationPayload {
  event: 'test' | 'success' | 'error';
  title: string;
  message: string;
  url?: string;
  localVideo?: string;
  error?: string;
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

  throw new Error(t('notifier.typeRequired', lang));
}
