import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { SubscriptionManager, type SubscriptionNotice } from '../src/server/subscription-manager';

/**
 * 订阅异常通知。
 *
 * 回归背景：扫描失败只有 `lastError`，账号失效时甚至完全静默，追更会在用户不知情时停摆。
 */
describe('订阅异常通知', () => {
  let base: string;
  let notices: SubscriptionNotice[];

  const createManager = (options: { failDownload?: boolean; warnings?: string[] } = {}) => {
    notices = [];
    return new SubscriptionManager({
      filePath: join(base, `subscriptions-${Math.random().toString(36).slice(2)}.json`),
      hasTask: () => false,
      startDownload: async () => {
        if (options.failDownload) throw new Error('启动下载失败');
      },
      // 直链订阅不会发起网络请求，测试全程离线
      resolveContext: () => ({ headers: undefined, warnings: options.warnings || [] }),
      notify: notice => {
        notices.push(notice);
      },
    });
  };

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-subscription-'));
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('扫描失败时通知一次，相同错误不重复刷屏', async () => {
    const manager = createManager({ failDownload: true });
    const item = manager.add({ url: 'https://example.com/live.m3u8', name: '直播' });

    await assert.rejects(() => manager.check(item.id), /启动下载失败/);
    assert.equal(notices.length, 1);
    assert.match(notices[0].title, /直播/);
    assert.match(notices[0].message, /启动下载失败/);
    assert.equal(manager.list()[0].lastError, '启动下载失败');

    // 相同错误在去重窗口内不再通知
    await assert.rejects(() => manager.check(item.id));
    assert.equal(notices.length, 1);
  });

  it('账号失效等告警写入 lastError 并通知，但不阻塞扫描', async () => {
    const manager = createManager({ warnings: ['账号「B 站」登录态已过期'] });
    const item = manager.add({ url: 'https://example.com/video.mp4', name: '剧集' });

    const result = await manager.check(item.id);

    assert.equal(result.added, 1);
    assert.equal(manager.list()[0].lastError, '账号「B 站」登录态已过期');
    assert.equal(notices.length, 1);
    assert.match(notices[0].title, /剧集/);
  });

  it('恢复正常后清除告警并重置去重状态', async () => {
    const manager = createManager();
    const item = manager.add({ url: 'https://example.com/video.mp4', name: '剧集' });

    await manager.check(item.id);
    assert.equal(notices.length, 0);
    assert.equal(manager.list()[0].lastError, undefined);
  });

  it('通知失败不影响扫描结果', async () => {
    const manager = new SubscriptionManager({
      filePath: join(base, 'notify-fail.json'),
      hasTask: () => false,
      startDownload: async () => undefined,
      notify: () => {
        throw new Error('通知渠道不可用');
      },
    });
    const item = manager.add({ url: 'https://example.com/video.mp4', name: '剧集' });

    const result = await manager.check(item.id);
    assert.equal(result.added, 1);
  });

  it('更新订阅回传脱敏 options 时保留原私密请求头，并支持显式删行与字段合并', async () => {
    let resolvedHeaders: unknown;
    const manager = new SubscriptionManager({
      filePath: join(base, 'subscription-redacted-update.json'),
      hasTask: () => true,
      startDownload: async () => undefined,
      resolveContext: (_url, options) => {
        resolvedHeaders = options.headers;
        return { headers: options.headers, warnings: [] };
      },
    });

    const added = manager.add({
      url: 'https://example.com/live.m3u8',
      name: '原名称',
      options: { headers: 'Cookie: SESSION=secret-cookie\nReferer: https://example.com/old', filename: 'old.mp4' },
    });
    assert.match(String(added.options?.headers), /Cookie: \*\*\*/);

    // 模拟客户端：拉取脱敏后的订阅列表，修改名称与 Referer 后把 options 整体回传
    const clientOptions = added.options ? { ...added.options, headers: String(added.options.headers).replace('old', 'new') } : {};
    manager.update(added.id, { url: added.url, name: '新名称', options: clientOptions });
    await manager.check(added.id);

    assert.match(String(resolvedHeaders), /Cookie: SESSION=secret-cookie/);
    assert.match(String(resolvedHeaders), /Referer: https:\/\/example\.com\/new/);

    // 仅更新部分 options 字段时不丢 headers；显式删除 Cookie 行时移除
    manager.update(added.id, { url: added.url, options: { filename: 'next.mp4' } });
    await manager.check(added.id);
    assert.match(String(resolvedHeaders), /Cookie: SESSION=secret-cookie/);

    manager.update(added.id, { url: added.url, options: { headers: 'Referer: https://example.com/new' } });
    await manager.check(added.id);
    assert.doesNotMatch(String(resolvedHeaders), /Cookie:/);
  });
});
