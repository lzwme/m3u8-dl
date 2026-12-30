import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GH_PROXY_MIRRORS, getCustomMirrorSource, normalizeMirrorPrefix, resolveDownloadSources } from '../src/lib/github-mirror';

const YTDLP = { repoPath: 'yt-dlp/yt-dlp', assetPlaceholder: '{asset}' };

describe('github-mirror', () => {
  describe('normalizeMirrorPrefix', () => {
    it('补全协议并去掉尾部斜杠', () => {
      assert.equal(normalizeMirrorPrefix('gh-proxy.org/'), 'https://gh-proxy.org');
      assert.equal(normalizeMirrorPrefix('  https://gh-proxy.org//  '), 'https://gh-proxy.org');
    });

    it('非法输入返回空串', () => {
      assert.equal(normalizeMirrorPrefix(''), '');
      assert.equal(normalizeMirrorPrefix('   '), '');
    });
  });

  describe('getCustomMirrorSource', () => {
    it('空输入返回 null', () => {
      assert.equal(getCustomMirrorSource('', YTDLP), null);
    });

    it('纯代理前缀：拼完整 GitHub 地址且斜杠不丢失', () => {
      const r = getCustomMirrorSource('https://gh-proxy.org/', YTDLP);
      assert.equal(
        r?.url,
        'https://gh-proxy.org/https://github.com/yt-dlp/yt-dlp/releases/download/{release}/{asset}'
      );
    });

    it('含 github.com 的镜像根：只拼仓库路径', () => {
      const r = getCustomMirrorSource('https://gh-proxy.org/https://github.com', YTDLP);
      assert.equal(
        r?.url,
        'https://gh-proxy.org/https://github.com/yt-dlp/yt-dlp/releases/download/{release}/{asset}'
      );
    });

    it('完整发布目录：只拼版本与资产', () => {
      const r = getCustomMirrorSource('https://github.com/yt-dlp/yt-dlp/releases/download', YTDLP);
      assert.equal(r?.url, 'https://github.com/yt-dlp/yt-dlp/releases/download/{release}/{asset}');
    });

    it('协议缺失时自动补 https', () => {
      const r = getCustomMirrorSource('gh-proxy.org/', YTDLP);
      assert.ok(r?.url.startsWith('https://gh-proxy.org/'));
    });

    it('ffmpeg 形态的占位符同样适用', () => {
      const r = getCustomMirrorSource('https://gh-proxy.org/', {
        repoPath: 'eugeneware/ffmpeg-static',
        assetPlaceholder: '{filename}',
      });
      assert.equal(
        r?.url,
        'https://gh-proxy.org/https://github.com/eugeneware/ffmpeg-static/releases/download/{release}/{filename}'
      );
    });
  });

  describe('resolveDownloadSources', () => {
    const sources = [
      { id: 'a', label: 'A', url: 'a' },
      { id: 'b', label: 'B', url: 'b' },
      { id: 'c', label: 'C', url: 'c' },
    ];

    it('未指定时保持原顺序', () => {
      assert.deepEqual(
        resolveDownloadSources(sources).map(s => s.id),
        ['a', 'b', 'c']
      );
    });

    it('选中的源提到首位，其余保持相对顺序', () => {
      assert.deepEqual(
        resolveDownloadSources(sources, 'c').map(s => s.id),
        ['c', 'a', 'b']
      );
    });

    it('选中第一个时不改变顺序', () => {
      assert.deepEqual(
        resolveDownloadSources(sources, 'a').map(s => s.id),
        ['a', 'b', 'c']
      );
    });

    it('不存在的 id 保持原顺序', () => {
      assert.deepEqual(
        resolveDownloadSources(sources, 'zzz').map(s => s.id),
        ['a', 'b', 'c']
      );
    });

    it('不修改传入数组', () => {
      const input = [...sources];
      resolveDownloadSources(input, 'c');
      assert.deepEqual(
        input.map(s => s.id),
        ['a', 'b', 'c']
      );
    });
  });

  describe('GH_PROXY_MIRRORS', () => {
    it('id 唯一且 prefix 合法', () => {
      const ids = GH_PROXY_MIRRORS.map(m => m.id);
      assert.equal(new Set(ids).size, ids.length);
      for (const mirror of GH_PROXY_MIRRORS) {
        assert.ok(mirror.prefix.startsWith('https://'));
      }
    });
  });
});
