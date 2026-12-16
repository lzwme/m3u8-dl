import type { Express } from 'express';
import type { CollectionSearchSiteTarget } from '../../lib/collection-search.js';
import { getCollectionDetail, normalizeCollectionApiInput, searchCollectionSites } from '../../lib/collection-search.js';
import { t } from '../../lib/i18n.js';
import { sendNotification } from '../../lib/notifier.js';
import { logger } from '../../lib/utils.js';
import { getYtDlpVersion, resolveYtDlpExecutable } from '../../video-parser/parsers/ytdlp-parser.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';
import type { SearchApiManager } from '../search-api-manager.js';

export interface SearchRouterOptions {
  cfg: ServerRuntimeConfig;
  searchApiManager: SearchApiManager;
}

/** 采集站搜索、通知测试与 yt-dlp 状态 */
export function registerSearchRouters(app: Express, options: SearchRouterOptions) {
  const { cfg, searchApiManager } = options;

  app.post('/api/notify/test', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      await sendNotification(cfg.webOptions, {
        event: 'test',
        title: `[m3u8-dl] ${t('download.status.notificationTest', lang)}`,
        message: t('download.status.notificationConfigured', lang),
      });
      res.json({ code: 0, message: t('api.success.notificationSent', lang) });
    } catch (error) {
      logger.error('[notification:test]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.get('/api/search/apis', (_req, res) => {
    res.json({ code: 0, data: searchApiManager.list() });
  });

  app.post('/api/search/apis/probe', async (req, res) => {
    try {
      const input = req.body?.url ?? req.body?.api ?? req.body?.domain ?? '';
      const data = await searchApiManager.probe(String(input));
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[search-api:probe]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.post('/api/search/apis', (req, res) => {
    try {
      const data = searchApiManager.add(req.body || {});
      res.json({ code: 0, data });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.patch('/api/search/apis/:id', (req, res) => {
    try {
      const data = searchApiManager.update(req.params.id, req.body || {});
      res.json({ code: 0, data });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.delete('/api/search/apis/:id', (req, res) => {
    const lang = getLangFromRequest(req);
    const removed = searchApiManager.remove(req.params.id);
    if (!removed) {
      res.status(404).json({ code: 1, message: t('search.siteNotFound', lang) });
      return;
    }
    res.json({ code: 0, data: { id: req.params.id } });
  });

  app.post('/api/search', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const keyword = String(req.body?.keyword || '');
      const apiIds: string[] = Array.isArray(req.body?.apiIds) ? req.body.apiIds.map(String) : [];
      let sites: CollectionSearchSiteTarget[] = [];

      if (apiIds.length) {
        sites = apiIds.flatMap(id => {
          const site = searchApiManager.get(id);
          return site ? [site] : [];
        });
        if (!sites.length) {
          res.status(400).json({ code: 1, message: t('search.siteNotFound', lang) });
          return;
        }
      } else if (req.body?.api) {
        const api = normalizeCollectionApiInput(String(req.body.api));
        sites = [{ name: new URL(api).hostname.replace(/^www\./i, ''), api }];
      } else {
        sites = searchApiManager.list().filter(site => site.enabled);
      }

      if (!sites.length) {
        res.status(400).json({ code: 1, message: t('search.noSites', lang) });
        return;
      }

      const data = await searchCollectionSites(sites, keyword);
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[collection:search]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.post('/api/search/detail', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const { apiId, api, id } = req.body || {};
      let siteApi = api;
      if (apiId) {
        const site = searchApiManager.get(String(apiId));
        if (!site) {
          res.status(400).json({ code: 1, message: t('search.siteNotFound', lang) });
          return;
        }
        siteApi = site.api;
      }
      if (!siteApi) {
        res.status(400).json({ code: 1, message: t('search.apiUrlInvalid', lang) });
        return;
      }
      const data = await getCollectionDetail(String(siteApi), id);
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[collection:detail]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  app.get('/api/ytdlp/status', async (_req, res) => {
    const path = resolveYtDlpExecutable(cfg.dlOptions.ytDlpPath);
    try {
      const version = await getYtDlpVersion(path);
      res.json({ code: 0, data: { available: true, version, path } });
    } catch {
      res.json({ code: 0, data: { available: false, version: '', path } });
    }
  });
}
