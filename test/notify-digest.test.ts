import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { composeNotificationDigest, type DigestItem, NotificationDigest } from '../src/lib/notification-digest';

const item = (level: DigestItem['level'], title: string, message: string): DigestItem => ({ level, title, message });

describe('通知每日汇总', () => {
  it('组合汇总标题与分级正文', () => {
    const summary = composeNotificationDigest([item('info', '下载完成', 'a.mp4'), item('warning', '需要处理', '账号即将过期')]);
    assert.match(summary.title, /2/);
    assert.match(summary.message, /✅ 下载完成: a\.mp4/);
    assert.match(summary.message, /⚠️ 需要处理: 账号即将过期/);
  });

  it('未到汇总周期不发送，到期后一次性发送并清空队列', async () => {
    let clock = 1_000_000;
    const sent: DigestItem[][] = [];
    const queue = new NotificationDigest({
      intervalMs: 60_000,
      now: () => clock,
      flush: items => {
        sent.push(items);
      },
    });

    queue.add(item('info', '完成', 'a'));
    queue.add(item('info', '完成', 'b'));
    assert.equal(queue.size, 2);
    assert.equal(await queue.flushIfDue(clock + 30_000), 0);
    assert.equal(sent.length, 0);

    clock += 60_000;
    assert.equal(await queue.flushIfDue(clock), 2);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].length, 2);
    assert.equal(queue.size, 0);
    assert.equal(await queue.flushIfDue(clock + 120_000), 0);
  });

  it('达到条数上限时自动提前发送', async () => {
    const sent: DigestItem[][] = [];
    const queue = new NotificationDigest({
      maxItems: 2,
      intervalMs: 60_000,
      flush: items => {
        sent.push(items);
      },
    });
    queue.add(item('info', '完成', 'a'));
    queue.add(item('info', '完成', 'b'));
    // add 内部触发 flush 是微任务，等待它完成
    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].length, 2);
    assert.equal(queue.size, 0);
  });

  it('发送失败时保留条目等待下次重试', async () => {
    let shouldFail = true;
    let clock = 0;
    const queue = new NotificationDigest({
      intervalMs: 10,
      now: () => clock,
      flush: () => {
        if (shouldFail) throw new Error('network down');
      },
    });
    queue.add(item('warning', '告警', 'x'));
    clock = 10;
    assert.equal(await queue.flushIfDue(clock), 0);
    assert.equal(queue.size, 1);

    shouldFail = false;
    assert.equal(await queue.flushIfDue(clock + 10), 1);
    assert.equal(queue.size, 0);
  });
});
