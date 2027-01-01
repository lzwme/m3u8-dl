import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { getMissingQualities } from '../src/video-parser/parsers/bilibili/api';
import { parseSetCookieHeader, toQrLoginStatus } from '../src/video-parser/parsers/bilibili/login';
import { prepareCookieArgs } from '../src/video-parser/parsers/ytdlp-parser';

describe('B 站缺失画质', () => {
  it('列出接口声明支持但当前账号拿不到的画质', () => {
    const playUrl = {
      quality: 80,
      accept_quality: [80, 112, 120],
      support_formats: [
        { quality: 80, new_description: '高清 1080P' },
        { quality: 112, new_description: '高清 1080P60' },
        { quality: 120, display_desc: '4K 超清' },
      ],
    };

    assert.deepEqual(getMissingQualities(playUrl, new Set([80])), ['高清 1080P60', '4K 超清']);
    assert.deepEqual(getMissingQualities(playUrl, new Set([80, 112, 120])), []);
    assert.deepEqual(getMissingQualities({ quality: 80, accept_quality: [] }, new Set()), []);
  });
});

describe('B 站扫码登录 Cookie 解析', () => {
  it('解析 Set-Cookie 的域、路径、secure 与过期时间', () => {
    const now = Date.UTC(2026, 0, 1);
    const cookies = parseSetCookieHeader(
      [
        'SESSDATA=abc; Domain=.bilibili.com; Path=/; Secure; Max-Age=3600',
        'bili_jct=def; Path=/',
        'DedeUserID=123; Expires=Wed, 01 Jan 2027 00:00:00 GMT',
        'invalid-without-equals',
      ],
      now
    );

    assert.equal(cookies.length, 3);
    assert.deepEqual(cookies[0], {
      name: 'SESSDATA',
      value: 'abc',
      domain: '.bilibili.com',
      path: '/',
      secure: true,
      expires: Math.floor(now / 1000) + 3600,
    });
    // 缺省域归入 .bilibili.com，缺省过期时间视为会话 Cookie
    assert.equal(cookies[1].domain, '.bilibili.com');
    assert.equal(cookies[1].secure, false);
    assert.equal(cookies[1].expires, 0);
    assert.equal(cookies[2].expires, Math.floor(Date.parse('Wed, 01 Jan 2027 00:00:00 GMT') / 1000));
  });
});

describe('B 站扫码登录状态映射', () => {
  it('按官方返回码区分待扫码、已扫码、已过期与成功', () => {
    assert.equal(toQrLoginStatus(0), 'success');
    assert.equal(toQrLoginStatus(86090), 'scanned');
    assert.equal(toQrLoginStatus(86101), 'pending');
    assert.equal(toQrLoginStatus(86038), 'expired');
    assert.equal(toQrLoginStatus(86083), 'error');
  });
});

describe('yt-dlp Cookie 参数', () => {
  it('账号 Cookie 写成临时 Netscape 文件并可清理（POSIX 下权限为 0600）', async () => {
    const { args, cleanup } = await prepareCookieArgs('https://www.bilibili.com/video/BV1', {}, [
      { name: 'SESSDATA', value: 'abc', domain: '.bilibili.com', path: '/', secure: true, expires: 1893456000 },
    ]);

    assert.equal(args[0], '--cookies');
    const file = args[1];
    assert.match(await readFile(file, 'utf8'), /# Netscape HTTP Cookie File/);
    if (process.platform !== 'win32') {
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    }

    await cleanup();
    await assert.rejects(() => stat(file));
  });

  it('仅有请求头 Cookie 时按目标域名收窄作用域', async () => {
    const { args, cleanup } = await prepareCookieArgs('https://www.bilibili.com/video/BV1', { cookie: 'SESSDATA=abc' });
    const content = await readFile(args[1], 'utf8');

    assert.match(content, /\.bilibili\.com\tTRUE\t\/\tFALSE\t0\tSESSDATA\tabc/);
    await cleanup();
  });

  it('没有 Cookie 时不生成参数', async () => {
    const { args, cleanup } = await prepareCookieArgs('https://example.com', {});
    assert.deepEqual(args, []);
    await cleanup();
  });
});
