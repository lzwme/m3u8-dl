import { getLang, t } from './i18n.js';

/** 汇总条目：非错误级别（info/warning）的通知会进入每日汇总 */
export interface DigestItem {
  level: 'info' | 'warning';
  title: string;
  message: string;
  url?: string;
}

export interface DigestSummary {
  title: string;
  message: string;
}

export interface NotificationDigestOptions {
  /** 实际发送汇总消息；失败时队列会保留条目等待下次重试 */
  flush: (items: DigestItem[], summary: DigestSummary) => void | Promise<void>;
  /** 汇总周期，默认 24 小时 */
  intervalMs?: number;
  /** 达到该条数立即发送，避免队列无限增长，默认 50 */
  maxItems?: number;
  now?: () => number;
}

export const DEFAULT_DIGEST_INTERVAL = 24 * 60 * 60 * 1000;
export const DEFAULT_DIGEST_MAX_ITEMS = 50;

/** 将汇总条目组合成一条通知标题与正文 */
export function composeNotificationDigest(items: DigestItem[]): DigestSummary {
  const lang = getLang();
  const lines = items.map(item => `${item.level === 'warning' ? '⚠️' : '✅'} ${item.title}: ${item.message}`);
  return {
    title: t('notifier.digestTitle', lang, { count: items.length }),
    message: lines.join('\n'),
  };
}

/**
 * 每日通知汇总队列。
 *
 * 非错误通知先入队，按 `intervalMs` 合并为一条消息发送；队列达到 `maxItems` 时提前发送。
 * 发送失败时条目会回到队列头部，等下一个周期重试。
 */
export class NotificationDigest {
  private items: DigestItem[] = [];
  private lastFlushAt: number;
  private flushing = false;

  constructor(private readonly options: NotificationDigestOptions) {
    this.lastFlushAt = (options.now || Date.now)();
  }

  get size(): number {
    return this.items.length;
  }

  get dueAt(): number {
    return this.lastFlushAt + (this.options.intervalMs || DEFAULT_DIGEST_INTERVAL);
  }

  add(item: DigestItem) {
    this.items.push(item);
    if (this.items.length >= (this.options.maxItems || DEFAULT_DIGEST_MAX_ITEMS)) {
      void this.flush();
    }
  }

  /** 立即发送当前队列；返回实际发送的条数。空队列或并发调用时返回 0 */
  async flush(): Promise<number> {
    if (!this.items.length || this.flushing) return 0;
    this.flushing = true;
    const batch = this.items.splice(0, this.items.length);
    try {
      await this.options.flush(batch, composeNotificationDigest(batch));
      this.lastFlushAt = (this.options.now || Date.now)();
      return batch.length;
    } catch {
      // 发送失败：放回队列头部，保留原 lastFlushAt 以便下个周期重试
      this.items.unshift(...batch);
      return 0;
    } finally {
      this.flushing = false;
    }
  }

  /** 到达汇总周期且有积压时发送 */
  async flushIfDue(now: number = (this.options.now || Date.now)()): Promise<number> {
    const interval = this.options.intervalMs || DEFAULT_DIGEST_INTERVAL;
    if (!this.items.length || now - this.lastFlushAt < interval) return 0;
    return this.flush();
  }

  clear() {
    this.items = [];
  }
}
