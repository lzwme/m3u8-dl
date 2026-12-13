import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectContainerType, getOutputExt, getSegmentExt, VIDEO_EXT_RE } from '../src/lib/container.js';

describe('detectContainerType', () => {
  it('detects fMP4 segments by extension', () => {
    assert.equal(detectContainerType('https://a.com/seg.m4s'), 'fmp4');
    assert.equal(detectContainerType('https://a.com/seg.mp4'), 'fmp4');
    assert.equal(detectContainerType('https://a.com/seg.m4a'), 'fmp4');
  });

  it('detects MPEG-TS segments by extension', () => {
    assert.equal(detectContainerType('https://a.com/seg.ts'), 'ts');
    assert.equal(detectContainerType('https://a.com/seg.m2ts'), 'ts');
    assert.equal(detectContainerType('https://a.com/seg.mts'), 'ts');
  });

  it('ignores the query string and the fragment', () => {
    assert.equal(detectContainerType('https://a.com/seg.ts?token=1'), 'ts');
    assert.equal(detectContainerType('https://a.com/seg.ts#part'), 'ts');
  });

  it('is case insensitive', () => {
    assert.equal(detectContainerType('https://a.com/SEG.MP4'), 'fmp4');
  });

  it('returns unknown for extensions it does not know', () => {
    assert.equal(detectContainerType('https://a.com/seg'), 'unknown');
    assert.equal(detectContainerType('https://a.com/seg.mkv'), 'unknown');
    assert.equal(detectContainerType(''), 'unknown');
  });
});

describe('getOutputExt', () => {
  it('always produces mp4 for fMP4, even without ffmpeg', () => {
    assert.equal(getOutputExt('fmp4', true), '.mp4');
    assert.equal(getOutputExt('fmp4', false), '.mp4');
  });

  it('falls back to ts for MPEG-TS when ffmpeg is unavailable', () => {
    assert.equal(getOutputExt('ts', true), '.mp4');
    assert.equal(getOutputExt('ts', false), '.ts');
  });

  it('treats an unknown container like MPEG-TS', () => {
    assert.equal(getOutputExt('unknown', true), '.mp4');
    assert.equal(getOutputExt('unknown', false), '.ts');
  });

  it('defaults to ts with ffmpeg support', () => {
    assert.equal(getOutputExt(), '.mp4');
  });
});

describe('getSegmentExt', () => {
  it('uses .m4s for fMP4 and .ts for MPEG-TS', () => {
    assert.equal(getSegmentExt('fmp4'), '.m4s');
    assert.equal(getSegmentExt('ts'), '.ts');
    assert.equal(getSegmentExt(), '.ts');
  });
});

describe('VIDEO_EXT_RE', () => {
  it('matches the known video extensions', () => {
    assert.equal(VIDEO_EXT_RE.test('foo.mp4'), true);
    assert.equal(VIDEO_EXT_RE.test('foo.MP4'), true);
    assert.equal(VIDEO_EXT_RE.test('foo.mkv'), true);
    assert.equal(VIDEO_EXT_RE.test('foo.m4s'), true);
    assert.equal(VIDEO_EXT_RE.test('foo.ts'), true);
  });

  it('does not treat a dotted suffix as an extension', () => {
    assert.equal(VIDEO_EXT_RE.test('foo.导学课'), false);
    assert.equal(VIDEO_EXT_RE.test('foo.v2'), false);
  });

  it('requires the extension to be at the end of the name', () => {
    assert.equal(VIDEO_EXT_RE.test('foo.mp4.txt'), false);
    assert.equal(VIDEO_EXT_RE.test('foo'), false);
  });
});
