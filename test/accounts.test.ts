import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { REDACTED_VALUE } from '../src/lib/credentials';
import { CredentialsManager } from '../src/server/credentials-manager';
import { registerAccountRouters } from '../src/server/routes/accounts';
import { type CacheItem, sanitizeTaskItem } from '../src/server/task-store';
import type { AccountProfile } from '../src/types/contract';

describe('账号库', () => {
  let base: string;
  let manager: CredentialsManager;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-accounts-'));
    manager = new CredentialsManager(join(base, 'accounts.json'));
    manager.load();
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('保存账号后对外只暴露 Cookie 名称', async () => {
    const profile = await manager.upsert({ site: 'weibo', cookie: 'SUB=abc; SUBP=def', label: '我的微博' });

    assert.equal(profile.site, 'weibo');
    assert.equal(profile.label, '我的微博');
    assert.equal(profile.status, 'unknown');
    assert.deepEqual(profile.cookieNames, ['SUB', 'SUBP']);
    assert.equal('cookies' in profile, false);
    // id 是随机 UUID（hex 字符），可能随机包含与 Cookie 值相同的子串（如 abc），排除后再断言
    assert.equal(JSON.stringify({ ...profile, id: '' }).includes('abc'), false);
  });

  it('账号库文件保存 Cookie 明文（POSIX 下权限为 0600）', async () => {
    const file = join(base, 'accounts.json');
    const content = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(content.accounts.length, 1);
    assert.equal(content.accounts[0].cookies[0].value, 'abc');
    if (process.platform !== 'win32') {
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    }
  });

  it('Cookie 为空时报错', async () => {
    await assert.rejects(() => manager.upsert({ site: 'weibo', cookie: '   ' }), /cookie/i);
    await assert.rejects(() => manager.upsert({ site: 'unknown' as never, cookie: 'a=1' }), /site|站点/i);
  });

  it('按 id、站点名与目标域名选择账号', async () => {
    const [profile] = manager.list();

    assert.equal(manager.resolve(profile.id, 'https://example.com')?.id, profile.id);
    assert.equal(manager.resolve('weibo', 'https://example.com')?.id, profile.id);
    assert.equal(manager.resolve(undefined, 'https://weibo.com/tv/show/1')?.id, profile.id);
    assert.equal(manager.resolve(undefined, 'https://www.bilibili.com/video/BV1'), undefined);
    assert.equal(manager.resolve('missing', 'https://weibo.com'), undefined);
    assert.equal(manager.resolve(undefined, 'not-a-url'), undefined);
  });

  it('指定 id 时更新已有账号，删除后不再匹配', async () => {
    const [profile] = manager.list();
    const updated = await manager.upsert({ id: profile.id, site: 'weibo', cookie: 'SUB=new' });

    assert.equal(updated.id, profile.id);
    assert.deepEqual(updated.cookieNames, ['SUB']);
    assert.equal(manager.list().length, 1);

    assert.equal(await manager.remove(profile.id), true);
    assert.equal(manager.list().length, 0);
    assert.equal(await manager.remove(profile.id), false);
  });

  it('重新加载后账号仍在', async () => {
    await manager.upsert({ site: 'weibo', cookie: 'SUB=abc' });
    const reloaded = new CredentialsManager(join(base, 'accounts.json'));
    reloaded.load();
    assert.equal(reloaded.list().length, 1);
    assert.deepEqual(reloaded.list()[0].cookieNames, ['SUB']);
  });

  it('编辑已有账号时可只改备注名并保留原 Cookie', async () => {
    const [profile] = manager.list();
    const updated = await manager.upsert({ id: profile.id, site: profile.site, label: '仅改备注' });
    assert.equal(updated.id, profile.id);
    assert.equal(updated.label, '仅改备注');
    assert.deepEqual(updated.cookieNames, profile.cookieNames);
  });

  it('结构化 Cookie 导入保留域、路径与过期时间', async () => {
    const profile = await manager.upsert({
      site: 'weibo',
      cookies: [
        { name: 'SUB', value: 'v1', domain: '.weibo.com', path: '/', secure: true, expires: 1893456000, httpOnly: true },
        { name: 'SUBP', value: 'v2', domain: 'weibo.com' },
      ],
    });

    assert.deepEqual(profile.cookieNames, ['SUB', 'SUBP']);
    assert.equal(profile.expiresAt, 1893456000);
    assert.equal(JSON.stringify(profile).includes('v1'), false);

    const file = JSON.parse(await readFile(join(base, 'accounts.json'), 'utf8'));
    const record = file.accounts.find((item: { id: string }) => item.id === profile.id);
    assert.equal(record.cookies[0].domain, '.weibo.com');
    assert.equal(record.cookies[0].secure, true);
    assert.equal(record.cookies[0].expires, 1893456000);
    assert.equal(record.cookies[1].domain, 'weibo.com');
    assert.equal(record.cookies[1].path, '/');
    assert.equal(record.cookies[1].expires, 0);

    await manager.remove(profile.id);
  });
});

describe('默认账号选择策略', () => {
  let base: string;
  let manager: CredentialsManager;

  const wait = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-accounts-default-'));
    manager = new CredentialsManager(join(base, 'accounts.json'));
    manager.load();
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('未设默认时取站点内最近更新的账号', async () => {
    const first = await manager.upsert({ site: 'weibo', cookie: 'SUB=a', label: 'A' });
    await wait();
    const second = await manager.upsert({ site: 'weibo', cookie: 'SUB=b', label: 'B' });

    assert.equal(manager.resolve(undefined, 'https://weibo.com/tv/show/1')?.id, second.id);
    assert.equal(manager.resolve('weibo', 'https://example.com')?.id, second.id);
    assert.equal(first.id === second.id, false);
  });

  it('默认账号优先于最近更新，显式 id 优先级最高', async () => {
    const [first, second] = manager.list();
    await manager.setDefault(first.id);

    assert.equal(manager.list().find(item => item.id === first.id)?.isDefault, true);
    assert.equal(manager.resolve(undefined, 'https://weibo.com/tv/show/1')?.id, first.id);
    assert.equal(manager.resolve('weibo', 'https://example.com')?.id, first.id);
    // 任务显式指定账号时不受默认账号影响
    assert.equal(manager.resolve(second.id, 'https://weibo.com')?.id, second.id);
  });

  it('设置新默认会清除同站点旧默认，取消后回退最近更新', async () => {
    const [first, second] = manager.list();
    await manager.setDefault(second.id);

    assert.equal(manager.list().filter(item => item.isDefault).length, 1);
    assert.equal(manager.resolve(undefined, 'https://weibo.com')?.id, second.id);

    await manager.setDefault(second.id, false);
    assert.equal(
      manager.list().some(item => item.isDefault),
      false
    );
    assert.equal(manager.resolve(undefined, 'https://weibo.com')?.id, second.id);
    assert.notEqual(first.id, second.id);
  });

  it('保存时可直接指定默认状态', async () => {
    const [first] = manager.list();
    await manager.upsert({ id: first.id, site: 'weibo', cookie: 'SUB=a', isDefault: true });
    assert.equal(manager.resolve(undefined, 'https://weibo.com')?.id, first.id);

    await manager.upsert({ id: first.id, site: 'weibo', cookie: 'SUB=a', isDefault: false });
    assert.equal(
      manager.list().some(item => item.isDefault),
      false
    );
  });

  it('未知站点名与无匹配域名时不注入账号', async () => {
    assert.equal(manager.resolve('unknown-site', 'https://weibo.com'), undefined);
    assert.equal(manager.resolve(undefined, 'https://www.bilibili.com/video/BV1'), undefined);
    assert.equal(manager.resolve(undefined, 'not-a-url'), undefined);
  });

  it('修改已设为默认的账号站点时，新站点仍只保留一个默认账号', async () => {
    const [first, second] = manager.list();
    await manager.upsert({ id: first.id, site: 'weibo', cookie: 'SUB=a', isDefault: true });
    const bili = await manager.upsert({ site: 'bilibili', cookie: 'SESSDATA=v', isDefault: true });
    await manager.upsert({ id: first.id, site: 'bilibili', cookie: 'SESSDATA=v2' });
    const defaults = manager.list().filter(item => item.site === 'bilibili' && item.isDefault);
    assert.equal(defaults.length, 1);
    assert.equal(defaults[0].id, first.id);
    assert.notEqual(first.id, bili.id);
    assert.equal(manager.list().find(item => item.id === second.id)?.isDefault, false);
  });
});

describe('账号告警', () => {
  let base: string;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-accounts-warn-'));
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const createManager = (file = 'accounts.json') => {
    const manager = new CredentialsManager(join(base, file));
    manager.load();
    return manager;
  };

  it('显式指定但不存在的账号产生告警', () => {
    const { account, warnings } = createManager('empty.json').resolveWithWarnings('missing-id', 'https://weibo.com');

    assert.equal(account, undefined);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /missing-id/);
  });

  it('账号登录态已过期时产生告警', async () => {
    // 直接落盘 status=expired 的账号，避免依赖网络校验
    await writeFile(
      join(base, 'expired.json'),
      JSON.stringify({
        version: 1,
        accounts: [
          {
            id: 'a1',
            site: 'weibo',
            label: 'WB',
            status: 'expired',
            createdAt: 1,
            updatedAt: 1,
            cookies: [{ name: 'SUB', value: 'v', domain: '.weibo.com', path: '/' }],
          },
        ],
      })
    );

    const { account, warnings } = createManager('expired.json').resolveWithWarnings('a1', 'https://weibo.com');
    assert.equal(account?.status, 'expired');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /WB/);
  });

  it('未指定账号且站点没有账号时不告警', () => {
    const { account, warnings } = createManager('empty.json').resolveWithWarnings(undefined, 'https://weibo.com');
    assert.equal(account, undefined);
    assert.deepEqual(warnings, []);
  });

  it('正常账号不告警', async () => {
    const manager = createManager('active.json');
    const profile = await manager.upsert({ site: 'weibo', cookie: 'SUB=v' });
    const { account, warnings } = manager.resolveWithWarnings(profile.id, 'https://weibo.com');

    assert.equal(account?.id, profile.id);
    assert.deepEqual(warnings, []);
  });
});

describe('账号巡检', () => {
  let base: string;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-accounts-patrol-'));
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const writeAccounts = async (file: string, accounts: unknown[]) => {
    await writeFile(join(base, file), JSON.stringify({ version: 1, accounts }));
    const manager = new CredentialsManager(join(base, file));
    manager.load();
    return manager;
  };

  it('Cookie 已过期时直接标记为过期，无需网络', async () => {
    const manager = await writeAccounts('expired-cookie.json', [
      {
        id: 'w1',
        site: 'weibo',
        label: 'WB',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        cookies: [{ name: 'SUB', value: 'v', domain: '.weibo.com', path: '/', expires: Math.floor(Date.now() / 1000) - 60 }],
      },
    ]);

    const result = await manager.patrol();
    assert.equal(result.changed, true);
    assert.equal(manager.list()[0].status, 'expired');
  });

  it('刚校验过的账号不会被重复校验', async () => {
    const manager = await writeAccounts('fresh.json', [
      {
        id: 'b1',
        site: 'bilibili',
        label: 'Bili',
        status: 'active',
        checkedAt: Date.now(),
        createdAt: 1,
        updatedAt: 1,
        // 会话 Cookie：没有过期时间，不触发重新校验
        cookies: [{ name: 'SESSDATA', value: 'v', domain: '.bilibili.com', path: '/' }],
      },
    ]);

    const result = await manager.patrol();
    assert.deepEqual(result.checked, []);
    assert.equal(result.changed, false);
    assert.equal(manager.list()[0].status, 'active');
  });

  it('手动 check 只更新 checkedAt，不改变 updatedAt', async () => {
    const manager = await writeAccounts('check-updated-at.json', [
      {
        id: 'w2',
        site: 'weibo',
        label: 'WB',
        status: 'unknown',
        createdAt: 1,
        updatedAt: 123,
        cookies: [{ name: 'SUB', value: 'v', domain: '.weibo.com', path: '/' }],
      },
    ]);
    const checked = await manager.check('w2');
    assert.equal(checked.updatedAt, 123);
    assert.ok(checked.checkedAt && checked.checkedAt > 1);
  });

  it('手动检查非 B 站过期 Cookie 时保持 expired，不会被重置为 unknown', async () => {
    const manager = await writeAccounts('check-expired-weibo.json', [
      {
        id: 'w1',
        site: 'weibo',
        label: 'WB',
        status: 'expired',
        createdAt: 1,
        updatedAt: 1,
        cookies: [{ name: 'SUB', value: 'v', domain: '.weibo.com', path: '/', expires: Math.floor(Date.now() / 1000) - 60 }],
      },
    ]);

    const checked = await manager.check('w1');
    assert.equal(checked.status, 'expired');
    assert.equal(manager.list()[0].status, 'expired');
  });
});

describe('账号接口', () => {
  let base: string;
  let server: import('node:http').Server;
  let port: number;
  let manager: CredentialsManager;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-accounts-api-'));
    manager = new CredentialsManager(join(base, 'accounts.json'));
    manager.load();

    const app = express();
    app.use(express.json());
    registerAccountRouters(app, { credentialsManager: manager });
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

  const call = async (path: string, body?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: res.status,
      body: (await res.json()) as { code: number; message?: string; data?: AccountProfile[] },
    };
  };

  it('保存、列表、删除账号，且响应不含 Cookie 明文', async () => {
    const saved = await call('/api/accounts', { site: 'weibo', cookie: 'SUB=secret-value', label: 'wb' });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.code, 0);
    assert.equal(JSON.stringify(saved.body).includes('secret-value'), false);

    const list = await call('/api/accounts');
    assert.equal(list.body.data?.length, 1);

    const id = list.body.data?.[0].id as string;
    const removed = await call('/api/accounts/delete', { id });
    assert.equal(removed.body.code, 0);

    const empty = await call('/api/accounts');
    assert.equal(empty.body.data?.length, 0);
  });

  it('参数无效时返回 400', async () => {
    const invalid = await call('/api/accounts', { site: 'weibo', cookie: '' });
    assert.equal(invalid.status, 400);

    const missing = await call('/api/accounts/delete', { id: 'nope' });
    assert.equal(missing.status, 404);
  });
});

describe('任务脱敏', () => {
  const item = {
    url: 'https://www.bilibili.com/video/BV1',
    status: 'resume',
    options: { headers: 'Referer: https://www.bilibili.com/\nCookie: SESSDATA=abc', accountId: 'acc-1' },
    dlOptions: {
      headers: { referer: 'https://www.bilibili.com/', cookie: 'SESSDATA=abc', 'x-api-key': 'k' },
      cookies: [{ name: 'SESSDATA', value: 'abc', domain: '.bilibili.com' }],
    },
    workPoll: {},
  } as unknown as CacheItem;

  it('落盘快照去掉运行期 Cookie 但保留请求头明文', () => {
    const sanitized = sanitizeTaskItem(item);

    assert.equal('cookies' in sanitized.dlOptions!, false);
    assert.equal('workPoll' in sanitized, false);
    assert.equal((sanitized.dlOptions!.headers as Record<string, string>).cookie, 'SESSDATA=abc');
    assert.equal(sanitized.options!.accountId, 'acc-1');
  });

  it('对外快照脱敏请求头', () => {
    const sanitized = sanitizeTaskItem(item, { redact: true });
    const headers = sanitized.dlOptions!.headers as Record<string, string>;

    assert.equal(headers.referer, 'https://www.bilibili.com/');
    assert.equal(headers.cookie, REDACTED_VALUE);
    assert.equal(headers['x-api-key'], REDACTED_VALUE);
    assert.equal(sanitized.options!.headers, `Referer: https://www.bilibili.com/\nCookie: ${REDACTED_VALUE}`);
  });
});
