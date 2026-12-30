import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { ConversionManager } from '../src/server/conversion-manager';

describe('ConversionManager', () => {
  let base: string;
  let root: string;
  let manager: ConversionManager;
  let changes: string[] = [];

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-conv-mgr-'));
    root = join(base, 'downloads');
    await import('node:fs/promises').then(fs => fs.mkdir(root, { recursive: true }));
    await writeFile(join(root, 'a.mp4'), 'x');
    await writeFile(join(root, 'b.mp4'), 'x');
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  function createManager(filePath = join(base, 'conversions.json')) {
    changes = [];
    return new ConversionManager({
      filePath,
      getAllowedRoots: () => [root],
      // 不依赖真实 ffmpeg：返回空串让 start 直接失败，便于验证状态流转
      resolveFfmpeg: () => '',
      onChange: task => changes.push(`${task.id}:${task.status}`),
    });
  }

  it('create 校验输入路径', () => {
    manager = createManager();
    assert.throws(() => manager.create({ inputPath: '/etc/passwd', format: 'mp4' }), /不在允许的目录内/);
    assert.throws(() => manager.create({ inputPath: join(root, 'a.mp4'), format: 'exe' }), /不支持的输出格式/);
  });

  it('create 生成任务并落盘', () => {
    manager = createManager();
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mkv', quality: 'high' });
    assert.equal(task.status, 'pending');
    assert.equal(task.format, 'mkv');
    assert.equal(task.quality, 'high');
    assert.equal(task.outputPath.endsWith('a_converted.mkv'), true);
    assert.equal(manager.list().length, 1);
    assert.ok(changes.some(item => item.endsWith(':pending')));
  });

  it('start 在 ffmpeg 不可用时抛错', () => {
    manager = createManager();
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    // resolveFfmpeg 返回空串，start 直接拒绝而不是静默排队
    assert.throws(() => manager.start(task.id), /ffmpeg 不可用/);
  });

  it('cancel 未开始的任务标记为已取消', () => {
    manager = createManager();
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    const cancelled = manager.cancel(task.id);
    assert.equal(cancelled.status, 'failed');
    assert.equal(cancelled.error, '已取消');
  });

  it('remove 删除任务', () => {
    manager = createManager();
    const task = manager.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    manager.remove(task.id);
    assert.equal(manager.get(task.id), undefined);
  });

  it('重启后 converting 任务标记为中断', async () => {
    const filePath = join(base, 'restart.json');
    const first = createManager(filePath);
    const task = first.create({ inputPath: join(root, 'a.mp4'), format: 'mp4' });
    // 手工把状态写成 converting，模拟上次运行中断
    const raw = JSON.parse(await import('node:fs/promises').then(fs => fs.readFile(filePath, 'utf8')));
    raw[0].status = 'converting';
    await import('node:fs/promises').then(fs => fs.writeFile(filePath, JSON.stringify(raw)));

    const second = createManager(filePath);
    const restored = second.get(task.id);
    assert.equal(restored?.status, 'failed');
    assert.equal(restored?.error, '服务重启，转换已中断');
  });

  it('并发上限为 2（第 3 个任务排队）', () => {
    // 用真实的假 ffmpeg 路径：start 不抛错，任务进入 running
    const concurrent = new ConversionManager({
      filePath: join(base, 'concurrency.json'),
      getAllowedRoots: () => [root],
      resolveFfmpeg: () => 'ffmpeg',
      onChange: () => {},
    });
    const ids = ['a.mp4', 'b.mp4', 'a.mp4'].map(name => concurrent.create({ inputPath: join(root, name), format: 'mp4' }).id);
    ids.forEach(id => concurrent.start(id));
    // 全部 start 后，最多 2 个处于 converting
    const converting = concurrent.list().filter(task => task.status === 'converting').length;
    assert.ok(converting <= 2, `同时转换数 ${converting} 超过上限`);
    // 清理：避免残留子进程
    ids.forEach(id => concurrent.cancel(id));
  });
});
