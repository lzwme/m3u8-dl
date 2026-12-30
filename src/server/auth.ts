import { timingSafeEqual } from 'node:crypto';
import { md5 } from '@lzwme/fe-utils';

/**
 * WebUI 与 CLI 共用的鉴权规则。
 *
 * token 以 `md5(token).slice(0, 8)` 的形式在前后端流转（前端 localStorage 与
 * WS query 都用它），因此这里保持同一套哈希约定，只把「怎么比较」改安全：
 * 定长 + 常量时间，避免按字符逐位短路泄露匹配长度与前缀。
 */

/** 原始 token → 传输/存储形态。空串表示未配置鉴权。 */
export function hashToken(token: string): string {
  return md5(token.trim()).slice(0, 8);
}

/** 常量时间比较两个 token；长度不一致时仍走完比较，避免时序泄露。 */
export function verifyToken(expected: string | undefined, actual: string | undefined): boolean {
  if (!expected || !actual) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  const length = Math.max(a.length, b.length);
  // 长度不同必然不匹配，但仍要执行等长比较以消除时序差异
  const left = Buffer.alloc(length);
  const right = Buffer.alloc(length);
  a.copy(left);
  b.copy(right);
  const equal = timingSafeEqual(left, right);
  return equal && a.length === b.length;
}

/**
 * 免鉴权路径。
 *
 * 必须用 `req.path`（不含查询串）做精确/前缀匹配：用 `req.url` 的 `includes`
 * 会让 `/api/tasks?x=/healthcheck` 这类地址绕过校验。
 */
const PUBLIC_EXACT_PATHS = new Set(['/healthcheck']);
const PUBLIC_PREFIXES = ['/localplay'];

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true;
  // 前缀匹配需带分隔符边界，避免 /localplayfoo 命中 /localplay
  return PUBLIC_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * 失败尝试限流：同一 IP 在窗口内的失败次数超阈值后拒绝。
 * 仅统计校验失败，不影响正常请求，也不按请求头伪造的 IP 计数。
 */
const ATTEMPTS_PER_WINDOW = 20;
const WINDOW_MS = 60_000;

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, AttemptRecord>();
const MAX_TRACKED_CLIENTS = 10_000;
let lastPruneAt = 0;

/** 返回 true 表示该 IP 仍可尝试。 */
export function allowAttempt(clientKey: string, now = Date.now()): boolean {
  pruneStalePeriodically(now);
  const record = attempts.get(clientKey);
  if (!record || record.resetAt <= now) return true;
  return record.count < ATTEMPTS_PER_WINDOW;
}

/** 记录一次失败尝试。 */
export function recordFailedAttempt(clientKey: string, now = Date.now()): void {
  pruneStalePeriodically(now);
  const record = attempts.get(clientKey);
  if (!record || record.resetAt <= now) {
    if (attempts.size >= MAX_TRACKED_CLIENTS) {
      // 超出容量上限时先清理过期项，仍超限则按插入顺序淘汰一半，保证内存有硬上界
      pruneAttempts(now);
      if (attempts.size >= MAX_TRACKED_CLIENTS) {
        const evictCount = MAX_TRACKED_CLIENTS / 2;
        let i = 0;
        for (const key of attempts.keys()) {
          attempts.delete(key);
          if (++i >= evictCount) break;
        }
      }
    }
    attempts.set(clientKey, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  record.count++;
}

function pruneStalePeriodically(now: number): void {
  if (now - lastPruneAt < WINDOW_MS) return;
  lastPruneAt = now;
  pruneAttempts(now);
}

/** 成功后清空该 IP 的失败计数。 */
export function clearAttempts(clientKey: string): void {
  attempts.delete(clientKey);
}

/** 清理过期记录，避免长期运行内存增长。 */
export function pruneAttempts(now = Date.now()): void {
  for (const [key, record] of attempts) {
    if (record.resetAt <= now) attempts.delete(key);
  }
}

/**
 * 取限流计数与日志用的调用方标识。
 *
 * 默认不信任 `X-Forwarded-For`：服务直接监听且未强制只经可信反向代理访问时，
 * 攻击者可以任意轮换该头绕过失败限流并伪造受害 IP。只使用 TCP 对端地址。
 */
export function clientKeyOf(req: { socket: { remoteAddress?: string }; headers?: Record<string, unknown> }): string {
  return req.socket.remoteAddress || 'unknown';
}
