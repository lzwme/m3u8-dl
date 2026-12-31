import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServerApp } from '../src/server/app';

describe('server JSON body limit', () => {
  async function createApp() {
    const h = await createServerApp({
      port: 0,
      host: '127.0.0.1',
      token: '',
      serverInfo: { version: '1', ariang: false, accessUrls: [] },
      checkDLFiles: () => {},
      getTasks: () => ({}),
    });
    const port = await h.rebind('127.0.0.1', 0);
    h.app.post('/api/echo', (req, res) => res.json({ code: 0, count: (req.body.list as unknown[]).length }));
    return { h, port };
  }

  it('接受超过默认 100kb 的批量 URL 请求', async () => {
    const { h, port } = await createApp();
    try {
      const list = Array.from({ length: 20_000 }, (_, i) => ({ url: `https://example.com/video/${i}.m3u8` }));
      const res = await fetch(`http://127.0.0.1:${port}/api/echo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ list }),
        signal: AbortSignal.timeout(10_000),
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { code: 0, count: 20_000 });
    } finally {
      await h.close();
    }
  });

  it('超过上限时返回结构化 JSON 错误而非 HTML 错误页', async () => {
    const { h, port } = await createApp();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/echo?lang=zh-CN`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ list: ['x'.repeat(21 * 1024 * 1024)] }),
        signal: AbortSignal.timeout(10_000),
      });
      assert.equal(res.status, 413);
      const data = (await res.json()) as { code: number; message: string };
      assert.equal(data.code, 1);
      assert.match(data.message, /请求内容过大/);
    } finally {
      await h.close();
    }
  });
});
