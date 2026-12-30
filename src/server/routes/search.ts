import type { Express } from 'express';
import type { CollectionSearchSiteTarget } from '../../lib/collection-search.js';
import {
  fetchCollectionList,
  getCollectionDetail,
  normalizeCollectionApiInput,
  searchCollectionSites,
} from '../../lib/collection-search.js';
import { getM3u8Urls } from '../../lib/getM3u8Urls.js';
import { t } from '../../lib/i18n.js';
import { sendNotification } from '../../lib/notifier.js';
import { logger } from '../../lib/utils.js';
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

      const page = Math.max(1, Math.floor(Number(req.body?.page) || 1));
      const typeId = req.body?.typeId != null && String(req.body.typeId).trim() !== '' ? String(req.body.typeId) : undefined;
      const data = await searchCollectionSites(sites, keyword, { page, typeId });
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[collection:search]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  /** 单源列表浏览（非搜索分页列表 + 分类过滤），供「浏览」模式使用 */
  app.post('/api/search/list', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const { apiId, api, apiType } = req.body || {};
      let target: CollectionSearchSiteTarget | undefined;
      if (apiId) {
        const site = searchApiManager.get(String(apiId));
        if (!site) {
          res.status(400).json({ code: 1, message: t('search.siteNotFound', lang) });
          return;
        }
        target = site;
      } else if (api) {
        const url = normalizeCollectionApiInput(String(api));
        target = { name: new URL(url).hostname.replace(/^www\./i, ''), api: url, apiType: apiType === 'xml' ? 'xml' : 'json' };
      } else {
        res.status(400).json({ code: 1, message: t('search.apiUrlInvalid', lang) });
        return;
      }

      const data = await fetchCollectionList(target, {
        page: req.body?.page,
        typeId: req.body?.typeId,
        keyword: req.body?.keyword ? String(req.body.keyword) : undefined,
      });
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[collection:list]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  /** 批量解析网页播放链接为可预览/下载的 m3u8 直链（供预览非直链地址时使用） */
  app.post('/api/search/resolve', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const rawUrls: unknown[] = Array.isArray(req.body?.urls) ? req.body.urls : [];
      const urls = [...new Set(rawUrls.map(u => String(u || '').trim()).filter(Boolean))].slice(0, 20);
      if (!urls.length) {
        res.status(400).json({ code: 1, message: t('search.idRequired', lang) });
        return;
      }

      const headers = req.body?.headers ? String(req.body.headers) : cfg.dlOptions.headers;
      const results = await Promise.all(
        urls.map(async url => {
          if (!/^https?:\/\//i.test(url)) return { url, m3u8Urls: [] as string[] };
          // 本身已是 m3u8/mp4 等媒体直链时直接返回，无需再抓 HTML
          if (/\.(m3u8|mp4|mkv|flv|ts)(\?|$)/i.test(url)) return { url, m3u8Urls: [url] };
          try {
            const found = await getM3u8Urls({
              url,
              headers,
              deep: 1,
              maxUrls: 10,
              concurrency: 2,
            });
            const list = [...found.keys()];
            return { url, m3u8Urls: list.length ? list : [] };
          } catch {
            return { url, m3u8Urls: [] as string[] };
          }
        })
      );

      res.json({ code: 0, data: results });
    } catch (error) {
      logger.error('[collection:resolve]', error);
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
      data.info = {
        ...data.info,
        api_id: apiId ? String(apiId) : undefined,
        api_name: apiId ? searchApiManager.get(String(apiId))?.name : undefined,
        api_url: siteApi ? normalizeCollectionApiInput(String(siteApi)) : undefined,
      };
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[collection:detail]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  // /api/ytdlp/* 由 registerYtDlpRouters 统一提供：探测、下载源、安装与取消
}
