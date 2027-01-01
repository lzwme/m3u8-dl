import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const base = {
  url: 'https://cdn.example.com/video.m3u8',
  title: '测试视频',
  type: 'm3u8',
  headers: { referer: 'https://example.com/' },
};

describe('油猴抓取去重', () => {
  it('相同条目不触发更新', async () => {
    const { hasMediaLinkChanged, sameHeaders } = await import('../packages/m3u8-capture/src/link-diff.js');
    assert.equal(hasMediaLinkChanged(base, { ...base }), false);
    assert.equal(sameHeaders({ a: '1', b: '2' }, { b: '2', a: '1' }), true);
  });

  it('标题、类型或请求头变化才触发更新', async () => {
    const { hasMediaLinkChanged } = await import('../packages/m3u8-capture/src/link-diff.js');
    assert.equal(hasMediaLinkChanged(undefined, base), true);
    assert.equal(hasMediaLinkChanged(base, { ...base, title: '新标题' }), true);
    assert.equal(hasMediaLinkChanged(base, { ...base, type: 'mp4' }), true);
    assert.equal(hasMediaLinkChanged(base, { ...base, headers: { referer: 'https://other.com/' } }), true);
    assert.equal(hasMediaLinkChanged(base, { ...base, headers: {} }), true);
  });

  it('POST 提交项保留 Cookie 等认证头，只剔除传输噪音头', async () => {
    const { buildSubmitItems } = await import('../packages/m3u8-capture/src/submit-payload.js');
    const items = buildSubmitItems(
      [
        {
          url: 'https://cdn.example.com/a.m3u8',
          title: '第 1 集',
          pageUrl: 'https://example.com/play/1',
          headers: {
            Referer: 'https://example.com/',
            Cookie: 'SESSDATA=secret',
            Authorization: 'Bearer secret',
            'X-API-Key': 'secret',
            'User-Agent': 'UA',
            Accept: '*/*',
            'Sec-Fetch-Mode': 'cors',
            'Content-Length': '123',
          },
        },
      ],
      { captureHeaders: true, referer: 'https://example.com/' }
    );

    assert.equal(items.length, 1);
    assert.equal(items[0].filename, '第 1 集');
    assert.match(items[0].headers || '', /^cookie: .+$/m);
    assert.equal(items[0].headers?.includes('authorization: Bearer secret'), true);
    assert.equal(items[0].headers?.includes('x-api-key: secret'), true);
    assert.equal(items[0].headers?.includes('referer: https://example.com/'), true);
    assert.equal(items[0].headers?.includes('user-agent: UA'), true);
    assert.equal(items[0].headers?.includes('accept:'), false);
    assert.equal(items[0].headers?.includes('sec-fetch-mode'), false);
    assert.equal(items[0].headers?.includes('content-length'), false);

    const noHeaders = buildSubmitItems([{ url: 'https://cdn.example.com/a.m3u8' }], { captureHeaders: false, referer: '' });
    assert.equal(noHeaders[0].headers, undefined);
  });

  it('跳转模式 URL hash 中的请求头同样保留 Cookie，只剔除噪音头', async () => {
    const { buildJumpHeadersText } = await import('../packages/m3u8-capture/src/submit-payload.js');
    const text = decodeURIComponent(
      buildJumpHeadersText({ Referer: 'https://example.com/', Cookie: 'SESSDATA=secret-cookie', Accept: '*/*' }, 'https://fallback.com/')
    );

    assert.match(text, /^cookie: .+$/m);
    assert.match(text, /^referer: https:\/\/example\.com\/$/m);
    assert.equal(text.includes('accept:'), false);
  });
});
