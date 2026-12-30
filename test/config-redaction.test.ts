import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { registerBaseRouters } from '../src/server/routes/base';

/**
 * `/api/config` 的凭据脱敏。
 *
 * 回归背景：此前该接口把整个配置对象原样返回，
 * notifyTelegramToken / notifyWebhookUrl / aria2Secret 全部明文外泄。
 */
describe('配置脱敏', () => {
  let base: string;
  let server: import('node:http').Server;
  let port: number;
  let savedConfig: Record<string, unknown> | null = null;

  const cfg = {
    dlOptions: {
      saveDir: '/tmp/dl',
      notifyTelegramToken: 'secret-bot-token',
      notifyWebhookUrl: 'https://hook.example.com/abc',
      notifyBarkUrl: 'https://api.day.app/key',
      notifyFeishuUrl: 'https://feishu.example.com/hook',
      notifyWecomUrl: 'https://wecom.example.com/hook',
      aria2Secret: 'aria2-secret',
      headers: 'Referer: https://example.com',
    },
    webOptions: { maxDownloads: 3 },
  };

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-redact-'));
    const app = express();
    app.use(express.json());
    registerBaseRouters(app, {
      cfg: cfg as never,
      saveConfig: async config => {
        savedConfig = config as Record<string, unknown>;
      },
      getHost: () => '127.0.0.1',
      rebindHost: async () => 6600,
      getToken: () => 'hashed-token',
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

  it('GET /api/config 不返回明文凭据', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/config`);
    const body = (await res.json()) as { data: Record<string, unknown> };

    assert.equal(body.data.notifyTelegramToken, '');
    assert.equal(body.data.notifyWebhookUrl, '');
    assert.equal(body.data.notifyBarkUrl, '');
    assert.equal(body.data.notifyFeishuUrl, '');
    assert.equal(body.data.notifyWecomUrl, '');
    assert.equal(body.data.aria2Secret, '');
  });

  it('返回 sensitiveHasValue 标记哪些已配置', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/config`);
    const body = (await res.json()) as { data: { sensitiveHasValue: Record<string, boolean> } };

    assert.equal(body.data.sensitiveHasValue.notifyTelegramToken, true);
    assert.equal(body.data.sensitiveHasValue.notifyWebhookUrl, true);
    assert.equal(body.data.sensitiveHasValue.aria2Secret, true);
  });

  it('非敏感字段正常返回', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/config`);
    const body = (await res.json()) as { data: Record<string, unknown> };

    assert.equal(body.data.saveDir, '/tmp/dl');
    assert.equal(body.data.maxDownloads, 3);
    assert.equal(body.data.host, '127.0.0.1');
    assert.equal(body.data.tokenConfigured, true);
  });

  it('POST /api/config 传空串表示不修改敏感字段', async () => {
    savedConfig = null;
    await fetch(`http://127.0.0.1:${port}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ saveDir: '/tmp/dl', notifyTelegramToken: '', aria2Secret: '' }),
    });

    assert.ok(savedConfig);
    assert.equal('notifyTelegramToken' in savedConfig!, false);
    assert.equal('aria2Secret' in savedConfig!, false);
    assert.equal(savedConfig!.saveDir, '/tmp/dl');
  });

  it('POST /api/config 传新值时正常写入', async () => {
    savedConfig = null;
    await fetch(`http://127.0.0.1:${port}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ notifyTelegramToken: 'new-token' }),
    });

    assert.equal(savedConfig!.notifyTelegramToken, 'new-token');
  });
});
