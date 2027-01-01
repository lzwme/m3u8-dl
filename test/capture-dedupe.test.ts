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

  it('POST 提交项不携带 Cookie，仅传非敏感头与文件名', async () => {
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
          },
        },
      ],
      { captureHeaders: true, referer: 'https://example.com/' }
    );

    assert.equal(items.length, 1);
    assert.equal(items[0].filename, '第 1 集');
    assert.equal(items[0].headers?.includes('SESSDATA'), false);
    assert.equal(items[0].headers?.includes('Authorization'), false);
    assert.equal(items[0].headers?.includes('X-API-Key'), false);
    assert.equal(items[0].headers?.includes('Referer: https://example.com/'), true);
    assert.equal(items[0].headers?.includes('User-Agent: UA'), true);

    const noHeaders = buildSubmitItems([{ url: 'https://cdn.example.com/a.m3u8' }], { captureHeaders: false, referer: '' });
    assert.equal(noHeaders[0].headers, undefined);
  });

  it('抓取入口仅保留下载所需的安全请求头', async () => {
    const { filterSafeCaptureHeaders } = await import('../packages/m3u8-capture/src/safe-headers.js');
    assert.deepEqual(
      filterSafeCaptureHeaders({
        Referer: 'https://example.com/',
        Cookie: 'secret',
        Authorization: 'secret',
        'X-API-Key': 'secret',
        Accept: '*/*',
      }),
      { Referer: 'https://example.com/', Accept: '*/*' }
    );
  });
});
