import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type CookieEntry,
  getCookieHeaderForUrl,
  getCookieNames,
  getCookiesForUrl,
  getEarliestExpiry,
  isSafeHeader,
  mergeRedactedHeaderText,
  parseCookieText,
  parseHeaderLines,
  REDACTED_VALUE,
  redactHeaderText,
  resolveRequestHeaders,
  sanitizeOptionsForLog,
  toNetscapeCookies,
} from '../src/lib/credentials';

const BILI = '.bilibili.com';

describe('Cookie 解析', () => {
  it('解析 Cookie 头文本并归入默认域', () => {
    const cookies = parseCookieText('Cookie: SESSDATA=abc; bili_jct=def', BILI);
    assert.equal(cookies.length, 2);
    assert.deepEqual(cookies[0], { name: 'SESSDATA', value: 'abc', domain: BILI, path: '/', secure: false, expires: 0 });
    assert.equal(cookies[1].name, 'bili_jct');
  });

  it('支持不带前缀的多行粘贴，并忽略非 Cookie 请求头', () => {
    const cookies = parseCookieText('Referer: https://www.bilibili.com\nSESSDATA=abc\nbuvid3=x%3Ay', BILI);
    assert.deepEqual(getCookieNames(cookies), ['SESSDATA', 'buvid3']);
    assert.equal(cookies[1].value, 'x%3Ay');
  });

  it('解析 Netscape cookies.txt 并保留域与过期时间', () => {
    const text = [
      '# Netscape HTTP Cookie File',
      '#HttpOnly_.bilibili.com\tTRUE\t/\tTRUE\t1893456000\tSESSDATA\tabc',
      '.example.com\tTRUE\t/video\tFALSE\t0\tk\tv',
    ].join('\n');

    const cookies = parseCookieText(text, BILI);
    assert.equal(cookies.length, 2);
    assert.equal(cookies[0].domain, '.bilibili.com');
    assert.equal(cookies[0].secure, true);
    assert.equal(cookies[0].expires, 1893456000);
    assert.equal(cookies[1].path, '/video');
  });

  it('导出 Netscape 内容可被自身重新解析', () => {
    const cookies: CookieEntry[] = [{ name: 'SESSDATA', value: 'abc', domain: BILI, path: '/', secure: true, expires: 1893456000 }];
    const parsed = parseCookieText(toNetscapeCookies(cookies), BILI);
    assert.deepEqual(parsed, cookies);
  });
});

describe('Cookie 作用域匹配', () => {
  const cookies: CookieEntry[] = [
    { name: 'SESSDATA', value: 'abc', domain: BILI, path: '/' },
    { name: 'expired', value: 'x', domain: BILI, path: '/', expires: 1 },
    { name: 'secureOnly', value: 'x', domain: BILI, path: '/', secure: true },
    { name: 'scoped', value: 'x', domain: BILI, path: '/video' },
  ];

  it('只发给匹配的域名与路径', () => {
    const header = getCookieHeaderForUrl(cookies, 'https://api.bilibili.com/x/web-interface/nav');
    assert.equal(header, 'SESSDATA=abc; secureOnly=x');

    assert.equal(getCookieHeaderForUrl(cookies, 'https://upos-sz-mirrorcos.bilivideo.com/v/1.m4s'), '');
    assert.equal(getCookieHeaderForUrl(cookies, 'https://www.bilibili.com/'), 'SESSDATA=abc; secureOnly=x');
  });

  it('过期、secure 与路径限制生效', () => {
    const matched = getCookiesForUrl(cookies, 'https://www.bilibili.com/video/BV1');
    assert.deepEqual(
      matched.map(item => item.name),
      ['SESSDATA', 'secureOnly', 'scoped']
    );

    assert.deepEqual(
      getCookiesForUrl(cookies, 'http://www.bilibili.com/').map(item => item.name),
      ['SESSDATA']
    );
    assert.deepEqual(
      getCookiesForUrl(cookies, 'https://www.bilibili.com/x').map(item => item.name),
      ['SESSDATA', 'secureOnly']
    );
  });

  it('非法 URL 返回空', () => {
    assert.deepEqual(getCookiesForUrl(cookies, 'not-a-url'), []);
    assert.equal(getCookieHeaderForUrl(cookies, ''), '');
  });

  it('同名 Cookie 取路径更长者', () => {
    const list: CookieEntry[] = [
      { name: 'k', value: 'root', domain: BILI, path: '/' },
      { name: 'k', value: 'deep', domain: BILI, path: '/video' },
    ];
    assert.equal(getCookieHeaderForUrl(list, 'https://www.bilibili.com/video/BV1'), 'k=deep');
    assert.equal(getCookieHeaderForUrl(list, 'https://www.bilibili.com/other'), 'k=root');
  });

  it('统计最早过期时间', () => {
    assert.equal(getEarliestExpiry(cookies), 1);
    assert.equal(getEarliestExpiry([{ name: 'a', value: 'b', domain: BILI }]), undefined);
  });
});

describe('请求头脱敏与合并', () => {
  it('安全头白名单之外一律脱敏', () => {
    assert.equal(isSafeHeader('Referer'), true);
    assert.equal(isSafeHeader('cookie'), false);
    assert.equal(isSafeHeader('X-Api-Key'), false);

    const text = 'Referer: https://a.com\nCookie: SESSDATA=abc\nX-Api-Key: secret';
    assert.equal(redactHeaderText(text), `Referer: https://a.com\nCookie: ${REDACTED_VALUE}\nX-Api-Key: ${REDACTED_VALUE}`);
  });

  it('占位符或空值保存时保留服务端原值', () => {
    const existing = 'Referer: https://a.com\nCookie: SESSDATA=abc';
    assert.equal(
      mergeRedactedHeaderText(`Referer: https://b.com\nCookie: ${REDACTED_VALUE}`, existing),
      'Referer: https://b.com\nCookie: SESSDATA=abc'
    );
    assert.equal(mergeRedactedHeaderText('Referer: https://b.com\nCookie:', existing), 'Referer: https://b.com\nCookie: SESSDATA=abc');
  });

  it('显式删除某行时私密头随之删除', () => {
    assert.equal(
      mergeRedactedHeaderText('Referer: https://a.com', 'Referer: https://a.com\nCookie: SESSDATA=abc'),
      'Referer: https://a.com'
    );
  });

  it('提交新值时覆盖原值', () => {
    assert.equal(mergeRedactedHeaderText('Cookie: new', 'Cookie: old'), 'Cookie: new');
  });

  it('同名请求头后者覆盖前者（保留首次出现的键名大小写）', () => {
    assert.deepEqual(parseHeaderLines('Cookie: a\ncookie: b'), [{ key: 'Cookie', value: 'b' }]);
  });
});

describe('日志脱敏选项', () => {
  it('移除结构化 Cookie/敏感字段并脱敏请求头', () => {
    const sanitized = sanitizeOptionsForLog({
      url: 'https://example.com/a.m3u8',
      cookies: [{ name: 'SESSDATA', value: 'secret' }],
      headers: { Cookie: 'SESSDATA=secret', Referer: 'https://example.com' },
      token: 'secret-token',
    })!;
    assert.equal('cookies' in sanitized, false);
    assert.equal('token' in sanitized, false);
    assert.deepEqual(sanitized.headers, { Cookie: REDACTED_VALUE, Referer: 'https://example.com' });
    assert.equal(JSON.stringify(sanitized).includes('secret'), false);
  });
});

describe('最终请求头解析', () => {
  const defaults = 'Referer: https://www.bilibili.com/\nCookie: SESSDATA=real';

  it('任务未填写时回退默认头', () => {
    assert.deepEqual(resolveRequestHeaders({ url: 'https://api.bilibili.com/x', defaultHeaders: defaults }), {
      referer: 'https://www.bilibili.com/',
      cookie: 'SESSDATA=real',
    });
  });

  it('任务显式提供空串时不使用默认头', () => {
    assert.deepEqual(resolveRequestHeaders({ url: 'https://api.bilibili.com/x', taskHeaders: '', defaultHeaders: defaults }), {});
  });

  it('任务头里的脱敏占位符还原为默认头的真实值', () => {
    const resolved = resolveRequestHeaders({
      url: 'https://api.bilibili.com/x',
      taskHeaders: `Referer: https://other.com\nCookie: ${REDACTED_VALUE}`,
      defaultHeaders: defaults,
    });

    assert.deepEqual(resolved, { referer: 'https://other.com', cookie: 'SESSDATA=real' });
  });

  it('账号 Cookie 只在匹配域名时注入，且任务显式 Cookie 优先', () => {
    const cookies: CookieEntry[] = [{ name: 'SESSDATA', value: 'account', domain: '.bilibili.com', path: '/' }];

    assert.deepEqual(resolveRequestHeaders({ url: 'https://api.bilibili.com/x', cookies }), { cookie: 'SESSDATA=account' });
    // CDN 等其它域名不注入账号 Cookie
    assert.deepEqual(resolveRequestHeaders({ url: 'https://upos-sz.bilivideo.com/v/1.m4s', cookies }), {});
    // 任务头显式写了 Cookie 时以任务为准
    assert.deepEqual(resolveRequestHeaders({ url: 'https://api.bilibili.com/x', taskHeaders: 'Cookie: SESSDATA=task', cookies }), {
      cookie: 'SESSDATA=task',
    });
  });
});
