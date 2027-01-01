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
});
