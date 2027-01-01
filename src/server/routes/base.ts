import type { Express } from 'express';
import { redactHeaderText } from '../../lib/credentials.js';
import { GH_PROXY_MIRRORS } from '../../lib/github-mirror.js';
import { t } from '../../lib/i18n.js';
import { headersToText, logger } from '../../lib/utils.js';
import type { M3u8DLOptions } from '../../types/m3u8.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';

export interface BaseRouterOptions {
  cfg: ServerRuntimeConfig;
  saveConfig: (config: M3u8DLOptions & { cacheRetentionDays?: number }) => Promise<void>;
  /** 当前监听地址 */
  getHost: () => string;
  /** 当前监听端口 */
  getPort?: () => number;
  /** 切换监听地址并重启 HTTP 服务；返回实际端口 */
  rebindHost: (host: string) => Promise<number>;
  /** 当前是否配置了访问密码（只用于回显布尔值） */
  getToken?: () => string | undefined;
}

/**
 * 需要脱敏的配置字段。
 *
 * 这些值一旦随 `/api/config` 明文返回，任何能访问端口的人（或一次 XSS）
 * 都能拿走 Telegram bot token、webhook 地址与 aria2 密钥。
 */
const SENSITIVE_KEYS = new Set([
  'notifyTelegramToken',
  'notifyWebhookUrl',
  'notifyBarkUrl',
  'notifyFeishuUrl',
  'notifyWecomUrl',
  'aria2Secret',
]);

/**
 * 生成用于返回给前端的配置快照：敏感字段只回显是否有值。
 *
 * 前端据此显示「已配置」而不是明文；保存时若该字段为空串则保留原值。
 * 默认请求头同样脱敏：安全头白名单之外的请求头（Cookie / Authorization / 自定义密钥）只回显占位符。
 */
function redactConfig(cfg: ServerRuntimeConfig) {
  const data: Record<string, unknown> = {
    ...cfg.dlOptions,
    ...cfg.webOptions,
    headers: redactHeaderText(headersToText(cfg.dlOptions.headers)),
  };
  const hasValue: Record<string, boolean> = {};
  for (const key of SENSITIVE_KEYS) {
    const value = data[key];
    hasValue[key] = typeof value === 'string' ? Boolean(value.trim()) : Boolean(value);
    data[key] = '';
  }
  return { data, hasValue };
}

/** 健康检查与服务端配置 */
export function registerBaseRouters(app: Express, options: BaseRouterOptions) {
  const { cfg, saveConfig } = options;

  app.get('/healthcheck', (_req, res) => {
    res.json({ message: 'ok', code: 0 });
  });

  app.post('/api/config', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const body = req.body as M3u8DLOptions & { cacheRetentionDays?: number };
      // 敏感字段传空串表示「不修改」，保留服务端已有值
      for (const key of SENSITIVE_KEYS) {
        if (key in body && !(body as Record<string, unknown>)[key]) {
          delete (body as Record<string, unknown>)[key];
        }
      }
      // 必须等待保存完成，否则保存失败（如 ffmpeg 路径不存在）时前端仍会收到成功提示
      await saveConfig(body);
      res.json({ message: t('api.success.configUpdated', lang), code: 0 });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('api.error.configSaveFailed', lang);
      logger.error('[saveConfig]', errorMessage);
      res.status(400).json({ message: errorMessage, code: 1 });
    }
  });

  /** 内置的 GitHub 加速镜像清单，供设置页以下拉形式呈现 */
  app.get('/api/github-mirrors', (_req, res) => {
    res.json({ code: 0, data: GH_PROXY_MIRRORS });
  });

  app.get('/api/config', (_req, res) => {
    const { data, hasValue } = redactConfig(cfg);
    res.json({
      code: 0,
      data: {
        ...data,
        host: options.getHost(),
        sensitiveHasValue: hasValue,
        // 只回显是否设置了访问密码，不回显明文
        tokenConfigured: Boolean(options.getToken?.()),
      },
    });
  });

  /**
   * 切换监听地址。
   *
   * 默认只监听 127.0.0.1；开启「局域网访问」时改为 0.0.0.0。
   * 变更会重启 HTTP 监听（路由与中间件不变），正在下载的任务不受影响。
   */
  app.post('/api/host', async (req, res) => {
    const lang = getLangFromRequest(req);
    const host = String((req.body as { host?: string })?.host || '').trim();
    const allowed = ['127.0.0.1', '0.0.0.0', '::1', '::'];
    if (!allowed.includes(host)) {
      res.status(400).json({ message: t('api.error.invalidHost', lang), code: 1 });
      return;
    }
    // 不能在请求处理中 await 关闭当前监听：oldServer.close() 会等待这条 HTTP 连接结束，
    // 而响应又要等它完成，形成自锁。先正常返回响应，待响应连接关闭后再异步切换。
    res.once('close', () => {
      setImmediate(() => {
        Promise.resolve(options.rebindHost(host)).catch((error: unknown) => {
          logger.error('[rebindHost]', (error as Error)?.message || error);
        });
      });
    });
    res.json({
      code: 0,
      data: { host, port: options.getPort?.() ?? 0 },
      message: t('api.success.hostUpdated', lang),
    });
  });
}
