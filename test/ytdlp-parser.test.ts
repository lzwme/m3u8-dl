import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { getManagedYtDlpPath } from '../src/lib/ytdlp-manager.js';
import { mapYtDlpInfo, resolveYtDlpExecutable, resolveYtDlpFormat } from '../src/video-parser/parsers/ytdlp-parser.js';

describe('ytdlp-parser helpers', () => {
  const originalDsPath = process.env.DS_YTDLP_PATH;
  const originalYtDlpPath = process.env.YTDLP_PATH;

  afterEach(() => {
    if (originalDsPath === undefined) delete process.env.DS_YTDLP_PATH;
    else process.env.DS_YTDLP_PATH = originalDsPath;
    if (originalYtDlpPath === undefined) delete process.env.YTDLP_PATH;
    else process.env.YTDLP_PATH = originalYtDlpPath;
  });

  it('trims a custom executable path and ignores env fallbacks', () => {
    process.env.DS_YTDLP_PATH = '/env/ds-yt-dlp';
    assert.equal(resolveYtDlpExecutable('  /custom/yt-dlp  '), '/custom/yt-dlp');
  });

  it('falls back to env vars and then the default command for empty values', () => {
    process.env.DS_YTDLP_PATH = ' /ds-yt-dlp ';
    process.env.YTDLP_PATH = '/yt-dlp';
    assert.equal(resolveYtDlpExecutable(''), '/ds-yt-dlp');
    assert.equal(resolveYtDlpExecutable('   '), '/ds-yt-dlp');

    delete process.env.DS_YTDLP_PATH;
    assert.equal(resolveYtDlpExecutable(undefined), '/yt-dlp');

    delete process.env.YTDLP_PATH;
    // 无环境变量时：托管目录存在则用托管版本，否则回退到 PATH 中的 `yt-dlp`
    const managed = getManagedYtDlpPath();
    const expected = existsSync(managed) ? managed : 'yt-dlp';
    assert.equal(resolveYtDlpExecutable('  '), expected);
  });

  it('builds format selectors based on quality and ffmpeg availability', () => {
    assert.equal(resolveYtDlpFormat(undefined, true), 'bv*+ba/b');
    assert.equal(resolveYtDlpFormat(undefined, false), 'b[acodec!=none][vcodec!=none]/b');
    assert.equal(resolveYtDlpFormat('best', true), 'bv*+ba/b');
    assert.equal(resolveYtDlpFormat('worst', true), 'wv*+wa/w');
    assert.equal(resolveYtDlpFormat('worst', false), 'w[acodec!=none][vcodec!=none]/w');
    assert.equal(resolveYtDlpFormat(1080, true), 'bv*[height<=1080]+ba/b[height<=1080]/b');
    assert.equal(
      resolveYtDlpFormat('720p', false),
      'b[height<=720][acodec!=none][vcodec!=none]/b[height<=720]/b[acodec!=none][vcodec!=none]/b'
    );
  });

  it('maps single-file yt-dlp info to VideoInfo', () => {
    const info = mapYtDlpInfo(
      {
        title: 'demo',
        ext: '.webm',
        url: 'https://cdn.example/video.webm',
        uploader: 'alice',
        thumbnail: 'https://img.example/cover.jpg',
        timestamp: 1700000000,
        webpage_url: 'https://example.com/watch/1',
      },
      'https://example.com/fallback'
    );

    assert.ok(info);
    assert.equal(info.url, 'https://cdn.example/video.webm');
    assert.equal(info.audioUrl, undefined);
    assert.equal(info.title, 'demo');
    assert.equal(info.author, 'alice');
    assert.equal(info.cover, 'https://img.example/cover.jpg');
    assert.equal(info.time, 1700000000);
    assert.equal(info.referer, 'https://example.com/watch/1');
    assert.equal(info.ext, 'webm');
  });

  it('maps separate video and audio formats to url and audioUrl', () => {
    const info = mapYtDlpInfo(
      {
        id: 'vid-1',
        requested_formats: [
          { url: 'https://cdn.example/video.mp4', vcodec: 'avc1', acodec: 'none' },
          { url: 'https://cdn.example/audio.m4a', vcodec: 'none', acodec: 'mp4a' },
        ],
      },
      'https://example.com/page'
    );

    assert.ok(info);
    assert.equal(info.url, 'https://cdn.example/video.mp4');
    assert.equal(info.audioUrl, 'https://cdn.example/audio.m4a');
    assert.equal(info.title, 'vid-1');
    assert.equal(info.referer, 'https://example.com/page');
  });

  it('omits audioUrl when audio and video share the same url', () => {
    const info = mapYtDlpInfo({
      requested_formats: [{ url: 'https://cdn.example/same.mp4', vcodec: 'avc1', acodec: 'mp4a' }],
    });

    assert.ok(info);
    assert.equal(info.url, 'https://cdn.example/same.mp4');
    assert.equal(info.audioUrl, undefined);
  });

  it('ignores requested formats without codec info and returns null when no url exists', () => {
    const fallback = mapYtDlpInfo({
      url: 'https://cdn.example/info.mp4',
      requested_formats: [{ url: 'https://cdn.example/unknown' }],
    });
    assert.ok(fallback);
    assert.equal(fallback.url, 'https://cdn.example/info.mp4');

    assert.equal(mapYtDlpInfo({ title: 'missing url' }), null);
  });
});
