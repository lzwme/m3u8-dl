import type { Express } from 'express';
import { t } from '../../lib/i18n.js';
import { getLangFromRequest } from '../app.js';
import type { YtDlpManager } from '../ytdlp-manager.js';

export interface YtDlpRouterOptions {
  ytDlpManager: YtDlpManager;
}

/**
 * yt-dlp 按需安装：状态、下载源、版本、路径校验、下载与取消。
 *
 * 与 /api/ffmpeg/* 结构对齐，便于前端复用同一套交互。
 */
export function registerYtDlpRouters(app: Express, options: YtDlpRouterOptions) {
  const { ytDlpManager } = options;

  // 首次请求会探测一次版本（yt-dlp 启动需数秒），之后走缓存
  app.get('/api/ytdlp/status', async (_req, res) => {
    res.json({ code: 0, data: await ytDlpManager.fetchStatus() });
  });

  /** 重新探测（例如用户手动把 yt-dlp 放进托管目录后刷新） */
  app.post('/api/ytdlp/check', async (req, res) => {
    const lang = getLangFromRequest(req);
    const body = (req.body || {}) as { path?: string };
    const filepath = String(body.path || '').trim();
    // 传了路径就校验它是否可用；否则只刷新托管/系统探测结果
    if (filepath && !ytDlpManager.validatePath(filepath)) {
      res.status(400).json({ code: 1, message: t('api.error.ytdlpPathInvalid', lang) });
      return;
    }
    res.json({ code: 0, data: ytDlpManager.refreshStatus(lang) });
  });

  app.get('/api/ytdlp/sources', async (req, res) => {
    const requested = String((req.query as { release?: string }).release || '').trim();
    // 未指定版本时先解析真实 tag：/releases/download/latest 是无效地址
    const release = requested || (await ytDlpManager.fetchLatest());
    res.json({ code: 0, data: ytDlpManager.resolveSources(release || undefined) });
  });

  app.get('/api/ytdlp/latest', async (_req, res) => {
    const tag = await ytDlpManager.fetchLatest();
    res.json({ code: 0, data: { release: tag, online: Boolean(tag) } });
  });

  app.post('/api/ytdlp/download', async (req, res) => {
    const lang = getLangFromRequest(req);
    if (ytDlpManager.isDownloading) {
      res.status(400).json({ code: 1, message: t('api.error.ytdlpBusy', lang) });
      return;
    }
    const body = (req.body || {}) as { sourceId?: string; url?: string; release?: string };
    try {
      // 确保已有探测快照：startDownload 靠它判断「是否已安装」，避免重复下载。
      // 首次调用要 fork 一次 yt-dlp（数秒），之后走缓存。
      await ytDlpManager.ensureStatus();
      // 下载在后台进行，立即返回；进度与结果经 WebSocket 广播
      ytDlpManager.startDownload(body, lang);
      res.json({ code: 0 });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error)?.message || String(error) });
    }
  });

  app.post('/api/ytdlp/cancel', (_req, res) => {
    res.json({ code: 0, data: { cancelled: ytDlpManager.cancel() } });
  });

  app.get('/api/ytdlp/install-info', (_req, res) => {
    res.json({ code: 0, data: ytDlpManager.installInfo });
  });
}
