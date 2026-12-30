import type { Express } from 'express';
import { AUDIO_FORMATS, QUALITY_OPTIONS, VIDEO_FORMATS } from '../../lib/converter.js';
import { t } from '../../lib/i18n.js';
import { getLangFromRequest } from '../app.js';
import type { ConversionManager } from '../conversion-manager.js';

export interface ConversionRouterOptions {
  conversionManager: ConversionManager;
}

/**
 * 格式转换：任务 CRUD、开始/取消、可用格式。
 *
 * 与下载路由分开注册，两者生命周期独立。
 */
export function registerConversionRouters(app: Express, options: ConversionRouterOptions) {
  const { conversionManager } = options;

  app.get('/api/conversions', (_req, res) => {
    res.json({ code: 0, data: conversionManager.list() });
  });

  app.get('/api/conversions/options', (_req, res) => {
    res.json({
      code: 0,
      data: {
        videoFormats: VIDEO_FORMATS,
        audioFormats: AUDIO_FORMATS,
        qualities: QUALITY_OPTIONS,
      },
    });
  });

  app.get('/api/conversions/:id', (req, res) => {
    const task = conversionManager.get(req.params.id);
    if (!task) {
      res.status(404).json({ code: 1, message: t('api.error.notFound', getLangFromRequest(req)) });
      return;
    }
    res.json({ code: 0, data: task });
  });

  app.post('/api/conversions', (req, res) => {
    const lang = getLangFromRequest(req);
    const { inputPath, format, quality } = (req.body || {}) as { inputPath?: string; format?: string; quality?: string };
    try {
      const task = conversionManager.create({ inputPath: String(inputPath || ''), format: String(format || ''), quality });
      res.json({ code: 0, data: task });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message || t('api.error.invalidUrl', lang) });
    }
  });

  app.post('/api/conversions/:id/start', (req, res) => {
    try {
      res.json({ code: 0, data: conversionManager.start(req.params.id) });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.post('/api/conversions/:id/cancel', (req, res) => {
    try {
      res.json({ code: 0, data: conversionManager.cancel(req.params.id) });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.delete('/api/conversions/:id', (req, res) => {
    conversionManager.remove(req.params.id);
    res.json({ code: 0 });
  });
}
