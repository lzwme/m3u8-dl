import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { ConversionError } from '../src/lib/converter';
import { ConversionManager, type ConversionManagerOptions } from '../src/server/conversion-manager';

/** 可控的执行器替身：不启动真实子进程，取消或手动放行都可精确等待 */
function createDeferredRunner() {
  const pending = new Map<string, { resolve: () => void; reject: (err: Error) => void }>();
  const settled: string[] = [];
  const runConversion: NonNullable<ConversionManagerOptions['runConversion']> = task => {
    const promise = new Promise<void>((resolve, reject) => {
      pending.set(task.id, { resolve, reject });
    }) as Promise<void> & { cancel?: () => void };
    promise.then(
      () => settled.push(task.id),
      () => settled.push(task.id)
    );
    promise.cancel = () => pending.get(task.id)?.reject(new ConversionError('转换已取消'));
    return promise;
  };
  return { pending, settled, runConversion };
}

async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('等待条件超时');
    await new Promise(r => setTimeout(r, 10));
  }
}

describe('ConversionManager', () => {
  let base: string;
  let root: string;
  let manager: ConversionManager;
  let changes: string[] = [];

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-conv-mgr-'));
    root = join(base, 'downloads');
    await mkdir(root, { recursive: true });
    await writeFile(join(root, 'a.mp4'), 'x');
    await writeFile(join(root, 'b.mp4'), 'x');
    await writeFile(join(root, 'c.mp4'), 'x');
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  function createManager(options: Partial<ConversionManagerOptions> & { filePath?: string } = {}) {
    changes = [];
    return new ConversionManager({
      filePath: join(base, 'conversions.json'),
      getAllowedRoots: () => [root],
      // 不依赖真实 ffmpeg：返回空串让 start 直接失败，便于验证状态流转
      resolveFfmpeg: () => '',
      onChange: task => changes.push(`${task.id}:${task.status}`),
      ...options,
    });
  }

  it('create 校验输入路径', () => {
    manager = createManager();
    assert.throws(() => manager.create({ inputPath: '/etc/passwd', format: 'mp4' }), /不在允许的目录内/);
    assert.throws(() => manager.create({ inputPath: join(root, 'a.mp4'), format: 'exe' }), /不支持的输出格式/);
  });

  it('create 生成任务并落盘', () => {
    manager = createManager({ filePath: join(base, 'create.json') });
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mkv', quality: 'high' });
    assert.equal(task.status, 'pending');
    assert.equal(task.format, 'mkv');
    assert.equal(task.quality, 'high');
    assert.equal(task.outputPath.endsWith('a_converted.mkv'), true);
    assert.equal(manager.list().length, 1);
    assert.ok(changes.some(item => item.endsWith(':pending')));
  });

  it('相同输入与格式的并发任务输出路径互不冲突，也不覆盖已有成品', () => {
    const m = createManager({ filePath: join(base, 'unique-out.json') });
    const t1 = m.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    const t2 = m.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    assert.notEqual(t1.outputPath, t2.outputPath);
    assert.ok(t1.outputPath.endsWith('a_converted.mp4'));
    assert.ok(t2.outputPath.endsWith('a_converted_1.mp4'));

    return writeFile(join(root, 'b_converted.mp4'), 'existing').then(() => {
      const t3 = m.create({ inputPath: join(root, 'b.mp4'), format: 'mp4' });
      assert.ok(t3.outputPath.endsWith('b_converted_1.mp4'), '已有同名输出文件时不应覆盖');
    });
  });

  it('start 在 ffmpeg 不可用时抛错', () => {
    manager = createManager({ filePath: join(base, 'no-ffmpeg.json') });
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    assert.throws(() => manager.start(task.id), /ffmpeg 不可用/);
  });

  it('cancel 未开始的任务标记为已取消', () => {
    manager = createManager({ filePath: join(base, 'cancel.json') });
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    const cancelled = manager.cancel(task.id);
    assert.equal(cancelled.status, 'failed');
    assert.equal(cancelled.error, '已取消');
  });

  it('remove 删除任务并只回调 onRemove（不发送伪装失败的 onChange）', () => {
    const removed: string[] = [];
    manager = createManager({ filePath: join(base, 'remove.json'), onRemove: id => removed.push(id) });
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    changes = [];
    manager.remove(task.id);
    assert.deepEqual(removed, [task.id]);
    assert.deepEqual(changes, [], 'remove 不应再触发 upsert 型 onChange');
    assert.equal(manager.get(task.id), undefined);
  });

  it('重启后 converting 任务标记为中断', async () => {
    const filePath = join(base, 'restart.json');
    const first = createManager({ filePath });
    const task = first.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    const raw = JSON.parse(await readFile(filePath, 'utf8'));
    raw[0].status = 'converting';
    await writeFile(filePath, JSON.stringify(raw));

    const second = createManager({ filePath });
    const restored = second.get(task.id);
    assert.equal(restored?.status, 'failed');
    assert.equal(restored?.error, '服务重启，转换已中断');
  });

  it('并发上限为 2（第 3 个任务排队），完成后递补且无残留子进程', async () => {
    const runner = createDeferredRunner();
    const concurrent = createManager({
      filePath: join(base, 'concurrency.json'),
      resolveFfmpeg: () => 'ffmpeg',
      runConversion: runner.runConversion,
    });
    const ids = ['a.mp4', 'b.mp4', 'c.mp4'].map(name => concurrent.create({ inputPath: join(root, name), format: 'mp4' }).id);
    ids.forEach(id => concurrent.start(id));

    assert.equal(concurrent.list().filter(task => task.status === 'converting').length, 2);
    assert.equal(concurrent.get(ids[2])?.status, 'pending');

    // 放行第 1 个任务，第 3 个任务应递补进入 converting
    runner.pending.get(ids[0])?.resolve();
    await waitFor(() => concurrent.get(ids[2])?.status === 'converting');

    // 取消第 2 个正在运行的任务，状态应变为 failed
    runner.pending.get(ids[1])?.reject(new ConversionError('转换已取消'));
    await waitFor(() => concurrent.get(ids[1])?.status === 'failed');

    runner.pending.get(ids[2])?.resolve();
    await waitFor(() => runner.settled.length === 3);
    // 等 run() 的 finally 收尾
    await waitFor(() => concurrent.list().every(task => task.status !== 'converting'));
  });

  it('删除正在运行的任务后，子任务 reject 收尾不会重新落盘或广播该任务', async () => {
    const runner = createDeferredRunner();
    const removed: string[] = [];
    const filePath = join(base, 'remove-running.json');
    const m = createManager({
      filePath,
      resolveFfmpeg: () => 'ffmpeg',
      runConversion: runner.runConversion,
      onRemove: id => removed.push(id),
    });
    const task = m.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    m.start(task.id);
    assert.equal(m.get(task.id)?.status, 'converting');

    changes = [];
    m.remove(task.id);
    await waitFor(() => runner.settled.includes(task.id));
    // 给 finally 微任务留出执行机会
    await new Promise(r => setTimeout(r, 20));

    assert.deepEqual(removed, [task.id]);
    assert.equal(m.get(task.id), undefined);
    assert.deepEqual(changes, [], '已删除任务的异步收尾不得再触发 onChange');
    const persisted = JSON.parse(await readFile(filePath, 'utf8')) as Array<{ id: string }>;
    assert.equal(
      persisted.some(item => item.id === task.id),
      false
    );
  });
});
