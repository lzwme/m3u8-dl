import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { mkdirp } from '@lzwme/fe-utils';
import { normalizeCollectionApiInput, probeCollectionApi } from '../lib/collection-search.js';
import { getLang, t } from '../lib/i18n.js';
import { logger } from '../lib/utils.js';
import type { CollectionApiProbeResult, CollectionApiSite, CollectionApiSiteInput } from '../types/contract.js';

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
    if (!existsSync(this.filePath)) return;
    try {
      const list = JSON.parse(readFileSync(this.filePath, 'utf8')) as CollectionApiSite[];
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
            supportsCollection: Boolean(raw.supportsCollection),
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
    mkdirp(dirname(this.filePath));
    const tmpFile = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmpFile, JSON.stringify([...this.items.values()], null, 2));
    renameSync(tmpFile, this.filePath);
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
      supportsCollection: Boolean(input?.supportsCollection),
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

  probe(input: string): Promise<CollectionApiProbeResult> {
    return probeCollectionApi(input);
  }
}
