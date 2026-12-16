import type { Express } from 'express';
import { getFfmpegVersion, getLatestFfmpegRelease } from '../../lib/ffmpeg-manager.js';
import { t } from '../../lib/i18n.js';
import { checkFileExists } from '../../lib/utils.js';
import { getLangFromRequest } from '../app.js';
import { type FfmpegManager, isCommandName } from '../ffmpeg-manager.js';

export interface FfmpegRouterOptions {
  ffmpegManager: FfmpegManager;
}

/** ffmpeg 按需安装：状态、下载源、版本、路径校验、下载与取消 */
export function registerFfmpegRouters(app: Express, options: FfmpegRouterOptions) {
  const { ffmpegManager } = options;

  app.get('/api/ffmpeg/status', (_req, res) => {
    res.json({ code: 0, data: ffmpegManager.status });
  });

  app.get('/api/ffmpeg/sources', (_req, res) => {
    res.json({ code: 0, data: ffmpegManager.sources });
  });

  app.get('/api/ffmpeg/latest', async (_req, res) => {
    res.json({ code: 0, data: await getLatestFfmpegRelease() });
  });

  app.post('/api/ffmpeg/check', async (req, res) => {
    const lang = getLangFromRequest(req);
    const filepath = String((req.body as { path?: string })?.path || '').trim();
    if (!filepath) {
      res.json({ code: 0, data: ffmpegManager.status });
      return;
    }
    // 允许填写 `ffmpeg` 这类系统命令名（无路径分隔符），否则只校验实际文件
    if (!isCommandName(filepath) && !(await checkFileExists(filepath))) {
      res.status(400).json({ code: 1, message: t('api.error.ffmpegPathInvalid', lang) });
      return;
    }
    ffmpegManager.invalidateCache();
    const version = getFfmpegVersion(filepath);
    if (!version) {
      res.status(400).json({ code: 1, message: t('api.error.ffmpegPathInvalid', lang) });
      return;
    }
    res.json({ code: 0, data: { ...ffmpegManager.status, available: true, version, path: filepath, source: 'configured' } });
  });

  app.post('/api/ffmpeg/download', async (req, res) => {
    const lang = getLangFromRequest(req);
    if (ffmpegManager.isDownloading) {
      res.status(400).json({ code: 1, message: t('api.error.ffmpegBusy', lang) });
      return;
    }

    const body = req.body as { sourceId?: string; url?: string; release?: string };
    try {
      // 下载在后台进行，立即返回；进度与结果经 WebSocket 广播
      ffmpegManager.startDownload(body, lang);
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
      return;
    }
    res.json({ code: 0, message: t('api.success.ffmpegDownloadStarted', lang) });
  });

  app.post('/api/ffmpeg/cancel', (_req, res) => {
    ffmpegManager.cancel();
    res.json({ code: 0 });
  });
}
