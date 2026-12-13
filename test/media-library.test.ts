import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { setLanguage } from '../src/lib/i18n.js';
import { applyMediaLibraryOptions } from '../src/lib/media-library.js';
import type { MediaLibraryOptions } from '../src/types/contract.js';
import type { M3u8DLOptions } from '../src/types/m3u8.js';

function makeOptions(library: MediaLibraryOptions, filename = 'ep1.mp4'): M3u8DLOptions {
  return { filename, library };
}

describe('applyMediaLibraryOptions', () => {
  // 报错文案随语言变化，固定为英文以保证断言稳定
  before(() => setLanguage('en'));
  after(() => setLanguage(null));

  it('leaves the filename untouched when no library options are given', () => {
    const options: M3u8DLOptions = { filename: 'ep1.mp4' };
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'ep1.mp4');
    assert.equal(options.library, undefined);
  });

  it('leaves the filename untouched when neither a series nor a template is given', () => {
    const options = makeOptions({});
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'ep1.mp4');
    // 未提供标题时仍会回填标题，便于后续生成 NFO
    assert.equal(options.library.episodeTitle, 'ep1');
  });

  it('applies the default template', () => {
    const options = makeOptions({ series: 'My Show' });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/ep1.mp4');
    assert.equal(options.library.episodeTitle, 'ep1');
  });

  it('uses the season/episode aware default template when an episode number is given', () => {
    const options = makeOptions({ series: 'My Show', season: 2, episode: 5 });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/Season 02/My Show - S02E05 - ep1.mp4');
  });

  it('renders every supported token of a custom template', () => {
    const options = makeOptions({
      series: 'My Show',
      template: '{series}/{season:02}/{episode:02} - {title} ({year}) [{author}]',
      season: 2,
      episode: 5,
      year: 2024,
      author: 'Me',
    });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/02/05 - ep1 (2024) [Me].mp4');
  });

  it('keeps an explicit episode title', () => {
    const options = makeOptions({ series: 'My Show', episodeTitle: 'Pilot' });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/Pilot.mp4');
  });

  it('rejects an unknown template token', () => {
    const options = makeOptions({ series: 'My Show', template: '{series}/{foo}' });
    assert.throws(() => applyMediaLibraryOptions(options), /Unknown media library naming variable: \{foo\}/);
  });

  it('rejects a template that produces an absolute path', () => {
    assert.throws(
      () => applyMediaLibraryOptions(makeOptions({ series: 'My Show', template: '/abs/{title}' })),
      /must produce a relative path/
    );
    assert.throws(
      () => applyMediaLibraryOptions(makeOptions({ series: 'My Show', template: 'C:/abs/{title}' })),
      /must produce a relative path/
    );
  });

  it('rejects a template that contains a ".." path segment', () => {
    assert.throws(
      () => applyMediaLibraryOptions(makeOptions({ series: 'My Show', template: '../{title}' })),
      /must not contain "\.\." path segments/
    );
    assert.throws(
      () => applyMediaLibraryOptions(makeOptions({ series: 'My Show', template: '{series}/../x' })),
      /must not contain "\.\." path segments/
    );
  });

  it('rejects a template that does not produce a file name', () => {
    assert.throws(() => applyMediaLibraryOptions(makeOptions({ series: 'My Show', template: '.' })), /must produce a file name/);
  });

  it('does not append a second extension when the template already ends with a video extension', () => {
    const options = makeOptions({ series: 'My Show', template: '{series}/{title}.mp4' });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/ep1.mp4');
  });

  it('appends the original extension when the template ends with a non extension suffix', () => {
    const options = makeOptions({ series: 'My Show', template: '{series}/{title}.导学课' });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/ep1.导学课.mp4');
  });

  it('falls back to .mp4 when the original filename has no extension', () => {
    const options = makeOptions({ series: 'My Show' }, 'ep1');
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/ep1.mp4');
  });

  it('replaces path separators inside the metadata values', () => {
    const options = makeOptions({ series: 'A/B' });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'A_B/ep1.mp4');
  });

  it('drops "." path segments', () => {
    const options = makeOptions({ series: 'My Show', template: './{series}/{title}' });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/ep1.mp4');
  });

  it('falls back to season 1 / episode 1 for non positive numbers', () => {
    const options = makeOptions({ series: 'My Show', season: 0, episode: 0 });
    applyMediaLibraryOptions(options);
    assert.equal(options.filename, 'My Show/Season 01/My Show - S01E01 - ep1.mp4');
  });
});
