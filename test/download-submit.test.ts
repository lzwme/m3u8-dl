import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { CredentialsManager } from '../src/server/credentials-manager';
import { registerTaskRouters } from '../src/server/routes/tasks';
import { TaskStore } from '../src/server/task-store';
import type { DownloadSubmitResult } from '../src/types/contract';

/**
 * 批量提交的逐项结果。
 *
 * 回归背景：此前只返回 `failedCount` + `firstError`，用户无法知道哪几条失败、为什么失败。
 */
describe('批量提交逐项结果', () => {
  let base: string;
  let server: import('node:http').Server;
  let port: number;
  let started: string[] = [];

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-submit-'));
    const app = express();
    app.use(express.json());

    registerTaskRouters(app, {
      cfg: { dlOptions: {}, webOptions: { maxDownloads: 3 } } as never,
      taskStore: new TaskStore(base),
      credentialsManager: new CredentialsManager(join(base, 'accounts.json')),
      startDownload: async url => {
        // 指定地址模拟启动失败
        if (url.includes('fail')) throw new Error('启动失败');
        started.push(url);
      },
      startNextPending: () => undefined,
      wsSend: () => undefined,
    });

    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    port = typeof address === 'object' && address ? address.port : 0;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(base, { recursive: true, force: true });
  });

  it('返回逐项结果，失败项带原因', async () => {
    started = [];
    const res = await fetch(`http://127.0.0.1:${port}/api/download`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        list: [
          { url: 'https://example.com/a.m3u8' },
          { url: 'https://example.com/fail.m3u8' },
          { url: 'https://example.com/b.m3u8' },
        ],
      }),
    });

    const body = (await res.json()) as { code: number; failedCount: number; results: DownloadSubmitResult[] };
    assert.equal(body.code, 0);
    assert.equal(body.failedCount, 1);
    assert.equal(body.results.length, 3);

    const [first, second, third] = body.results;
    assert.equal(first.ok, true);
    assert.equal(first.error, undefined);
    assert.equal(second.ok, false);
    assert.match(second.error || '', /启动失败/);
    assert.equal(third.ok, true);

    // 成功项确实被启动，失败项没有
    assert.deepEqual(started.sort(), ['https://example.com/a.m3u8', 'https://example.com/b.m3u8']);
  });

  it('全部失败时返回 500 且仍带逐项结果', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/download`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ list: [{ url: 'https://example.com/fail-1.m3u8' }] }),
    });

    const body = (await res.json()) as { code: number; results: DownloadSubmitResult[] };
    assert.equal(res.status, 500);
    assert.equal(body.code, 1);
    assert.equal(body.results.length, 1);
    assert.equal(body.results[0].ok, false);
  });
});
