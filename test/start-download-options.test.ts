import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { DLServer } from '../src/server/download-server';
import type { CacheItem, TaskStore } from '../src/server/task-store';
import type { M3u8DLOptions } from '../src/types/m3u8';

/** 重新提交/恢复已有任务时刷新 item.options 与 item.dlOptions */
describe('重复提交任务参数刷新', () => {
  let tmpDir = '';
  let server: DLServer;
  const savedEnv = {
    proxyMode: process.env.DS_PROXY_MODE,
    siteRulesUrl: process.env.DS_SITE_RULES_URL,
  };

  before(async () => {
    process.env.DS_PROXY_MODE = 'disabled';
    process.env.DS_SITE_RULES_URL = 'off';
    tmpDir = await mkdtemp(join(tmpdir(), 'm3u8dl-task-options-'));
    server = new DLServer({ port: 0, host: '127.0.0.1', cacheDir: tmpDir, token: 'test-token' });
    await server.ready;
  });

  after(async () => {
    const store = (server as unknown as { taskStore: unknown }).taskStore as {
      cacheSaving?: boolean;
      cacheDirty?: boolean;
    };
    for (let i = 0; i < 100 && (store.cacheSaving || store.cacheDirty); i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    await server?.close();
    if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
    if (savedEnv.proxyMode === undefined) delete process.env.DS_PROXY_MODE;
    else process.env.DS_PROXY_MODE = savedEnv.proxyMode;
    if (savedEnv.siteRulesUrl === undefined) delete process.env.DS_SITE_RULES_URL;
    else process.env.DS_SITE_RULES_URL = savedEnv.siteRulesUrl;
  });

  it('已有任务用新参数再次启动后，落盘与后续调度的 options/dlOptions 同步更新', async () => {
    const internals = server as unknown as {
      cfg: { webOptions: { maxDownloads: number } };
      taskStore: TaskStore;
      startDownload: (url: string, options?: M3u8DLOptions) => Promise<void>;
    };
    // maxDownloads=0 让任务停在 pending 队列，不真正发起网络下载
    internals.cfg.webOptions.maxDownloads = 0;
    const url = 'https://example.com/reuse-options.m3u8';

    await internals.startDownload(url, { filename: 'first.mp4', accountId: 'acc-a', headers: 'Referer: https://a.example.com/' });
    await internals.startDownload(url, { filename: 'second.mp4', accountId: 'acc-b', headers: 'Referer: https://b.example.com/' });

    const item = internals.taskStore.items.get(url) as CacheItem;
    assert.equal(item.status, 'pending');
    assert.equal(item.options.filename, 'second.mp4');
    assert.equal(item.options.accountId, 'acc-b');
    assert.equal(item.dlOptions?.filename, 'second.mp4');
    assert.equal(item.dlOptions?.accountId, 'acc-b');

    const persisted = internals.taskStore.clone().find(([entryUrl]) => entryUrl === url)?.[1];
    assert.equal(persisted?.options.accountId, 'acc-b');
    assert.equal(persisted?.dlOptions?.filename, 'second.mp4');
  });
});
