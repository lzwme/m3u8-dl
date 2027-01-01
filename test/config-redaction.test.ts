import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { DLServer } from '../src/server/download-server';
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
      headers: 'Referer: https://example.com\nCookie: SESSDATA=abc\nX-Api-Key: k',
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

  it('默认请求头只回显安全头，私密头替换为占位符', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/config`);
    const body = (await res.json()) as { data: { headers: string } };

    assert.equal(body.data.headers, 'Referer: https://example.com\nCookie: ***\nX-Api-Key: ***');
    assert.equal(body.data.headers.includes('SESSDATA'), false);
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

  it('saveConfig 白名单允许 convert/delCache/parserPlugin 等可选字段，拒绝未知键与派生回显键', async () => {
    const configPath = join(base, 'saved-config.json');
    const fakeCfg = {
      webOptions: { maxDownloads: 3 },
      // 模拟新装环境：dlOptions 默认字面量里没有 convert、delCache、parserPlugin 属性
      dlOptions: { saveDir: '/tmp/dl', proxyMode: 'disabled' },
    };
    const fakeThis = {
      cfg: fakeCfg,
      options: { configPath },
      ffmpegManager: { invalidateCache() {} },
    };
    await DLServer.prototype.saveConfig.call(
      fakeThis as never,
      {
        convert: false,
        delCache: true,
        parserPlugin: ['some-plugin'],
        host: '0.0.0.0',
        tokenConfigured: true,
        sensitiveHasValue: { aria2Secret: true },
        arbitraryUnknownKey: 'nope',
      } as never,
      configPath
    );

    const dl = fakeCfg.dlOptions as Record<string, unknown>;
    const web = fakeCfg.webOptions as Record<string, unknown>;
    assert.equal(dl.convert, false);
    assert.equal(dl.delCache, true);
    assert.deepEqual(dl.parserPlugin, ['some-plugin']);
    assert.equal('arbitraryUnknownKey' in dl, false);
    assert.equal('host' in dl || 'host' in web, false);
    assert.equal('tokenConfigured' in web, false);
    assert.equal('sensitiveHasValue' in web, false);

    const persisted = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(persisted.dlOptions.convert, false);
  });

  it('保存请求头时占位符表示不修改，显式删除的行才会被移除', async () => {
    const configPath = join(base, 'headers-config.json');
    const fakeCfg = {
      webOptions: { maxDownloads: 3 },
      dlOptions: { saveDir: '/tmp/dl', headers: 'Referer: https://a.com\nCookie: SESSDATA=abc' },
    };
    const fakeThis = {
      cfg: fakeCfg,
      options: { configPath },
      ffmpegManager: { invalidateCache() {} },
    };

    // 前端回显的脱敏文本原样提交：安全头更新，私密头保留服务端原值
    await DLServer.prototype.saveConfig.call(
      fakeThis as never,
      { headers: 'Referer: https://b.com\nCookie: ***' } as never,
      configPath
    );
    assert.equal(fakeCfg.dlOptions.headers, 'Referer: https://b.com\nCookie: SESSDATA=abc');

    // 显式删除 Cookie 行后，私密头随之删除
    await DLServer.prototype.saveConfig.call(fakeThis as never, { headers: 'Referer: https://b.com' } as never, configPath);
    assert.equal(fakeCfg.dlOptions.headers, 'Referer: https://b.com');
  });
});
