import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import {
  fetchCollectionList,
  getCollectionDetail,
  normalizeCollectionApiInput,
  probeCollectionApi,
  searchCollection,
  searchCollectionSites,
} from '../src/lib/collection-search.js';
import { setLanguage } from '../src/lib/i18n.js';
import { registerSearchRouters } from '../src/server/routes/search.js';
import { CredentialsManager } from '../src/server/credentials-manager.js';
import { SearchApiManager } from '../src/server/search-api-manager.js';

let server: Server;
let baseUrl = '';
let detailRequestCount = 0;
let listRequestCount = 0;

function jsonResponse(res: import('node:http').ServerResponse, body: unknown) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function xmlResponse(res: import('node:http').ServerResponse, body: string) {
  res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8' });
  res.end(body);
}

const jsonList = [{ vod_id: 101, vod_name: '示例影片', type_name: '剧情', vod_remarks: '更新至2集', vod_time: '2024-01-02 00:00:00' }];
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
      if (!ids) listRequestCount++;
      const pg = Number(url.searchParams.get('pg') || '1');
      const tId = url.searchParams.get('t');
      if (ids) {
        detailRequestCount++;
        jsonResponse(res, { code: 1, total: 1, list: jsonDetail });
        return;
      }
      if (wd != null) {
        if (ac === 'videolist') {
          jsonResponse(res, {
            code: 1,
            total: wd === '多页' ? 45 : jsonList.length,
            page: pg,
            pagecount: wd === '多页' ? 3 : 1,
            limit: 20,
            list: jsonDetail.map(item => ({
              ...item,
              vod_pic: 'https://img.example.com/poster.jpg',
              vod_actor: '张三,李四',
              vod_year: '2026',
            })),
          });
          return;
        }
        jsonResponse(res, { code: 1, total: jsonList.length, page: pg, pagecount: 1, list: jsonList });
        return;
      }
      if (ac === 'list' || ac === 'videolist') {
        const allRich: Array<Record<string, unknown>> = [
          {
            ...jsonList[0],
            type_id: 1,
            vod_pic: 'https://img.example.com/p1.jpg',
            vod_actor: '演员A 演员B',
            vod_director: '导演A',
            vod_year: '2025',
            vod_area: '中国大陆',
            vod_lang: '国语',
            vod_content: '<p>简介<b>内容</b></p>',
            vod_blurb: '精简简介',
            vod_douban_score: '8.5',
          },
          { ...jsonList[0], vod_id: 102, type_id: 2, type_name: '动作', vod_name: '动作片A' },
          { ...jsonList[0], vod_id: 103, type_id: 2, type_name: '动作', vod_name: '动作片B' },
        ].filter(item => (tId ? String(item.type_id) === tId : true));
        const pageItems = allRich.slice((pg - 1) * 1, pg * 1);
        jsonResponse(res, {
          code: 1,
          total: allRich.length,
          page: pg,
          pagecount: Math.max(1, Math.ceil(allRich.length / 1)),
          limit: 1,
          class:
            ac === 'list'
              ? [
                  { type_id: 1, type_pid: 0, type_name: '电视剧' },
                  { type_id: 2, type_pid: 1, type_name: '动作剧' },
                ]
              : undefined,
          list: pageItems,
        });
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

describe('富字段、分类与分页采集（苹果 CMS videolist / list）', () => {
  it('单源列表采集返回分类、分页信息与富字段（含简介 HTML 清洗与豆瓣分过滤）', async () => {
    const res = await fetchCollectionList({ id: 's1', name: '测试源', api: `${baseUrl}/api.php/provide/vod/` }, { page: 1 });
    assert.equal(res.total, 3);
    assert.equal(res.page, 1);
    assert.equal(res.pageCount, 3);
    assert.equal(res.items.length, 1);
    assert.equal(res.categories.length, 2);
    assert.equal(res.categories[1].type_pid, 1);

    const item = res.items[0];
    assert.equal(item.vod_pic, 'https://img.example.com/p1.jpg');
    assert.equal(item.vod_actor, '演员A 演员B');
    assert.equal(item.vod_director, '导演A');
    assert.equal(item.vod_year, '2025');
    assert.equal(item.vod_area, '中国大陆');
    assert.equal(item.vod_douban_score, '8.5');
    assert.equal(item.vod_blurb, '精简简介');
    assert.equal(item.vod_content, '简介 内容');
    assert.equal(item.api_id, 's1');
    assert.equal(item.api_name, '测试源');
  });

  it('按分类 type_id 过滤并请求第 2 页', async () => {
    const res = await fetchCollectionList({ id: 's1', name: '测试源', api: `${baseUrl}/api.php/provide/vod/` }, { page: 2, typeId: 2 });
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].type_name, '动作');
    assert.equal(res.page, 2);
  });

  it('聚合搜索支持分页元数据返回，且 ac=videolist 优先富字段', async () => {
    const res = await searchCollectionSites([{ id: 'a', name: '源A', api: `${baseUrl}/api.php/provide/vod/`, apiType: 'json' }], '多页', {
      page: 2,
    });
    assert.equal(res.items.length, 1);
    assert.equal(res.sources[0].page, 2);
    assert.equal(res.sources[0].pageCount, 3);
    assert.equal(res.sources[0].total, 45);
    assert.equal(res.items[0].vod_pic, 'https://img.example.com/poster.jpg');
    assert.equal(res.items[0].vod_actor, '张三,李四');
  });

  it('详情返回多线路分组 playGroups 与平铺 episodes，兼容旧调用方', async () => {
    const detail = await getCollectionDetail(`${baseUrl}/api.php/provide/vod/`, 101);
    assert.equal(detail.episodes.length, 2);
    assert.ok(Array.isArray(detail.playGroups));
    assert.equal(detail.playGroups.length, 1);
    assert.equal(detail.playGroups[0].source, 'm3u8');
    assert.equal(detail.playGroups[0].episodes[0].url, 'http://example.com/1.m3u8');
    // 详情路由传入 api 时 info.api_url 可用作前端回退
    assert.equal(detail.info.api_url, `${baseUrl}/api.php/provide/vod/`);
  });

  it('URL 归一化同时剔除 t 与 at 参数，避免复制带分类链接时拼接污染', () => {
    const url = normalizeCollectionApiInput('hongniuzy2.com/api.php/provide/vod/?ac=list&t=12&at=xml&pg=3&key=keep');
    assert.ok(!url.includes('ac='));
    assert.ok(!url.includes('t=12'));
    assert.ok(!url.includes('at=xml'));
    assert.ok(!url.includes('pg=3'));
    assert.ok(url.includes('key=keep'));
  });
});

describe('/api/search/list 与 /api/search/detail 缓存', () => {
  async function startRouterApp() {
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-cache');
      next();
    });
    registerSearchRouters(app, {
      cfg: { dlOptions: {}, webOptions: {} } as never,
      searchApiManager: new SearchApiManager(join(tmpdir(), 'm3u8-dl-detail-cache-test.json')),
      credentialsManager: new CredentialsManager(join(tmpdir(), 'm3u8-dl-detail-cache-test-accounts.json')),
    });

    const apiServer = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => apiServer.once('listening', resolve));
    const address = apiServer.address();
    assert.ok(address && typeof address === 'object');
    return {
      url: (path: string) => `http://127.0.0.1:${address.port}${path}`,
      close: () => new Promise<void>(resolve => apiServer.close(() => resolve())),
    };
  }

  function post(url: string, body: unknown) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }

  const api = () => `${baseUrl}/api.php/provide/vod/`;

  it('详情 1 小时内重复请求复用结果且不重复请求上游', async () => {
    const router = await startRouterApp();
    try {
      const url = router.url('/api/search/detail');
      const before = detailRequestCount;
      const first = await post(url, { api: api(), id: 101 });
      const second = await post(url, { api: api(), id: 101 });
      const firstData = await first.json();
      const secondData = await second.json();
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal(firstData.code, 0);
      assert.deepEqual(secondData, firstData);
      assert.equal(detailRequestCount, before + 1);
      assert.equal(second.headers.get('cache-control'), 'private, max-age=3600');

      const other = await post(url, { api: api(), id: 102 });
      assert.equal((await other.json()).code, 0);
      assert.equal(detailRequestCount, before + 2);
    } finally {
      await router.close();
    }
  });

  it('列表 1 分钟内重复请求复用结果且不重复请求上游', async () => {
    const router = await startRouterApp();
    try {
      const url = router.url('/api/search/list');
      const before = listRequestCount;
      const first = await post(url, { api: api(), page: 1 });
      const second = await post(url, { api: api(), page: 1 });
      const firstData = await first.json();
      const secondData = await second.json();
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal(firstData.code, 0);
      assert.deepEqual(secondData, firstData);
      const upstreamCalls = listRequestCount - before;
      assert.ok(upstreamCalls > 0);

      const other = await post(url, { api: api(), page: 2 });
      assert.equal((await other.json()).code, 0);
      assert.equal(listRequestCount - before, upstreamCalls * 2);
      assert.equal(second.headers.get('cache-control'), 'private, max-age=60');
    } finally {
      await router.close();
    }
  });
});
