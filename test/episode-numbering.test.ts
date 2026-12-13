import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyEpisodeNumbering } from '../src/lib/episode-numbering.js';
import type { M3u8DLOptions } from '../src/types/m3u8.js';

const base = (extra: Partial<M3u8DLOptions> = {}): M3u8DLOptions => ({
  filename: 'show.mp4',
  library: { series: '剧集', season: 1, episode: 1 },
  ...extra,
});

describe('applyEpisodeNumbering', () => {
  it('单个 url、单个源：不调整集号，也不改文件名', () => {
    const options = base();
    const result = applyEpisodeNumbering(options, { totalUrls: 1, totalSources: 1, offset: 0 });

    assert.equal(result.library?.episode, 1);
    assert.equal(result.filename, 'show.mp4');
  });

  it('多个 url、每个单源：集号按 offset 连续递增，文件名保持不变', () => {
    const options = base();
    const first = applyEpisodeNumbering(options, { totalUrls: 3, totalSources: 1, offset: 0 });
    const second = applyEpisodeNumbering(options, { totalUrls: 3, totalSources: 1, offset: 1 });
    const third = applyEpisodeNumbering(options, { totalUrls: 3, totalSources: 1, offset: 2 });

    assert.equal(first.library?.episode, 1);
    assert.equal(second.library?.episode, 2);
    assert.equal(third.library?.episode, 3);
    assert.equal(first.filename, 'show.mp4');
  });

  it('单个 url、多个源：集号与文件名后缀同步递增', () => {
    const options = base();
    const first = applyEpisodeNumbering(options, { totalUrls: 1, totalSources: 3, offset: 0 });
    const second = applyEpisodeNumbering(options, { totalUrls: 1, totalSources: 3, offset: 1 });
    const third = applyEpisodeNumbering(options, { totalUrls: 1, totalSources: 3, offset: 2 });

    assert.equal(first.library?.episode, 1);
    assert.equal(second.library?.episode, 2);
    assert.equal(third.library?.episode, 3);
    assert.equal(first.filename, 'show-1.mp4');
    assert.equal(second.filename, 'show-2.mp4');
    assert.equal(third.filename, 'show-3.mp4');
  });

  it('起始集号生效：以 base 为起点递增', () => {
    const options = base({ library: { series: '剧集', season: 1, episode: 5 } });
    const result = applyEpisodeNumbering(options, { totalUrls: 4, totalSources: 1, offset: 2 });

    assert.equal(result.library?.episode, 7);
  });

  it('不修改传入的 options（无副作用）', () => {
    const options = base();
    const result = applyEpisodeNumbering(options, { totalUrls: 3, totalSources: 3, offset: 1 });

    assert.equal(options.library?.episode, 1);
    assert.equal(options.filename, 'show.mp4');
    // library 必须是副本，否则多次调用会互相污染
    assert.notEqual(result.library, options.library);
  });

  it('没有 library 时不报错，集号不设置', () => {
    const options: M3u8DLOptions = { filename: 'show.mp4' };
    const result = applyEpisodeNumbering(options, { totalUrls: 3, totalSources: 1, offset: 2 });

    assert.equal(result.library, undefined);
    assert.equal(result.filename, 'show.mp4');
  });

  it('文件名没有扩展名时直接追加后缀', () => {
    const options = base({ filename: 'show' });
    const result = applyEpisodeNumbering(options, { totalUrls: 1, totalSources: 2, offset: 0 });

    assert.equal(result.filename, 'show-1');
  });

  it('文件名带点号后缀时只替换最后的扩展名', () => {
    const options = base({ filename: '第1讲.导学课.mp4' });
    const result = applyEpisodeNumbering(options, { totalUrls: 1, totalSources: 2, offset: 1 });

    assert.equal(result.filename, '第1讲.导学课-2.mp4');
  });

  it('未设置文件名时不做后缀处理', () => {
    const options: M3u8DLOptions = { library: { series: '剧集', episode: 1 } };
    const result = applyEpisodeNumbering(options, { totalUrls: 3, totalSources: 1, offset: 1 });

    assert.equal(result.filename, undefined);
    assert.equal(result.library?.episode, 2);
  });
});
