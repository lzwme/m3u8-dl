import { promises as fsPromises } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { Express } from 'express';
import { AUDIO_FORMATS, QUALITY_OPTIONS, VIDEO_FORMATS } from '../../lib/converter.js';
import { t } from '../../lib/i18n.js';
import { isWithinRoot } from '../../lib/safe-path.js';
import { logger } from '../../lib/utils.js';
import { getLangFromRequest } from '../app.js';
import type { ConversionManager } from '../conversion-manager.js';

export interface ConversionRouterOptions {
  conversionManager: ConversionManager;
  /** 允许浏览的根目录（下载目录与缓存目录） */
  getAllowedRoots: () => string[];
}

/** 转换中心只关心这些扩展名，目录浏览时过滤掉其它文件 */
const MEDIA_EXTENSIONS = new Set([
  '.mp4',
  '.mkv',
  '.webm',
  '.mov',
  '.avi',
  '.ts',
  '.m4v',
  '.flv',
  '.mp3',
  '.aac',
  '.flac',
  '.wav',
  '.m4a',
  '.ogg',
]);

/**
 * 浏览允许目录内的子目录与媒体文件。
 *
 * 只读、只列不传内容，且严格限制在 saveDir / cacheDir 内。
 * 传入 `selectedRoot` 时必须精确命中 allowedRoots 之一，否则返回 undefined（不回退到其它根目录）。
 */
export async function listConversionSources(roots: string[], relativeDir: string, selectedRoot = '') {
  const allowed = roots.filter(Boolean).map(root => resolve(root));
  let candidates = allowed;
  if (selectedRoot) {
    const wanted = resolve(selectedRoot);
    candidates = allowed.filter(root => root === wanted);
    if (!candidates.length) return undefined;
  }

  for (const root of candidates) {
    const target = relativeDir ? resolve(root, relativeDir) : root;
    if (!isWithinRoot(root, target)) continue;
    try {
      const entries = await fsPromises.readdir(target, { withFileTypes: true });
      const dirs: string[] = [];
      const files: string[] = [];
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        if (entry.isDirectory()) {
          dirs.push(entry.name);
          continue;
        }
        if (entry.isFile() && MEDIA_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
          files.push(entry.name);
        }
      }
      return {
        root,
        roots: allowed,
        relativeDir: relativeDir || '',
        dirs: dirs.sort((a, b) => a.localeCompare(b)),
        files: files.sort((a, b) => a.localeCompare(b)),
      };
    } catch (error) {
      logger.warn('[conversion] 浏览目录失败:', target, (error as Error)?.message || error);
    }
  }
  return undefined;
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

  /**
   * 浏览可转换的输入文件。
   *
   * `dir` 是相对路径（空串表示根）。只返回目录名与媒体文件名，
   * 不返回绝对路径以外的任何内容，也不读取文件内容。
   */
  app.get('/api/conversions/sources', async (req, res) => {
    const lang = getLangFromRequest(req);
    const query = req.query as { dir?: string; root?: string };
    const dir = String(query.dir || '').trim();
    const root = String(query.root || '').trim();
    // 拒绝穿越与绝对子路径：允许的根目录内才继续
    if (dir.split(/[\\/]/).some(segment => segment === '..') || dir.startsWith('/') || dir.startsWith('\\') || /^[a-zA-Z]:/.test(dir)) {
      res.status(400).json({ code: 1, message: t('api.error.invalidUrl', lang) });
      return;
    }
    const result = await listConversionSources(options.getAllowedRoots(), dir, root);
    if (!result) {
      res.status(404).json({ code: 1, message: t('api.error.notFound', lang) });
      return;
    }
    res.json({ code: 0, data: result });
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
