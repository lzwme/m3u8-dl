import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { ServerRuntimeConfig } from '../src/server/context';
import { buildDiagnosticBundle, redactLogLine, redactServerConfig } from '../src/server/diagnostics';

const baseCfg = {
  webOptions: {
    maxDownloads: 3,
    notifyType: 'webhook',
    notifyEvents: 'all',
    notifyWebhookUrl: 'https://hooks.example.com/secret',
    notifyBarkUrl: 'https://api.day.app/key',
    notifyTelegramToken: 'bot-token-123',
    notifyTelegramChatId: '42',
    notifyFeishuUrl: 'https://open.feishu.cn/hook',
    notifyWecomUrl: 'https://qyapi.weixin.qq.com/hook',
  },
  dlOptions: {
    aria2Secret: 'aria-secret',
    cookies: [{ name: 'SUB', value: 'cookie-in-config' }],
    headers: 'Cookie: SESSDATA=secret-cookie\nUser-Agent: Test UA\nAuthorization: Bearer abc',
  },
} as unknown as ServerRuntimeConfig;

describe('诊断包', () => {
  it('配置快照清空敏感字段并脱敏默认请求头', () => {
    const { data, hasValue } = redactServerConfig(baseCfg);
    assert.equal(data.notifyWebhookUrl, '');
    assert.equal(data.notifyTelegramToken, '');
    assert.equal(data.aria2Secret, '');
    assert.equal('cookies' in data, false);
    assert.equal(hasValue.notifyWebhookUrl, true);
    assert.equal(hasValue.notifyTelegramToken, true);
    const headers = String(data.headers);
    assert.ok(!headers.includes('secret-cookie'));
    assert.ok(!headers.includes('Bearer abc'));
    assert.ok(headers.includes('User-Agent: Test UA'));
  });

  it('日志行兜底脱敏 Cookie/Authorization/Token', () => {
    const line = 'req headers: Cookie: a=1; SESSDATA=xyz Authorization: Bearer t0k3n token=abc123';
    const redacted = redactLogLine(line);
    assert.ok(!redacted.includes('SESSDATA=xyz'));
    assert.ok(!redacted.includes('t0k3n'));
    assert.ok(!redacted.includes('abc123'));
  });

  it('日志兜底脱敏兼容 JSON/带引号与结构化 Cookie 对象', () => {
    const line = '{"cookie":"SESSDATA=json-leak","other":"keep"} {"name":"SESSDATA","value":"object-leak"} SESSDATA=\'quoted-leak\'';
    const redacted = redactLogLine(line);
    assert.ok(!redacted.includes('json-leak'));
    assert.ok(!redacted.includes('object-leak'));
    assert.ok(!redacted.includes('quoted-leak'));
  });

  it('完整脱敏包含空格的引号凭证值并保留其他日志内容', () => {
    const redacted = redactLogLine('SESSDATA=\'secret with spaces\' {"token":"abc def","keep":1}');
    assert.equal(redacted, 'SESSDATA=*** {"token":***,"keep":1}');
    assert.ok(!redacted.includes('secret with spaces'));
    assert.ok(!redacted.includes('abc def'));
  });

  it('微博 SUB 登录凭证不会进入诊断日志', () => {
    const redacted = redactLogLine("SUB=weibo-secret; SUBP=other { name: 'SUB', value: 'object-secret' }");
    assert.ok(!redacted.includes('weibo-secret'));
    assert.ok(!redacted.includes('object-secret'));
  });

  it('读取最新日志尾部并脱敏，诊断包不含 Cookie 明文', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'm3u8dl-diag-'));
    await writeFile(join(dir, 'M3U8DL_20260101.log'), 'old log line\n');
    await writeFile(join(dir, 'M3U8DL_20260102.log'), 'line1\nCookie: SESSDATA=leak\nline3\n');

    const bundle = await buildDiagnosticBundle({
      version: '1.0.0',
      cfg: baseCfg,
      host: '127.0.0.1',
      port: 6600,
      tokenConfigured: true,
      tasks: [{ url: 'https://example.com/a.m3u8', status: 'error', errmsg: 'HTTP 403' }],
      accounts: [
        {
          id: 'a1',
          site: 'bilibili',
          label: 'demo',
          status: 'active',
          cookieNames: ['SESSDATA'],
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      ffmpeg: {
        available: true,
        version: '6.1.1',
        path: 'ffmpeg',
        source: 'system',
        managedPath: '',
        managedExists: false,
        targetVersion: '',
      },
      ytDlp: {
        available: false,
        version: '',
        path: '',
        source: 'none',
        managedPath: '',
        managedExists: false,
        platformSupported: true,
        managedUpdatable: false,
      },
      logDir: dir,
      maxLogLines: 10,
    });

    assert.equal(bundle.app.node, process.version);
    assert.equal(bundle.logs.file, 'M3U8DL_20260102.log');
    assert.deepEqual(bundle.logs.lines, ['line1', 'Cookie: ***', 'line3']);
    const text = JSON.stringify(bundle);
    assert.ok(!text.includes('secret-cookie'));
    assert.ok(!text.includes('SESSDATA=leak'));
    assert.ok(!text.includes('bot-token-123'));
    assert.ok(!text.includes('aria-secret'));
    assert.equal(bundle.accounts[0].cookieNames[0], 'SESSDATA');
    assert.equal(bundle.tasks.length, 1);
  });
});
