import { randomUUID } from 'node:crypto';
import { redactHeaderText } from '../lib/credentials.js';
import { getM3u8Urls } from '../lib/getM3u8Urls.js';
import { getLang, t } from '../lib/i18n.js';
import { logger } from '../lib/utils.js';
import type { Subscription, SubscriptionCheckResult, TaskOptions } from '../types/contract.js';
import type { M3u8DLOptions } from '../types/m3u8.js';
import { readJsonFileSync, writeJsonFileSyncAtomic } from './json-file.js';

interface SubscriptionManagerOptions {
  filePath: string;
  hasTask: (url: string) => boolean;
  startDownload: (url: string, options: M3u8DLOptions) => Promise<unknown>;
  /** 解析最终生效的请求头（账号 Cookie < 默认请求头 < 任务请求头） */
  resolveHeaders?: (url: string, options: TaskOptions) => Record<string, string>;
}

export type SubscriptionInput = Partial<Subscription> & Pick<Subscription, 'url'>;

/** 播放页订阅的持久化、去重与定时扫描。 */
export class SubscriptionManager {
  private items = new Map<string, Subscription>();
  private scanning = new Set<string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private options: SubscriptionManagerOptions) {}

  /** 对外形态：请求头脱敏，避免订阅里的登录态随接口外泄 */
  private toPublic(item: Subscription): Subscription {
    if (!item.options?.headers) return item;
    return { ...item, options: { ...item.options, headers: redactHeaderText(item.options.headers) } };
  }

  load() {
    try {
      const list = readJsonFileSync<Subscription[]>(this.options.filePath);
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (item.id && item.url) this.items.set(item.id, { knownUrls: [], enabled: true, ...item });
      }
    } catch (error) {
      logger.error('[subscription] 加载失败:', error);
    }
  }

  private save() {
    writeJsonFileSyncAtomic(this.options.filePath, [...this.items.values()]);
  }

  list() {
    return [...this.items.values()].sort((a, b) => b.createdAt - a.createdAt).map(item => this.toPublic(item));
  }

  add(input: SubscriptionInput) {
    const url = input.url?.trim();
    if (!/^https?:\/\//i.test(url || '')) throw new Error(t('subscription.urlInvalid', getLang()));
    const now = Date.now();
    const item: Subscription = {
      id: randomUUID(),
      name: input.name?.trim() || url,
      url,
      subUrlRegex: input.subUrlRegex?.trim() || undefined,
      intervalMinutes: Math.max(1, Number(input.intervalMinutes) || 60),
      enabled: input.enabled !== false,
      options: input.options || {},
      knownUrls: [],
      createdAt: now,
    };
    this.items.set(item.id, item);
    this.save();
    return this.toPublic(item);
  }

  update(id: string, input: SubscriptionInput) {
    const item = this.items.get(id);
    if (!item) throw new Error(t('subscription.notFound', getLang()));
    if (input.url && input.url !== item.url) {
      if (!/^https?:\/\//i.test(input.url)) throw new Error(t('subscription.urlInvalid', getLang()));
      item.url = input.url.trim();
      item.knownUrls = [];
    }
    if (input.name != null) item.name = input.name.trim() || item.url;
    if (input.subUrlRegex != null) item.subUrlRegex = input.subUrlRegex.trim() || undefined;
    if (input.intervalMinutes != null) item.intervalMinutes = Math.max(1, Number(input.intervalMinutes) || 60);
    if (input.enabled != null) item.enabled = input.enabled;
    if (input.options) item.options = input.options;
    this.save();
    return this.toPublic(item);
  }

  remove(id: string) {
    const removed = this.items.delete(id);
    if (removed) this.save();
    return removed;
  }

  async check(id: string): Promise<SubscriptionCheckResult> {
    const item = this.items.get(id);
    if (!item) throw new Error(t('subscription.notFound', getLang()));
    if (this.scanning.has(id)) throw new Error(t('subscription.scanning', getLang()));
    this.scanning.add(id);

    try {
      const isDirectVideo = /\.(m3u8|mp4)(?:$|\?)/i.test(item.url);
      const headers = this.options.resolveHeaders?.(item.url, item.options) ?? item.options.headers;
      const found = isDirectVideo
        ? ([[item.url, item.name]] as Array<[string, string]>)
        : Array.from(
            await getM3u8Urls({
              url: item.url,
              headers,
              subUrlRegex: item.subUrlRegex,
            })
          );
      let added = 0;
      const known = new Set(item.knownUrls);

      for (const [url, title] of found) {
        if (known.has(url)) continue;
        if (!this.options.hasTask(url)) {
          const filename = title || item.options.filename || item.name;
          await this.options.startDownload(url, { ...item.options, filename } as M3u8DLOptions);
          added++;
        }
        known.add(url);
      }

      item.knownUrls = [...known].slice(-5000);
      item.lastCheckAt = Date.now();
      delete item.lastError;
      this.save();
      return { found: found.length, added };
    } catch (error) {
      item.lastCheckAt = Date.now();
      item.lastError = (error as Error).message || String(error);
      this.save();
      throw error;
    } finally {
      this.scanning.delete(id);
    }
  }

  startScheduler() {
    if (this.timer) return;
    const checkDue = async () => {
      const now = Date.now();
      for (const item of this.items.values()) {
        if (!item.enabled || this.scanning.has(item.id)) continue;
        if (item.lastCheckAt && now - item.lastCheckAt < item.intervalMinutes * 60_000) continue;
        try {
          const result = await this.check(item.id);
          if (result.added) logger.info(`[subscription] ${item.name} 新增 ${result.added} 个下载任务`);
        } catch (error) {
          logger.error(`[subscription] ${item.name} 扫描失败:`, (error as Error).message || error);
        }
      }
    };
    this.timer = setInterval(() => void checkDue(), 30_000);
    this.timer.unref();
    void checkDue();
  }
}
