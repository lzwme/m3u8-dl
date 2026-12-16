import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FFMPEG_SOURCES, GH_PROXY_MIRRORS, getLatestFfmpegReleaseUrls } from '../src/lib/ffmpeg-manager.js';
import { FfmpegManager } from '../src/server/ffmpeg-manager.js';
import type { FfmpegProgress, FfmpegStatus } from '../src/types/contract.js';

const makeManager = (overrides: Partial<ConstructorParameters<typeof FfmpegManager>[0]> = {}) =>
  new FfmpegManager({
    cacheDir: process.cwd(),
    getConfiguredPath: () => '',
    getMirrorPrefix: () => '',
    ...overrides,
  });

describe('FfmpegManager', () => {
  it('下载源至少包含内置镜像，且每项都带 id/label/url', () => {
    const sources = makeManager().sources;

    assert.ok(sources.length > 0);
    for (const source of sources) {
      assert.ok(source.id, 'source.id 不能为空');
      assert.ok(source.label, 'source.label 不能为空');
      // /api/ffmpeg/sources 返回的是已展开的实际地址，不含占位符
      assert.ok(source.url.startsWith('https://'), `source.url 应为完整地址：${source.url}`);
      assert.ok(!source.url.includes('{release}'), `source.url 不应残留 {release}：${source.url}`);
      assert.ok(!source.url.includes('{filename}'), `source.url 不应残留 {filename}：${source.url}`);
    }
  });

  it('自定义加速前缀排在下载源首位', () => {
    const manager = makeManager({ getMirrorPrefix: () => 'https://mirror.example.com/gh-proxy' });
    const sources = manager.sources;

    assert.equal(sources[0].id, 'custom-prefix');
    assert.ok(sources[0].url.startsWith('https://mirror.example.com/gh-proxy'));
  });

  it('下载源与版本查询地址共用 GH_PROXY_MIRRORS 镜像前缀', () => {
    for (const mirror of GH_PROXY_MIRRORS) {
      const source = FFMPEG_SOURCES.find(item => item.id === mirror.id);
      assert.ok(source, `缺少镜像下载源 ${mirror.id}`);
      assert.ok(source.url.startsWith(mirror.prefix));
      assert.ok(source.url.includes('/eugeneware/ffmpeg-static/releases/download'));
    }

    const urls = getLatestFfmpegReleaseUrls();
    assert.ok(urls[0].startsWith('https://api.github.com/'));
    for (const mirror of GH_PROXY_MIRRORS) {
      assert.ok(
        urls.includes(`${mirror.prefix}api.github.com/repos/eugeneware/ffmpeg-static/releases/latest`),
        `缺少镜像版本查询地址 ${mirror.id}`
      );
    }
    assert.ok(urls.some(url => url.startsWith('https://gh-proxy.com/api.github.com/')));
  });

  it('状态对象符合契约形状', () => {
    const status: FfmpegStatus = makeManager().status;

    assert.equal(typeof status.available, 'boolean');
    assert.equal(typeof status.version, 'string');
    assert.equal(typeof status.path, 'string');
    assert.ok(['configured', 'managed', 'system', 'none'].includes(status.source));
    assert.equal(typeof status.managedPath, 'string');
    assert.equal(typeof status.managedExists, 'boolean');
  });

  it('resolveBin 对同一路径返回稳定结果（命中缓存不重复探测）', () => {
    const manager = makeManager();
    const first = manager.resolveBin('');
    const second = manager.resolveBin('');

    assert.equal(first, second);
  });

  it('invalidateCache 不抛错，之后仍可继续解析', () => {
    const manager = makeManager();
    manager.resolveBin('');
    manager.invalidateCache();

    assert.equal(typeof manager.resolveBin(''), 'string');
  });

  it('初始状态未在下载', () => {
    assert.equal(makeManager().isDownloading, false);
  });

  it('没有下载任务时 cancel 是安全的空操作', () => {
    assert.doesNotThrow(() => makeManager().cancel());
  });

  it('下载失败时通过 onProgress 广播错误，并复位下载状态', async () => {
    const progress: FfmpegProgress[] = [];
    const manager = makeManager({ onProgress: p => progress.push(p) });

    // 非法 URL 会在本地直接失败，不会发起真实网络请求
    manager.startDownload({ url: 'not-a-valid-url' }, 'en');
    assert.equal(manager.isDownloading, true);

    await new Promise<void>(resolve => {
      const timer = setInterval(() => {
        if (progress.some(p => p.status === 'error')) {
          clearInterval(timer);
          resolve();
        }
      }, 20);
    });

    assert.ok(
      progress.some(p => p.status === 'error'),
      '应广播 error 状态'
    );
    assert.equal(manager.isDownloading, false, '下载结束后应复位状态');
  });
});
