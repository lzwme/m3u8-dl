import type { Express } from 'express';
import type { CollectionSearchSiteTarget } from '../../lib/collection-search.js';
import {
  fetchCollectionList,
  getCollectionDetail,
  normalizeCollectionApiInput,
  searchCollectionSites,
} from '../../lib/collection-search.js';
import { resolveRequestHeaders } from '../../lib/credentials.js';
import { getM3u8Urls } from '../../lib/getM3u8Urls.js';
import { t } from '../../lib/i18n.js';
import { sendNotification } from '../../lib/notifier.js';
import { fetchRemoteConfig } from '../../lib/remote-config-import.js';
import { logger, request } from '../../lib/utils.js';
import type { CollectionDetail, CollectionListResult } from '../../types/contract.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';
import type { CredentialsManager } from '../credentials-manager.js';
import type { SearchApiManager } from '../search-api-manager.js';

/** 简单 TTL 内存缓存：过期清理、容量上限与并发请求合并 */
export function createTtlCache<T>(ttl: number, max = 200) {
  const entries = new Map<string, { expiresAt: number; value: T }>();
  const pending = new Map<string, Promise<T>>();

  function get(key: string): T | undefined {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt > Date.now()) return entry.value;
    entries.delete(key);
    return undefined;
  }

  function set(key: string, value: T) {
    const now = Date.now();
    if (entries.size >= max) {
      for (const [k, entry] of entries) {
        if (entry.expiresAt <= now) entries.delete(k);
      }
      while (entries.size >= max) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    }
    entries.set(key, { expiresAt: now + ttl, value });
  }

  return async function resolve(key: string, loader: () => Promise<T>): Promise<T> {
    const cached = get(key);
    if (cached !== undefined) return cached;
    const existing = pending.get(key);
    if (existing) return existing;
    const task = loader().then(value => {
      set(key, value);
      return value;
    });
    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  };
}

const MINUTE = 60 * 1000;
/** 列表缓存 1 分钟；详情一般日更，缓存 1 小时 */
const resolveListCache = createTtlCache<CollectionListResult>(MINUTE);
const resolveDetailCache = createTtlCache<CollectionDetail>(60 * MINUTE);

export interface SearchRouterOptions {
  cfg: ServerRuntimeConfig;
  searchApiManager: SearchApiManager;
  credentialsManager: CredentialsManager;
}

/** 采集站搜索、通知测试与 yt-dlp 状态 */
export function registerSearchRouters(app: Express, options: SearchRouterOptions) {
  const { cfg, searchApiManager, credentialsManager } = options;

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

  /** 一键健康检测：默认检测全部，传入 ids 时仅检测指定站点 */
  app.post('/api/search/apis/check', async (req, res) => {
    try {
      const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.map((id: unknown) => String(id)) : [];
      const data = await searchApiManager.checkSites(ids);
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[search-api:check]', error);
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

  /** 从远程地址拉取并解析采集站列表，返回预览（不写入配置） */
  app.post('/api/search/apis/import/preview', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const url = String(req.body?.url || '').trim();
      const result = await fetchRemoteConfig(url, cfg.webOptions, async (target, timeout) => {
        const { buffer, response } = await request.get<unknown>(target, undefined, null, { timeout, rejectUnauthorized: false });
        const status = response?.statusCode || 0;
        if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
        return buffer.toString('utf8');
      });
      if (!result.ok) {
        res.status(400).json({ code: 1, message: result.error });
        return;
      }
      const existing = new Set(searchApiManager.list().map(site => site.api));
      const sites = (result.sites || []).map(site => ({ ...site, exists: existing.has(site.api) }));
      res.json({
        code: 0,
        data: {
          url: result.url,
          requestUrl: result.requestUrl,
          mirrorApplied: result.mirrorApplied,
          format: result.format,
          sites,
          total: sites.length,
          existingCount: sites.filter(site => site.exists).length,
        },
      });
    } catch (error) {
      logger.error('[search-api:import:preview]', error);
      res.status(400).json({ code: 1, message: t('search.import.previewFailed', lang) });
    }
  });

  /** 批量导入采集站（传入已选中的站点，按 API 去重后写入配置） */
  app.post('/api/search/apis/import', (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const rawSites: unknown[] = Array.isArray(req.body?.sites) ? req.body.sites : [];
      const items = rawSites
        .map(site => site as { api?: unknown; name?: unknown; enabled?: unknown })
        .filter(site => site && typeof site.api === 'string' && site.api.trim())
        .map(site => ({
          api: String(site.api),
          name: typeof site.name === 'string' ? site.name : undefined,
          enabled: site.enabled !== false,
        }));
      if (!items.length) {
        res.status(400).json({ code: 1, message: t('search.import.emptyResult', lang) });
        return;
      }
      const result = searchApiManager.importSites(items);
      res.json({ code: 0, data: result });
    } catch (error) {
      logger.error('[search-api:import]', error);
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

      const page = Math.max(1, Math.floor(Number(req.body?.page) || 1));
      const typeId = req.body?.typeId != null && String(req.body.typeId).trim() !== '' ? String(req.body.typeId).trim() : undefined;
      const keyword = req.body?.keyword ? String(req.body.keyword).trim() : undefined;
      const cacheKey = JSON.stringify([target.id, target.name, target.api, target.apiType, page, typeId, keyword]);
      const data = await resolveListCache(cacheKey, () => fetchCollectionList(target, { page, typeId, keyword }));
      res.setHeader('Cache-Control', 'private, max-age=60');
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

      const taskHeaders = req.body?.headers ? String(req.body.headers) : undefined;
      const accountId = req.body?.accountId ? String(req.body.accountId) : undefined;
      const results = await Promise.all(
        urls.map(async url => {
          if (!/^https?:\/\//i.test(url)) return { url, m3u8Urls: [] as string[] };
          // 本身已是 m3u8/mp4 等媒体直链时直接返回，无需再抓 HTML
          if (/\.(m3u8|mp4|mkv|flv|ts)(\?|$)/i.test(url)) return { url, m3u8Urls: [url] };
          try {
            // 账号 Cookie 按目标地址的域名注入，任务请求头优先级更高
            const { account, warnings } = credentialsManager.resolveWithWarnings(accountId, url);
            const found = await getM3u8Urls({
              url,
              headers: resolveRequestHeaders({
                url,
                taskHeaders,
                defaultHeaders: cfg.dlOptions.headers,
                cookies: account?.cookies,
              }),
              deep: 1,
              maxUrls: 10,
              concurrency: 2,
            });
            const list = [...found.keys()];
            return { url, m3u8Urls: list.length ? list : [], ...(warnings.length ? { warnings } : {}) };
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
      const normalizedApi = normalizeCollectionApiInput(String(siteApi));
      const cacheKey = JSON.stringify([apiId ? String(apiId) : '', normalizedApi, String(id ?? '')]);
      const data = await resolveDetailCache(cacheKey, async () => {
        const detail = await getCollectionDetail(normalizedApi, id);
        return {
          ...detail,
          info: {
            ...detail.info,
            api_id: apiId ? String(apiId) : undefined,
            api_name: apiId ? searchApiManager.get(String(apiId))?.name : undefined,
            api_url: normalizedApi,
          },
        };
      });
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.json({ code: 0, data });
    } catch (error) {
      logger.error('[collection:detail]', error);
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });

  // /api/ytdlp/* 由 registerYtDlpRouters 统一提供：探测、下载源、安装与取消
}
