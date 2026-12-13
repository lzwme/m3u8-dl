import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { selectAudioTrack, selectSubtitleTrack, selectVariant } from '../src/lib/parseM3u8.js';
import type { M3u8AudioTrack, M3u8SubtitleTrack, M3u8Variant } from '../src/types/m3u8.js';

const variants: M3u8Variant[] = [
  { uri: 'https://a.com/360.m3u8', bandwidth: 500_000, width: 640, height: 360 },
  { uri: 'https://a.com/720.m3u8', bandwidth: 2_000_000, width: 1280, height: 720 },
  { uri: 'https://a.com/1080.m3u8', bandwidth: 5_000_000, width: 1920, height: 1080 },
];

const audioTracks: M3u8AudioTrack[] = [
  { id: 'aud:zh', groupId: 'aud', name: 'Chinese', language: 'zh', uri: 'https://a.com/zh.m3u8', isDefault: true },
  { id: 'aud:en', groupId: 'aud', name: 'English', language: 'en', uri: 'https://a.com/en.m3u8', isDefault: false },
];

const subtitleTracks: M3u8SubtitleTrack[] = [
  { id: 'sub:zh', groupId: 'sub', name: 'Chinese', language: 'zh', uri: 'https://a.com/zh.vtt', isDefault: true, forced: false },
  { id: 'sub:en', groupId: 'sub', name: 'English', language: 'en', uri: 'https://a.com/en.vtt', isDefault: false, forced: false },
];

describe('selectVariant', () => {
  it('picks the highest bandwidth variant for best', () => {
    assert.equal(selectVariant(variants, 'best', 'en').uri, 'https://a.com/1080.m3u8');
    assert.equal(selectVariant(variants, 'high', 'en').uri, 'https://a.com/1080.m3u8');
    assert.equal(selectVariant(variants, undefined, 'en').uri, 'https://a.com/1080.m3u8');
    assert.equal(selectVariant(variants, '', 'en').uri, 'https://a.com/1080.m3u8');
  });

  it('picks the lowest bandwidth variant for worst', () => {
    assert.equal(selectVariant(variants, 'worst', 'en').uri, 'https://a.com/360.m3u8');
    assert.equal(selectVariant(variants, 'low', 'en').uri, 'https://a.com/360.m3u8');
  });

  it('is case insensitive and tolerates surrounding blanks', () => {
    assert.equal(selectVariant(variants, 'BEST', 'en').uri, 'https://a.com/1080.m3u8');
    assert.equal(selectVariant(variants, ' 1080 ', 'en').uri, 'https://a.com/1080.m3u8');
  });

  it('selects by vertical resolution', () => {
    assert.equal(selectVariant(variants, '1080', 'en').uri, 'https://a.com/1080.m3u8');
    assert.equal(selectVariant(variants, '1080p', 'en').uri, 'https://a.com/1080.m3u8');
    assert.equal(selectVariant(variants, '720', 'en').uri, 'https://a.com/720.m3u8');
  });

  it('selects by exact bandwidth when no variant matches the height', () => {
    assert.equal(selectVariant(variants, 2_000_000, 'en').uri, 'https://a.com/720.m3u8');
    assert.equal(selectVariant(variants, '2000000', 'en').uri, 'https://a.com/720.m3u8');
  });

  it('throws for an unknown quality', () => {
    assert.throws(() => selectVariant(variants, '4K', 'en'), /Quality 4k not found/);
    assert.throws(() => selectVariant(variants, 'abc', 'en'), /not found/);
  });

  it('does not mutate the variant list', () => {
    const before = variants.map(item => item.uri);
    selectVariant(variants, 'worst', 'en');
    assert.deepEqual(
      variants.map(item => item.uri),
      before
    );
  });
});

describe('selectAudioTrack', () => {
  it('auto selects the default track when no selector is given', () => {
    assert.equal(selectAudioTrack(audioTracks, undefined, 'en').id, 'aud:zh');
  });

  it('falls back to the first track when no track is flagged as default', () => {
    const tracks: M3u8AudioTrack[] = [{ ...audioTracks[1], isDefault: false }];
    assert.equal(selectAudioTrack(tracks, undefined, 'en').id, 'aud:en');
  });

  it('disables the external audio track for "none"', () => {
    assert.equal(selectAudioTrack(audioTracks, 'none', 'en'), undefined);
    assert.equal(selectAudioTrack(audioTracks, 'NONE', 'en'), undefined);
  });

  it('selects the default track for "default"', () => {
    assert.equal(selectAudioTrack(audioTracks, 'default', 'en').id, 'aud:zh');
  });

  it('matches by name, language or groupId:name', () => {
    assert.equal(selectAudioTrack(audioTracks, 'English', 'en').id, 'aud:en');
    assert.equal(selectAudioTrack(audioTracks, 'english', 'en').id, 'aud:en');
    assert.equal(selectAudioTrack(audioTracks, 'zh', 'en').id, 'aud:zh');
    assert.equal(selectAudioTrack(audioTracks, 'aud:en', 'en').id, 'aud:en');
    assert.equal(selectAudioTrack(audioTracks, 'AUD:EN', 'en').id, 'aud:en');
  });

  it('throws for an unknown selector', () => {
    assert.throws(() => selectAudioTrack(audioTracks, 'nope', 'en'), /Audio track nope not found/);
  });

  it('returns nothing when there is no track at all', () => {
    assert.equal(selectAudioTrack([], undefined, 'en'), undefined);
    assert.throws(() => selectAudioTrack([], 'nope', 'en'), /No external audio track available for nope/);
  });
});

describe('selectSubtitleTrack', () => {
  it('selects nothing when no selector is given, subtitles are opt in', () => {
    assert.equal(selectSubtitleTrack(subtitleTracks, undefined, 'en'), undefined);
  });

  it('disables the subtitle track for "none"', () => {
    assert.equal(selectSubtitleTrack(subtitleTracks, 'none', 'en'), undefined);
  });

  it('selects the default track for "default"', () => {
    assert.equal(selectSubtitleTrack(subtitleTracks, 'default', 'en').id, 'sub:zh');
  });

  it('matches by name, language or groupId:name', () => {
    assert.equal(selectSubtitleTrack(subtitleTracks, 'Chinese', 'en').id, 'sub:zh');
    assert.equal(selectSubtitleTrack(subtitleTracks, 'en', 'en').id, 'sub:en');
    assert.equal(selectSubtitleTrack(subtitleTracks, 'sub:en', 'en').id, 'sub:en');
  });

  it('throws for an unknown selector', () => {
    assert.throws(() => selectSubtitleTrack(subtitleTracks, 'nope', 'en'), /Subtitle nope not found/);
  });

  it('returns nothing when there is no track at all', () => {
    assert.equal(selectSubtitleTrack([], undefined, 'en'), undefined);
    assert.throws(() => selectSubtitleTrack([], 'nope', 'en'), /No subtitle track available for nope/);
  });
});
