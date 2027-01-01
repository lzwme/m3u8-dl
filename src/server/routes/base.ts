import type { Express } from 'express';
import { GH_PROXY_MIRRORS } from '../../lib/github-mirror.js';
import { t } from '../../lib/i18n.js';
import { logger } from '../../lib/utils.js';
import type { DiagnosticBundle, SiteRulesResponse } from '../../types/contract.js';
import type { M3u8DLOptions } from '../../types/m3u8.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';
import { redactServerConfig, SENSITIVE_CONFIG_KEYS } from '../diagnostics.js';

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
  /** 生成脱敏后的诊断包（环境、配置、工具、任务、账号概要、最近日志） */
  getDiagnostics?: () => Promise<DiagnosticBundle>;
  /** 获取站点规则包；`refresh` 为真时忽略缓存重新拉取远程规则 */
  getSiteRules?: (refresh: boolean) => Promise<SiteRulesResponse>;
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
      for (const key of SENSITIVE_CONFIG_KEYS) {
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
    const { data, hasValue } = redactServerConfig(cfg);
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
   * 站点规则包：按站点定制的标题提取与媒体识别规则。
   *
   * 油猴脚本启动时拉取并缓存，规则更新无需重新发布脚本；`?refresh=1` 强制刷新。
   */
  app.get('/api/site-rules', async (req, res) => {
    if (!options.getSiteRules) {
      res.json({
        code: 0,
        data: { ruleset: { version: 0, rules: [] }, source: 'builtin' } satisfies SiteRulesResponse,
      });
      return;
    }
    try {
      const refresh = ['1', 'true', 'yes'].includes(String(req.query.refresh || '').toLowerCase());
      const data = await options.getSiteRules(refresh);
      res.json({ code: 0, data });
    } catch (error) {
      const lang = getLangFromRequest(req);
      logger.error('[site-rules]', (error as Error)?.message || error);
      res.status(500).json({ code: 1, message: t('api.error.unknown', lang) });
    }
  });

  /**
   * 一键导出诊断包。
   *
   * 汇总脱敏后的配置、环境信息、工具状态、任务快照、账号概要与最近日志，
   * 用于用户反馈问题时直接附带，避免手工收集且不会泄露 Cookie/Token。
   */
  app.get('/api/diagnostics', async (req, res) => {
    const lang = getLangFromRequest(req);
    if (!options.getDiagnostics) {
      res.status(503).json({ code: 1, message: t('api.error.diagnosticsUnavailable', lang) });
      return;
    }
    try {
      const bundle = await options.getDiagnostics();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      res.setHeader('content-disposition', `attachment; filename="m3u8-dl-diagnostics-${stamp}.json"`);
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.send(JSON.stringify(bundle, null, 2));
    } catch (error) {
      logger.error('[diagnostics]', (error as Error)?.message || error);
      res.status(500).json({ code: 1, message: t('api.error.unknown', lang) });
    }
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
