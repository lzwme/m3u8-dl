import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { resolveCliAccounts } from '../src/cli-account';
import { getCookieHeaderForUrl } from '../src/lib/credentials';
import { CredentialsManager } from '../src/server/credentials-manager';

describe('CLI 账号解析', () => {
  let base = '';
  let manager: CredentialsManager;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-cli-account-'));
    const filePath = join(base, 'accounts.json');
    await writeFile(
      filePath,
      JSON.stringify({
        version: 1,
        accounts: [
          {
            id: 'b1',
            site: 'bilibili',
            label: 'B站默认',
            status: 'active',
            isDefault: true,
            createdAt: 1,
            updatedAt: 10,
            cookies: [{ name: 'SESSDATA', value: 'bili-default', domain: '.bilibili.com', path: '/' }],
          },
          {
            id: 'b2',
            site: 'bilibili',
            label: 'B站副号',
            status: 'active',
            createdAt: 1,
            updatedAt: 20,
            cookies: [{ name: 'SESSDATA', value: 'bili-alt', domain: '.bilibili.com', path: '/' }],
          },
          {
            id: 'w1',
            site: 'weibo',
            label: '微博账号',
            status: 'expired',
            createdAt: 1,
            updatedAt: 30,
            cookies: [{ name: 'SUB', value: 'weibo-sub', domain: '.weibo.com', path: '/' }],
          },
        ],
      })
    );
    manager = new CredentialsManager(filePath);
    manager.load();
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('未传 --account 时按目标域名匹配站点默认账号', () => {
    const resolved = resolveCliAccounts(manager, ['https://www.bilibili.com/video/BV1']);
    assert.equal(resolved.accountId, 'b1');
    assert.equal(resolved.explicitNotFound, undefined);
    assert.deepEqual(resolved.warnings, []);
    assert.equal(getCookieHeaderForUrl(resolved.cookies || [], 'https://www.bilibili.com/video/BV1'), 'SESSDATA=bili-default');
  });

  it('多域名 URL 合并各自账号 Cookie 并按作用域隔离，过期告警去重', () => {
    const resolved = resolveCliAccounts(manager, [
      'https://www.bilibili.com/video/BV1',
      'https://weibo.com/123/abc',
      'https://weibo.com/456/def',
    ]);

    assert.equal(resolved.accountId, undefined);
    assert.equal(resolved.warnings.length, 1);
    assert.match(resolved.warnings[0], /微博账号/);

    const biliCookie = getCookieHeaderForUrl(resolved.cookies || [], 'https://www.bilibili.com/video/BV1');
    assert.match(biliCookie, /SESSDATA=bili-default/);
    assert.doesNotMatch(biliCookie, /SUB=/);

    const weiboCookie = getCookieHeaderForUrl(resolved.cookies || [], 'https://weibo.com/123/abc');
    assert.match(weiboCookie, /SUB=weibo-sub/);
    assert.doesNotMatch(weiboCookie, /SESSDATA=/);
  });

  it('显式 --account 支持 id 或站点名，不存在时标记 explicitNotFound', () => {
    assert.equal(resolveCliAccounts(manager, ['https://www.bilibili.com/video/BV1'], 'b2').accountId, 'b2');
    assert.equal(resolveCliAccounts(manager, ['https://www.bilibili.com/video/BV1'], 'bilibili').accountId, 'b1');
    assert.equal(resolveCliAccounts(manager, ['https://www.bilibili.com/video/BV1'], 'missing').explicitNotFound, true);
  });

  it('目标站点无账号时不注入 Cookie 也不告警', () => {
    const resolved = resolveCliAccounts(manager, ['https://example.com/index.m3u8']);
    assert.equal(resolved.cookies, undefined);
    assert.deepEqual(resolved.warnings, []);
  });
});
