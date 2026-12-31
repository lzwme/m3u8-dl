import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { applyGithubMirrorPrefix, isGithubUrl, resolveConfiguredMirrorPrefix, toGithubRawUrl } from '../src/lib/github-mirror.js';
import { setLanguage } from '../src/lib/i18n.js';
import {
  fetchRemoteConfig,
  normalizeImportedApiUrl,
  parseRemoteConfigText,
  resolveRemoteConfigRequestUrl,
} from '../src/lib/remote-config-import.js';
import { request } from '../src/lib/utils.js';
import { SearchApiManager } from '../src/server/search-api-manager.js';

let server: Server;
let mockBaseUrl = '';

before(async () => {
  setLanguage('zh-CN');
  server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const writeJson = (body: unknown) => {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === '/rc.json') {
      writeJson({
        apiSites: [
          { desc: '红牛', home: 'https://hongniuzy.net/help/', url: 'https://www.hongniuzy2.com/api.php/provide/vod/' },
          { desc: '无尽', url: 'https://api.wujinapi.me/api.php/provide/vod/', enable: 0, remark: '接口失败' },
          { url: 'bad' },
        ],
      });
      return;
    }
    if (url.pathname === '/latest.json') {
      writeJson({
        timestamp: '2026-12-30 23:29:02',
        resources: [
          { name: '新极品资源站', link: 'https://jipinvip1.com', api: 'https://jipinvip1.com/api.php/provide/vod/', status: 'ok' },
          { name: '魔都资源站', link: 'https://www.mdzyapi.com', api: 'https://www.mdzyapi.com/api.php/provide/vod/', status: 'down' },
          { name: '坏数据', api: 'javascript:alert(1)' },
        ],
      });
      return;
    }
    if (url.pathname === '/top-rated.json') {
      writeJson({
        timestamp: '2026-12-30 23:29:02',
        total: 2,
        data: [
          { name: '新极品资源站', api: 'https://jipinvip1.com/api.php/provide/vod/', rating: 4.8 },
          { name: '新极品资源站重复', api: 'https://jipinvip1.com/api.php/provide/vod/' },
          { name: '暴风资源站', api: 'https://bfzyapi.com/api.php/provide/vod/' },
        ],
      });
      return;
    }
    if (url.pathname === '/unrecognized.json') {
      writeJson({ hello: 'world' });
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end('{}');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  mockBaseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  setLanguage(null);
  await new Promise<void>(resolve => server.close(() => resolve()));
});

const localFetcher = async (target: string, timeout: number) => {
  const { buffer, response } = await request.get<unknown>(target, undefined, null, { timeout, rejectUnauthorized: false });
  const status = response?.statusCode || 0;
  if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
  return buffer.toString('utf8');
};

describe('github-mirror 导入地址拼接', () => {
  it('isGithubUrl 仅识别 ghproxy 支持的 GitHub 域名，不误判 github.io', () => {
    assert.equal(isGithubUrl('https://github.com/lzwme/m3u8-dl/raw/main/test/remote-config.json'), true);
    assert.equal(isGithubUrl('https://raw.githubusercontent.com/lzwme/m3u8-dl/main/test/remote-config.json'), true);
    assert.equal(isGithubUrl('https://api.github.com/repos/lzwme/m3u8-dl'), true);
    assert.equal(isGithubUrl('https://mylazily.github.io/ziyuanzhan/data/latest.json'), false);
    assert.equal(isGithubUrl('https://example.com/a.json'), false);
  });

  it('toGithubRawUrl 把 github.com/.../blob|raw 链接转成 raw.githubusercontent.com 地址', () => {
    assert.equal(
      toGithubRawUrl('https://github.com/lzwme/m3u8-dl/blob/main/test/remote-config.json'),
      'https://raw.githubusercontent.com/lzwme/m3u8-dl/main/test/remote-config.json'
    );
    assert.equal(
      toGithubRawUrl('https://github.com/lzwme/m3u8-dl/raw/main/test/remote-config.json'),
      'https://raw.githubusercontent.com/lzwme/m3u8-dl/main/test/remote-config.json'
    );
  });

  it('applyGithubMirrorPrefix 与全局配置解析', () => {
    const target = 'https://raw.githubusercontent.com/lzwme/m3u8-dl/main/test/remote-config.json';
    assert.equal(applyGithubMirrorPrefix(target, 'https://gh-proxy.org/'), `https://gh-proxy.org/${target}`);
    assert.equal(
      applyGithubMirrorPrefix('https://mylazily.github.io/x.json', 'https://gh-proxy.org/'),
      'https://mylazily.github.io/x.json'
    );
    const already = `https://gh-proxy.org/${target}`;
    assert.equal(applyGithubMirrorPrefix(already, 'https://gh-proxy.org/'), already);

    assert.equal(resolveConfiguredMirrorPrefix({ githubMirrorPrefix: 'gh-proxy' }), 'https://gh-proxy.org/');
    assert.equal(resolveConfiguredMirrorPrefix({ ffmpegMirrorPrefix: 'gh-proxy-com' }), 'https://gh-proxy.com/');
    assert.equal(resolveConfiguredMirrorPrefix({ githubMirrorPrefix: 'https://custom.example.com/' }), 'https://custom.example.com');
    assert.equal(resolveConfiguredMirrorPrefix({}), '');
  });

  it('resolveRemoteConfigRequestUrl：GitHub 链接自动转 raw 并加全局代理前缀，非 GitHub 保持原样', () => {
    const webOptions = { githubMirrorPrefix: 'gh-proxy' };
    assert.equal(
      resolveRemoteConfigRequestUrl('https://github.com/lzwme/m3u8-dl/blob/main/test/remote-config.json', webOptions),
      'https://gh-proxy.org/https://raw.githubusercontent.com/lzwme/m3u8-dl/main/test/remote-config.json'
    );
    assert.equal(
      resolveRemoteConfigRequestUrl('https://mylazily.github.io/ziyuanzhan/data/latest.json', webOptions),
      'https://mylazily.github.io/ziyuanzhan/data/latest.json'
    );
    assert.throws(() => resolveRemoteConfigRequestUrl('ftp://github.com/a', webOptions), /HTTP/);
    assert.throws(() => resolveRemoteConfigRequestUrl('', webOptions), /地址/);
  });
});

describe('远程配置 JSON 格式识别', () => {
  it('remote-config.json：apiSites 数组、url/desc/home/enable 字段', () => {
    const result = parseRemoteConfigText(
      JSON.stringify({ apiSites: [{ url: 'hongniuzy2.com/api.php/provide/vod/', desc: '红牛', enable: 1 }] })
    );
    assert.equal(result.format, 'remote-config');
    assert.equal(result.sites.length, 1);
    assert.equal(result.sites[0].name, '红牛');
    assert.equal(result.sites[0].api, 'https://hongniuzy2.com/api.php/provide/vod/');
    assert.equal(result.sites[0].enabled, true);
  });

  it('ziyuanzhan latest.json（resources 字段）与 top-rated.json（data 字段）', () => {
    const latest = parseRemoteConfigText(
      JSON.stringify({
        timestamp: '2026-12-30 23:29:02',
        resources: [
          { name: '新极品资源站', link: 'https://jipinvip1.com', api: 'https://jipinvip1.com/api.php/provide/vod/', status: 'ok' },
          { name: '魔都资源站', api: 'https://www.mdzyapi.com/api.php/provide/vod/', status: 'down' },
        ],
      })
    );
    assert.equal(latest.format, 'ziyuanzhan');
    assert.equal(latest.sites.length, 2);
    assert.equal(latest.sites[0].home, 'https://jipinvip1.com');
    assert.equal(latest.sites[1].enabled, false);

    const top = parseRemoteConfigText(
      JSON.stringify({
        timestamp: '2026-12-30 23:29:02',
        total: 1,
        data: [{ name: '暴风资源站', api: 'https://bfzyapi.com/api.php/provide/vod/', rating: 4.6 }],
      })
    );
    assert.equal(top.format, 'ziyuanzhan');
    assert.equal(top.sites[0].api, 'https://bfzyapi.com/api.php/provide/vod/');
  });

  it('拒绝非 JSON 与未识别的结构，兼容 UTF-8 BOM 与纯数组', () => {
    assert.throws(() => parseRemoteConfigText('<html>not json</html>'), /JSON/);
    assert.throws(() => parseRemoteConfigText('{"hello":1}'), /格式/);
    const withBom = parseRemoteConfigText('\uFEFF[{"api":"https://a.com/api.php/provide/vod/","title":"A站"}]');
    assert.equal(withBom.sites.length, 1);
    assert.equal(withBom.sites[0].name, 'A站');
  });

  it('normalizeImportedApiUrl 自动补协议并拒绝非法 URL', () => {
    assert.equal(normalizeImportedApiUrl('http://hongniuzy2.com/api.php/provide/vod/'), 'http://hongniuzy2.com/api.php/provide/vod/');
    assert.equal(normalizeImportedApiUrl('https://jipinvip1.com/api.php/provide/vod/'), 'https://jipinvip1.com/api.php/provide/vod/');
    assert.equal(normalizeImportedApiUrl('javascript:alert(1)'), '');
    assert.equal(normalizeImportedApiUrl('ht tp://bad url'), '');
  });
});

describe('fetchRemoteConfig 与批量导入集成', () => {
  const webOptions = {};

  it('解析远程配置并标记本地已存在项，执行导入后跳过重复', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'm3u8dl-rc-import-'));
    try {
      const manager = new SearchApiManager(join(dir, 'api-sites.json'));
      manager.load();
      manager.add({ name: '红牛已有', api: 'https://www.hongniuzy2.com/api.php/provide/vod/' });

      const previewRes = await fetchRemoteConfig(`${mockBaseUrl}/rc.json`, webOptions, localFetcher);
      assert.equal(previewRes.ok, true);
      assert.equal(previewRes.mirrorApplied, false);
      assert.equal(previewRes.sites?.length, 2);

      const existing = new Set(manager.list().map(s => s.api));
      const flags = previewRes.sites!.map(s => existing.has(s.api));
      assert.deepEqual(flags, [true, false]);

      const toImport = previewRes.sites!.filter(s => !existing.has(s.api));
      const result = manager.importSites(toImport.map(s => ({ name: s.name, api: s.api, enabled: s.enabled })));
      assert.equal(result.added.length, 1);
      assert.equal(result.added[0].enabled, false); // 远端 enable: 0
      assert.equal(manager.list().length, 2);

      const reloaded = new SearchApiManager(join(dir, 'api-sites.json'));
      reloaded.load();
      assert.equal(reloaded.list().length, 2);

      const again = manager.importSites(previewRes.sites!.map(s => ({ api: s.api, name: s.name })));
      assert.equal(again.added.length, 0);
      assert.equal(again.skipped.length, 2);

      const mixed = manager.importSites([{ api: '' }, { api: 'https://bfzyapi.com/api.php/provide/vod/', name: '暴风' }]);
      assert.equal(mixed.added.length, 1);
      assert.equal(mixed.failed.length, 1);
      assert.equal(manager.list().length, 3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('兼容 ziyuanzhan latest/top-rated 本地 mock 拉取', async () => {
    const latest = await fetchRemoteConfig(`${mockBaseUrl}/latest.json`, webOptions, localFetcher);
    assert.equal(latest.ok, true);
    assert.equal(latest.format, 'ziyuanzhan');
    assert.equal(latest.sites?.length, 2);
    assert.equal(latest.sites?.[1].enabled, false);

    const top = await fetchRemoteConfig(`${mockBaseUrl}/top-rated.json`, webOptions, localFetcher);
    assert.equal(top.ok, true);
    assert.equal(top.sites?.length, 2);
    assert.equal(top.sites?.[1].name, '暴风资源站');
  });

  it('对非 JSON 响应、404、空站点列表给出可读错误', async () => {
    const r1 = await fetchRemoteConfig(`${mockBaseUrl}/unrecognized.json`, webOptions, localFetcher);
    assert.equal(r1.ok, false);
    assert.match(r1.error || '', /格式/);

    const r2 = await fetchRemoteConfig(`${mockBaseUrl}/not-found.json`, webOptions, localFetcher);
    assert.equal(r2.ok, false);
    assert.match(r2.error || '', /404/);

    const r3 = await fetchRemoteConfig(`${mockBaseUrl}/empty.json`, webOptions, async () => JSON.stringify({ apiSites: [] }));
    assert.equal(r3.ok, false);
    assert.match(r3.error || '', /没有可用的采集站/);

    const r4 = await fetchRemoteConfig('not a valid url with spaces', webOptions, localFetcher);
    assert.equal(r4.ok, false);
  });
});
