import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filterCookiesByDomain, readBrowserCookies } from '../src/lib/browser-cookies';
import type { CookieEntry } from '../src/lib/credentials';

describe('浏览器 Cookie 过滤', () => {
  const cookies: CookieEntry[] = [
    { name: 'SESSDATA', value: 'a', domain: '.bilibili.com', path: '/' },
    { name: 'csrf', value: 's', domain: 'api.bilibili.com', path: '/' },
    { name: 'passport', value: 'p', domain: '.passport.bilibili.com', path: '/' },
    { name: 'SUB', value: 'b', domain: 'weibo.com', path: '/' },
    { name: 'buvid3', value: 'c', domain: '.bilivideo.com', path: '/' },
  ];

  it('只保留目标域（含子域）的 Cookie', () => {
    assert.deepEqual(
      filterCookiesByDomain(cookies, '.bilibili.com').map(item => item.name),
      ['SESSDATA', 'csrf', 'passport']
    );
    assert.deepEqual(
      filterCookiesByDomain(cookies, 'weibo.com').map(item => item.name),
      ['SUB']
    );
    assert.deepEqual(filterCookiesByDomain(cookies, ''), []);
  });
});

describe('读取浏览器 Cookie', () => {
  it('yt-dlp 不存在时给出可读错误', async () => {
    await assert.rejects(
      () =>
        readBrowserCookies({
          browser: 'chrome',
          url: 'https://www.bilibili.com',
          domain: '.bilibili.com',
          executable: '/nonexistent/yt-dlp-binary',
          timeout: 5000,
        }),
      /yt-dlp|not found|未检测到/i
    );
  });
});
