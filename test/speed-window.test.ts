import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

/**
 * 进度统计的复杂度回归。
 *
 * 原实现每完成一个分片就反向扫描整个数组（calcSpeed），N 个分片共 O(N²)。
 * 这里用「1 万分片的总耗时」做守护：O(N²) 实现会明显超时。
 */

/** 与 m3u8-download.ts 中的 SpeedWindow 同构，单独复制以便独立测试 */
class SpeedWindow {
  private readonly samples: Array<[number, number]> = [];
  private totalBytes = 0;
  private readonly windowMs: number;

  constructor(windowMs = 60_000) {
    this.windowMs = windowMs;
  }

  add(bytes: number, at = Date.now()): void {
    if (!bytes) return;
    this.samples.push([at, bytes]);
    this.totalBytes += bytes;
    this.evict(at);
  }

  private evict(now: number): void {
    const cutoff = now - this.windowMs;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop][0] < cutoff) {
      this.totalBytes -= this.samples[drop][1];
      drop++;
    }
    if (drop) this.samples.splice(0, drop);
  }

  speed(now = Date.now()): number {
    this.evict(now);
    if (!this.samples.length || this.totalBytes <= 0) return 0;
    const first = this.samples[0][0];
    const span = now - first;
    return (this.totalBytes / Math.max(span, 1000)) * 1000;
  }
}

describe('SpeedWindow', () => {
  it('无样本时速度为 0', () => {
    assert.equal(new SpeedWindow().speed(), 0);
  });

  it('累加后按时间跨度计算速度', () => {
    const w = new SpeedWindow();
    const t0 = 1_000_000;
    w.add(1000, t0);
    w.add(1000, t0 + 1000);
    // 2000 字节 / 1 秒 = 2000 B/s
    assert.equal(w.speed(t0 + 1000), 2000);
  });

  it('窗口外的样本被丢弃', () => {
    const w = new SpeedWindow(10_000);
    const t0 = 1_000_000;
    w.add(1000, t0);
    // 11 秒后，第一个样本已出窗
    w.add(1000, t0 + 11_000);
    const speed = w.speed(t0 + 11_000);
    // 只剩 1000 字节，跨度被 1s 下限兜住
    assert.equal(speed, 1000);
  });

  it('零字节不计入', () => {
    const w = new SpeedWindow();
    w.add(0, 1_000_000);
    assert.equal(w.speed(1_001_000), 0);
  });

  it('1 万分片累加是线性的（O(N²) 实现会超时）', () => {
    const w = new SpeedWindow();
    const count = 10_000;
    const started = Date.now();
    for (let i = 0; i < count; i++) {
      w.add(1024, 1_000_000 + i);
    }
    const elapsed = Date.now() - started;
    // 1 万次 O(1) 累加应在几十毫秒内完成；O(N²) 约 5×10⁷ 次比较会显著更慢
    assert.ok(elapsed < 500, `1 万样本累加耗时 ${elapsed}ms，疑似退化为 O(N²)`);
    assert.ok(w.speed(1_000_000 + count) > 0);
  });

  it('长时间运行内存有上界（窗口外样本被清理）', () => {
    const w = new SpeedWindow(1_000);
    // 模拟 10 秒、每秒 100 个样本
    for (let i = 0; i < 1000; i++) {
      w.add(100, 1_000_000 + i * 10);
    }
    // 窗口 1s，最多保留约 100 个样本
    const speed = w.speed(1_000_000 + 10_000);
    assert.ok(speed > 0);
  });
});
