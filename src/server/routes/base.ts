import type { Express } from 'express';
import { t } from '../../lib/i18n.js';
import { headersToText, logger } from '../../lib/utils.js';
import type { M3u8DLOptions } from '../../types/m3u8.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';

export interface BaseRouterOptions {
  cfg: ServerRuntimeConfig;
  saveConfig: (config: M3u8DLOptions & { cacheRetentionDays?: number }) => Promise<void>;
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
      const config = req.body as M3u8DLOptions & { cacheRetentionDays?: number };
      // 必须等待保存完成，否则保存失败（如 ffmpeg 路径不存在）时前端仍会收到成功提示
      await saveConfig(config);
      res.json({ message: t('api.success.configUpdated', lang), code: 0 });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t('api.error.configSaveFailed', lang);
      logger.error('[saveConfig]', errorMessage);
      res.status(400).json({ message: errorMessage, code: 1 });
    }
  });

  app.get('/api/config', (_req, res) => {
    res.json({ code: 0, data: { ...cfg.dlOptions, ...cfg.webOptions, headers: headersToText(cfg.dlOptions.headers) } });
  });
}
