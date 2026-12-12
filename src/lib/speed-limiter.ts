import { Transform } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';

/** 按已完成的数据量安排下一次下载时间，限制一段时间内的平均下载速度。 */
export class SpeedLimiter {
  private availableAt = Date.now();

  constructor(private bytesPerSecond = 0) {}

  setRate(bytesPerSecond: number) {
    const rate = Number.isFinite(bytesPerSecond) ? Math.max(0, Math.floor(bytesPerSecond)) : 0;
    if (rate === this.bytesPerSecond) return;
    this.bytesPerSecond = rate;
    this.availableAt = Date.now();
  }

  async consume(bytes: number) {
    if (this.bytesPerSecond <= 0 || bytes <= 0) return;

    const now = Date.now();
    const startAt = Math.max(now, this.availableAt);
    this.availableAt = startAt + (bytes / this.bytesPerSecond) * 1000;
    const wait = this.availableAt - now;
    if (wait > 0) await delay(wait);
  }
}

/** 用于流式下载，避免响应体先完整进入内存再限速。 */
export function createSpeedLimitStream(limiter: SpeedLimiter, onChunk?: (bytes: number) => void) {
  return new Transform({
    async transform(chunk: Buffer, _encoding, callback) {
      try {
        await limiter.consume(chunk.byteLength);
        onChunk?.(chunk.byteLength);
        callback(null, chunk);
      } catch (error) {
        callback(error as Error);
      }
    },
  });
}

/** 解析 CLI 限速值，支持 1024、500K、2M、1G 及带 B/s 的写法。 */
export function parseSpeedLimit(value: unknown) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

  const matched = String(value)
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*([kmg])?(?:i?b)?(?:\/s)?$/i);
  if (!matched) return 0;

  const unit = matched[2]?.toLowerCase();
  const multiplier = unit === 'g' ? 1024 ** 3 : unit === 'm' ? 1024 ** 2 : unit === 'k' ? 1024 : 1;
  return Math.floor(Number(matched[1]) * multiplier);
}
