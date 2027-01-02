import { randomUUID } from 'node:crypto';
import { checkCollectionApi, normalizeCollectionApiInput, probeCollectionApi } from '../lib/collection-search.js';
import { getLang, t } from '../lib/i18n.js';
import { logger } from '../lib/utils.js';
import type {
  CollectionApiCheckResult,
  CollectionApiImportResult,
  CollectionApiProbeResult,
  CollectionApiSite,
  CollectionApiSiteInput,
} from '../types/contract.js';
import { readJsonFileSync, writeJsonFileSyncAtomic } from './json-file.js';

export type CollectionApiSitePatch = Partial<CollectionApiSiteInput>;

function defaultSiteName(api: string) {
  try {
    return new URL(api).hostname.replace(/^www\./i, '');
  } catch {
    return api;
  }
}

/** 采集 API 配置的持久化与增删改查 */
export class SearchApiManager {
  private items = new Map<string, CollectionApiSite>();

  constructor(private filePath: string) {}

  load() {
    try {
      const list = readJsonFileSync<CollectionApiSite[]>(this.filePath);
      if (!Array.isArray(list)) return;
      for (const raw of list) {
        if (!raw?.id || !raw?.api) continue;
        try {
          const api = normalizeCollectionApiInput(raw.api);
          const item: CollectionApiSite = {
            id: String(raw.id),
            name: String(raw.name || '').trim() || defaultSiteName(api),
            api,
            apiType: raw.apiType === 'xml' ? 'xml' : 'json',
            supportsSearch: raw.supportsSearch !== false,
            supportsCollection: raw.supportsCollection !== false,
            enabled: raw.enabled !== false,
            updatedAt: raw.updatedAt || Date.now(),
          };
          this.items.set(item.id, item);
        } catch (error) {
          logger.warn('[search-api] 跳过无效配置项:', raw?.api, (error as Error).message);
        }
      }
    } catch (error) {
      logger.error('[search-api] 加载配置失败:', error);
    }
  }

  private save() {
    writeJsonFileSyncAtomic(this.filePath, [...this.items.values()]);
  }

  list() {
    return [...this.items.values()];
  }

  get(id: string) {
    return this.items.get(id);
  }

  add(input: CollectionApiSiteInput) {
    const api = normalizeCollectionApiInput(input?.api || '');
    if ([...this.items.values()].some(item => item.api === api)) {
      throw new Error(t('search.apiExists', getLang()));
    }

    const item: CollectionApiSite = {
      id: randomUUID(),
      name: String(input?.name || '').trim() || defaultSiteName(api),
      api,
      apiType: input?.apiType === 'xml' ? 'xml' : 'json',
      supportsSearch: input?.supportsSearch !== false,
      supportsCollection: input?.supportsCollection !== false,
      enabled: input?.enabled !== false,
      updatedAt: Date.now(),
    };
    this.items.set(item.id, item);
    this.save();
    return item;
  }

  update(id: string, input: CollectionApiSitePatch) {
    const item = this.items.get(id);
    if (!item) throw new Error(t('search.siteNotFound', getLang()));

    if (input?.api != null) {
      const api = normalizeCollectionApiInput(input.api);
      if ([...this.items.values()].some(other => other.id !== id && other.api === api)) {
        throw new Error(t('search.apiExists', getLang()));
      }
      item.api = api;
    }
    if (input?.name != null) item.name = String(input.name).trim() || defaultSiteName(item.api);
    if (input?.apiType != null) item.apiType = input.apiType === 'xml' ? 'xml' : 'json';
    if (input?.supportsSearch != null) item.supportsSearch = Boolean(input.supportsSearch);
    if (input?.supportsCollection != null) item.supportsCollection = Boolean(input.supportsCollection);
    if (input?.enabled != null) item.enabled = Boolean(input.enabled);
    item.updatedAt = Date.now();
    this.save();
    return item;
  }

  remove(id: string) {
    const removed = this.items.delete(id);
    if (removed) this.save();
    return removed;
  }

  /**
   * 批量导入采集站：按规范化后的 API 去重，已存在的跳过，单条非法不影响其余；批量落盘一次。
   */
  importSites(items: { name?: string; api: string; enabled?: boolean }[]): CollectionApiImportResult {
    const existingApis = new Set([...this.items.values()].map(item => item.api));
    const seenBatch = new Set<string>();
    const added: CollectionApiSite[] = [];
    const skipped: string[] = [];
    const failed: { api: string; name?: string; error: string }[] = [];

    for (const raw of items) {
      const apiInput = String(raw?.api || '').trim();
      try {
        const api = normalizeCollectionApiInput(apiInput);
        if (existingApis.has(api) || seenBatch.has(api)) {
          skipped.push(api);
          continue;
        }
        seenBatch.add(api);
        const item: CollectionApiSite = {
          id: randomUUID(),
          name: String(raw?.name || '').trim() || defaultSiteName(api),
          api,
          apiType: 'json',
          supportsSearch: true,
          supportsCollection: true,
          enabled: raw?.enabled !== false,
          updatedAt: Date.now(),
        };
        this.items.set(item.id, item);
        added.push(item);
      } catch (error) {
        failed.push({ api: apiInput, name: raw?.name, error: (error as Error).message });
      }
    }

    if (added.length) this.save();
    return { added, skipped, failed };
  }

  probe(input: string): Promise<CollectionApiProbeResult> {
    return probeCollectionApi(input);
  }

  /**
   * 一键健康检测：对指定站点（缺省为全部）并行实测列表与搜索能力。
   * 异常信息按「配置声明了但实测不可用」的维度汇总，未声明的能力失败不影响结果。
   */
  async checkSites(ids?: string[]): Promise<CollectionApiCheckResult[]> {
    const targets = ids?.length
      ? ids.map(id => this.items.get(id)).filter((site): site is CollectionApiSite => Boolean(site))
      : this.list();
    return Promise.all(targets.map(site => this.checkSite(site)));
  }

  private async checkSite(site: CollectionApiSite): Promise<CollectionApiCheckResult> {
    const lang = getLang();
    try {
      const detail = await checkCollectionApi(site.api);
      const problems: string[] = [];
      if (site.supportsCollection && !detail.list.ok) {
        problems.push(detail.list.error || t('search.check.listFailed', lang));
      }
      if (site.supportsSearch && !detail.search.ok) {
        problems.push(detail.search.error || t('search.check.searchFailed', lang));
      }
      return {
        id: site.id,
        ok: problems.length === 0,
        latencyMs: detail.latencyMs,
        apiType: detail.apiType,
        list: detail.list,
        search: detail.search,
        error: problems.length ? [...new Set(problems)].join('; ') : undefined,
      };
    } catch (error) {
      return { id: site.id, ok: false, latencyMs: 0, list: { ok: false }, search: { ok: false }, error: (error as Error).message };
    }
  }
}
