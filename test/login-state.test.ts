import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { getMissingQualities } from '../src/video-parser/parsers/bilibili/api';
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

describe('yt-dlp Cookie 参数', () => {
  it('账号 Cookie 写成 0600 临时 Netscape 文件并可清理', async () => {
    const { args, cleanup } = await prepareCookieArgs('https://www.bilibili.com/video/BV1', {}, [
      { name: 'SESSDATA', value: 'abc', domain: '.bilibili.com', path: '/', secure: true, expires: 1893456000 },
    ]);

    assert.equal(args[0], '--cookies');
    const file = args[1];
    assert.match(await readFile(file, 'utf8'), /# Netscape HTTP Cookie File/);
    assert.equal((await stat(file)).mode & 0o777, 0o600);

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
