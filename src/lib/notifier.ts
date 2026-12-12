import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { ServerConfig } from '../types/contract.js';
import { isOkStatus } from './utils.js';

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

async function requestNotification(url: string, method: 'GET' | 'POST', body?: Record<string, unknown>) {
  const target = new URL(url);
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('通知地址仅支持 HTTP/HTTPS');

  const content = body ? JSON.stringify(body) : '';
  await new Promise<void>((resolve, reject) => {
    const request = (target.protocol === 'https:' ? httpsRequest : httpRequest)(
      target,
      {
        method,
        timeout: 10_000,
        headers: content ? { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(content) } : undefined,
      },
      response => {
        const chunks: Buffer[] = [];
        response.on('data', chunk => {
          if (chunks.reduce((size, item) => size + item.length, 0) < 4096) chunks.push(Buffer.from(chunk));
        });
        response.on('end', () => {
          if (isOkStatus(response.statusCode)) resolve();
          else reject(new Error(`通知请求失败 [${response.statusCode}] ${Buffer.concat(chunks).toString('utf8').slice(0, 300)}`));
        });
      }
    );
    request.on('timeout', () => request.destroy(new Error('通知请求超时')));
    request.on('error', reject);
    if (content) request.write(content);
    request.end();
  });
}

/** 发送任务通知。调用方负责按 notifyEvents 过滤成功/失败事件。 */
export async function sendNotification(config: NotificationConfig, payload: NotificationPayload) {
  const body = { ...payload, timestamp: Date.now() };
  const text = `${payload.title}\n${payload.message}`;

  if (config.notifyType === 'webhook') {
    if (!config.notifyWebhookUrl?.trim()) throw new Error('请填写 Webhook 地址');
    await requestNotification(config.notifyWebhookUrl.trim(), 'POST', body);
    return;
  }

  if (config.notifyType === 'bark') {
    if (!config.notifyBarkUrl?.trim()) throw new Error('请填写 Bark 地址');
    const url = `${config.notifyBarkUrl.trim().replace(/\/$/, '')}/${encodeURIComponent(payload.title)}/${encodeURIComponent(
      payload.message
    )}?group=m3u8-dl`;
    await requestNotification(url, 'GET');
    return;
  }

  if (config.notifyType === 'telegram') {
    if (!config.notifyTelegramToken?.trim() || !config.notifyTelegramChatId?.trim()) {
      throw new Error('请填写 Telegram Bot Token 和 Chat ID');
    }
    await requestNotification(`https://api.telegram.org/bot${config.notifyTelegramToken.trim()}/sendMessage`, 'POST', {
      chat_id: config.notifyTelegramChatId.trim(),
      text,
      disable_web_page_preview: true,
    });
    return;
  }

  throw new Error('请先选择通知渠道');
}
