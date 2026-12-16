import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  getCollectionDetail,
  normalizeCollectionApiInput,
  probeCollectionApi,
  searchCollection,
  searchCollectionSites,
} from '../src/lib/collection-search.js';
import { setLanguage } from '../src/lib/i18n.js';
import { SearchApiManager } from '../src/server/search-api-manager.js';

let server: Server;
let baseUrl = '';

function jsonResponse(res: import('node:http').ServerResponse, body: unknown) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function xmlResponse(res: import('node:http').ServerResponse, body: string) {
  res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8' });
  res.end(body);
}

const jsonList = [
  { vod_id: 101, vod_name: '示例影片', type_name: '剧情', vod_remarks: '更新至2集', vod_time: '2024-01-02 00:00:00' },
];
const jsonDetail = [
  {
    ...jsonList[0],
    vod_play_from: 'm3u8',
    vod_play_url: '第1集$http://example.com/1.m3u8#第2集$http://example.com/2.m3u8',
  },
];

const xmlList = `<rss version="5.1"><list page="1" pagecount="1" pagesize="20" recordcount="1">
  <video>
    <id>202</id>
    <name><![CDATA[XML & 测试]]></name>
    <type>动作</type>
    <note>HD</note>
    <time>2024-02-03</time>
  </video>
</list></rss>`;

const xmlDetail = `<rss version="5.1"><list page="1" pagecount="1" pagesize="20" recordcount="1">
  <video>
    <id>202</id>
    <name><![CDATA[XML 测试]]></name>
    <dl>
      <dd flag="m3u8"><![CDATA[第1集$http://example.com/3.m3u8#第2集$http://example.com/4.m3u8]]></dd>
    </dl>
  </video>
</list></rss>`;

before(async () => {
  setLanguage('zh-CN');
  server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const ac = url.searchParams.get('ac') || '';
    const wd = url.searchParams.get('wd');
    const ids = url.searchParams.get('ids');

    if (url.pathname === '/api.php/provide/vod/') {
      if (ids) {
        jsonResponse(res, { code: 1, total: 1, list: jsonDetail });
        return;
      }
      if (wd != null) {
        jsonResponse(res, { code: 1, total: jsonList.length, list: jsonList });
        return;
      }
      if (ac === 'list') {
        jsonResponse(res, { code: 1, total: 1, class: [{ type_id: 1, type_name: '剧情' }], list: jsonList });
        return;
      }
    }

    if (url.pathname === '/xml-provide/vod/') {
      if (ids) {
        xmlResponse(res, xmlDetail);
        return;
      }
      if (wd != null) {
        xmlResponse(res, xmlList);
        return;
      }
      if (ac === 'list') {
        xmlResponse(res, xmlList);
        return;
      }
    }

    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  setLanguage(null);
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('normalizeCollectionApiInput', () => {
  it('adds a protocol for a bare domain and normalizes provide/vod', () => {
    assert.equal(normalizeCollectionApiInput('api.example.com/api.php/provide/vod'), 'https://api.example.com/api.php/provide/vod/');
  });

  it('drops protocol control params while keeping custom params', () => {
    const url = normalizeCollectionApiInput('https://example.com/api.php/provide/vod/?ac=list&wd=x&key=abc');
    assert.equal(url, 'https://example.com/api.php/provide/vod/?key=abc');
  });

  it('rejects empty input', () => {
    assert.throws(() => normalizeCollectionApiInput('  '));
  });
});

describe('probeCollectionApi', () => {
  it('detects a JSON collection API from an explicit URL', async () => {
    const result = await probeCollectionApi(`${baseUrl}/api.php/provide/vod/`);
    assert.equal(result.api, `${baseUrl}/api.php/provide/vod/`);
    assert.equal(result.apiType, 'json');
    assert.equal(result.supportsSearch, true);
    assert.equal(result.supportsCollection, true);
    assert.equal(result.name, '127.0.0.1');
  });

  it('detects a JSON API from common paths when given only a domain', async () => {
    const result = await probeCollectionApi(baseUrl);
    assert.equal(result.api, `${baseUrl}/api.php/provide/vod/`);
    assert.equal(result.apiType, 'json');
    assert.equal(result.supportsSearch, true);
    assert.equal(result.supportsCollection, true);
  });

  it('detects an XML collection API', async () => {
    const result = await probeCollectionApi(`${baseUrl}/xml-provide/vod/`);
    assert.equal(result.apiType, 'xml');
    assert.equal(result.supportsSearch, true);
    assert.equal(result.supportsCollection, true);
  });

  it('fails with a readable error for an unavailable API', async () => {
    await assert.rejects(() => probeCollectionApi(`${baseUrl}/missing/`), /未探测到可用的采集 API 接口/);
  });
});

describe('collection search', () => {
  it('searches and reads detail from a JSON API', async () => {
    const list = await searchCollection(`${baseUrl}/api.php/provide/vod/`, '示例');
    assert.equal(list.length, 1);
    assert.equal(list[0].vod_name, '示例影片');

    const detail = await getCollectionDetail(`${baseUrl}/api.php/provide/vod/`, 101);
    assert.equal(detail.info.vod_name, '示例影片');
    assert.deepEqual(
      detail.episodes.map(item => item.url),
      ['http://example.com/1.m3u8', 'http://example.com/2.m3u8']
    );
  });

  it('searches and reads detail from an XML API', async () => {
    const list = await searchCollection(`${baseUrl}/xml-provide/vod/`, '测试');
    assert.equal(list.length, 1);
    assert.equal(list[0].vod_id, 202);
    assert.equal(list[0].vod_name, 'XML & 测试');
    assert.equal(list[0].type_name, '动作');
    assert.equal(list[0].vod_remarks, 'HD');

    const detail = await getCollectionDetail(`${baseUrl}/xml-provide/vod/`, 202);
    assert.equal(detail.info.vod_name, 'XML 测试');
    assert.deepEqual(
      detail.episodes.map(item => item.name),
      ['第1集', '第2集']
    );
    assert.deepEqual(
      detail.episodes.map(item => item.url),
      ['http://example.com/3.m3u8', 'http://example.com/4.m3u8']
    );
  });

  it('aggregates multiple sources and reports per-source failures', async () => {
    const result = await searchCollectionSites(
      [
        { id: 'a', name: 'JSON 源', api: `${baseUrl}/api.php/provide/vod/`, apiType: 'json' },
        { id: 'b', name: 'XML 源', api: `${baseUrl}/xml-provide/vod/`, apiType: 'xml' },
        { id: 'c', name: '失效源', api: `${baseUrl}/missing/`, apiType: 'json' },
      ],
      '测试'
    );

    assert.equal(result.items.length, 2);
    assert.deepEqual(
      result.items.map(item => item.api_id),
      ['a', 'b']
    );
    assert.equal(result.items[0].api_name, 'JSON 源');
    assert.equal(result.items[1].api_name, 'XML 源');
    assert.deepEqual(
      result.sources.map(source => [source.apiId, source.success, source.count]),
      [
        ['a', true, 1],
        ['b', true, 1],
        ['c', false, 0],
      ]
    );
    assert.ok(result.sources[2].error);
  });
});

describe('SearchApiManager', () => {
  it('persists CRUD operations and rejects duplicate APIs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm3u8dl-search-api-'));
    try {
      const filePath = join(dir, 'api-sites.json');
      const manager = new SearchApiManager(filePath);
      manager.load();

      const added = manager.add({
        name: '测试源',
        api: `${baseUrl}/api.php/provide/vod/`,
        apiType: 'json',
        supportsSearch: true,
        supportsCollection: true,
      });
      assert.equal(added.name, '测试源');
      assert.equal(manager.list().length, 1);
      assert.throws(() => manager.add({ api: `${baseUrl}/api.php/provide/vod/` }), /已存在/);

      const updated = manager.update(added.id, { name: '改名源', enabled: false });
      assert.equal(updated.name, '改名源');
      assert.equal(updated.enabled, false);

      const reloaded = new SearchApiManager(filePath);
      reloaded.load();
      assert.equal(reloaded.list().length, 1);
      assert.equal(reloaded.get(added.id)?.name, '改名源');

      assert.equal(reloaded.remove(added.id), true);
      assert.equal(reloaded.list().length, 0);
      assert.throws(() => reloaded.update(added.id, { name: 'x' }), /未找到/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
