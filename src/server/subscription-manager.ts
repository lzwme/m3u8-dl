import { randomUUID } from 'node:crypto';
import { mergeRedactedHeaderText, redactHeaderText } from '../lib/credentials.js';
import { getM3u8Urls } from '../lib/getM3u8Urls.js';
import { getLang, t } from '../lib/i18n.js';
import { logger } from '../lib/utils.js';
import type { Subscription, SubscriptionCheckResult, TaskOptions } from '../types/contract.js';
import type { M3u8DLOptions } from '../types/m3u8.js';
import { readJsonFileSync, writeJsonFileSyncAtomic } from './json-file.js';

/** 订阅扫描的请求上下文：最终请求头 + 需要告知用户的告警（如账号失效） */
export interface SubscriptionRequestContext {
  headers: Record<string, string> | string | undefined;
  warnings: string[];
}

/** 订阅异常通知内容 */
export interface SubscriptionNotice {
  title: string;
  message: string;
  url?: string;
  error?: string;
  /** 通知级别：告警（如账号即将过期）为 warning，扫描失败为 error */
  level?: 'warning' | 'error';
}

interface SubscriptionManagerOptions {
  filePath: string;
  hasTask: (url: string) => boolean;
  startDownload: (url: string, options: M3u8DLOptions) => Promise<unknown>;
  /** 解析最终生效的请求头与账号告警（账号 Cookie < 默认请求头 < 任务请求头） */
  resolveContext?: (url: string, options: TaskOptions) => SubscriptionRequestContext;
  /** 扫描失败或账号失效时发送通知；失败不影响扫描结果 */
  notify?: (notice: SubscriptionNotice) => void | Promise<void>;
}

/** 同一订阅的相同异常在该时间窗内只通知一次，避免定时扫描反复刷屏 */
const NOTIFY_DEDUP_INTERVAL = 6 * 60 * 60 * 1000;

export type SubscriptionInput = Partial<Subscription> & Pick<Subscription, 'url'>;

/** 播放页订阅的持久化、去重与定时扫描。 */
export class SubscriptionManager {
  private items = new Map<string, Subscription>();
  private scanning = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  /** 已通知过的异常：订阅 id → { 内容, 时间 }，用于去重 */
  private notified = new Map<string, { message: string; at: number }>();

  constructor(private options: SubscriptionManagerOptions) {}

  /** 发送异常通知（去重 + 失败不影响扫描） */
  private async notifyOnce(item: Subscription, title: string, message: string, level: 'warning' | 'error' = 'error') {
    if (!this.options.notify) return;

    const last = this.notified.get(item.id);
    if (last && last.message === message && Date.now() - last.at < NOTIFY_DEDUP_INTERVAL) return;
    this.notified.set(item.id, { message, at: Date.now() });

    try {
      await this.options.notify({ title, message, url: item.url, error: message, level });
    } catch (error) {
      logger.error('[subscription] 发送通知失败:', (error as Error)?.message || error);
    }
  }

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
    if (input.options) {
      const nextOptions: TaskOptions = { ...item.options, ...input.options };
      // 客户端回传的可能是脱敏后的 options：占位符/空值需还原为已存私密头，显式删行才移除
      if (input.options.headers === undefined) nextOptions.headers = item.options.headers;
      else if (typeof input.options.headers === 'string') {
        nextOptions.headers = mergeRedactedHeaderText(input.options.headers, item.options.headers);
      } else nextOptions.headers = input.options.headers;
      item.options = nextOptions;
    }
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
      const context = this.options.resolveContext?.(item.url, item.options) ?? { headers: item.options.headers, warnings: [] };
      const found = isDirectVideo
        ? ([[item.url, item.name]] as Array<[string, string]>)
        : Array.from(
            await getM3u8Urls({
              url: item.url,
              headers: context.headers,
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

      // 账号缺失/过期等告警不会让扫描失败，但必须可见：写入 lastError 并通知一次
      if (context.warnings.length) {
        const message = context.warnings.join('；');
        item.lastError = message;
        await this.notifyOnce(item, t('subscription.notifyWarning', getLang(), { name: item.name }), message, 'warning');
      } else {
        delete item.lastError;
        this.notified.delete(item.id);
      }

      this.save();
      return { found: found.length, added };
    } catch (error) {
      item.lastCheckAt = Date.now();
      item.lastError = (error as Error).message || String(error);
      this.save();
      await this.notifyOnce(item, t('subscription.notifyFailed', getLang(), { name: item.name }), item.lastError, 'error');
      throw error;
    } finally {
      this.scanning.delete(id);
    }
  }

  stopScheduler() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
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
