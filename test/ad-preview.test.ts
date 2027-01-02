import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { buildAdFilterStats, filterAdSegments } from '../src/lib/ad-filter';
import { hashToken } from '../src/server/auth';
import { DLServer } from '../src/server/download-server';
import { buildAdPreviewCacheKey } from '../src/server/routes/local';
import { adRangesToIgnoreSegments } from '../src/types/contract';
import type { TsItemInfo } from '../src/types/m3u8';

const TOKEN = 'ad-preview-token';

function makeSegments(): TsItemInfo[] {
  const segments: TsItemInfo[] = [];
  let timeline = 0;
  for (let i = 0; i < 12; i++) {
    segments.push({
      m3u8: 'https://cdn.test/v/index.m3u8',
      index: i,
      duration: 6,
      timeline,
      uri: `https://cdn.test/v/seg${String(i).padStart(4, '0')}.ts`,
      tsOut: `/tmp/seg${i}.ts`,
    });
    timeline += 6;
  }
  // 2 片异前缀广告，被前后正片编号无缝夹住
  for (let i = 0; i < 2; i++) {
    segments.push({
      m3u8: 'https://cdn.test/v/index.m3u8',
      index: 12 + i,
      duration: 3,
      timeline,
      uri: `/other/ad_dir/ad_part${i + 1}.ts`,
      tsOut: `/tmp/ad${i}.ts`,
    });
    timeline += 3;
  }
  for (let i = 12; i < 22; i++) {
    segments.push({
      m3u8: 'https://cdn.test/v/index.m3u8',
      index: 10 + i,
      duration: 6,
      timeline,
      uri: `https://cdn.test/v/seg${String(i).padStart(4, '0')}.ts`,
      tsOut: `/tmp/seg${i}.ts`,
    });
    timeline += 6;
  }
  return segments;
}

function makePlaylist(endList = true): string {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:0'];
  for (let i = 0; i < 12; i++) lines.push('#EXTINF:6,', `seg${String(i).padStart(4, '0')}.ts`);
  lines.push('#EXTINF:3,', '/other/ad_dir/ad_part1.ts');
  lines.push('#EXTINF:3,', '/other/ad_dir/ad_part2.ts');
  for (let i = 12; i < 22; i++) lines.push('#EXTINF:6,', `seg${String(i).padStart(4, '0')}.ts`);
  if (endList) lines.push('#EXT-X-ENDLIST');
  return lines.join('\n');
}

describe('广告过滤统计与下载前预检', () => {
  let mediaServer: Server;
  let dlServer: DLServer;
  let baseUrl = '';
  let mediaUrl = '';
  let tmpDir = '';

  before(async () => {
    process.env.DS_PROXY_MODE = 'disabled';
    process.env.DS_SITE_RULES_URL = 'off';
    mediaServer = createServer((req, res) => {
      const path = (req.url || '').split('?')[0];
      if (path === '/vod/index.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(makePlaylist());
        return;
      }
      if (path === '/live/index.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(makePlaylist(false));
        return;
      }
      if (path.endsWith('.ts')) {
        res.writeHead(200, { 'content-type': 'video/mp2t' });
        res.end(Buffer.from(`segment:${path}`));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>(resolve => mediaServer.listen(0, '127.0.0.1', resolve));
    const address = mediaServer.address();
    const mediaPort = typeof address === 'object' && address ? address.port : 0;
    mediaUrl = `http://127.0.0.1:${mediaPort}`;

    tmpDir = await mkdtemp(join(tmpdir(), 'm3u8dl-ad-preview-'));
    dlServer = new DLServer({ port: 0, host: '127.0.0.1', cacheDir: tmpDir, token: TOKEN });
    await dlServer.ready;
    baseUrl = `http://127.0.0.1:${dlServer.options.port}`;
  });

  after(async () => {
    mediaServer.closeAllConnections?.();
    await new Promise<void>(resolve => mediaServer.close(() => resolve()));
    await dlServer?.close();
    if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
    delete process.env.DS_PROXY_MODE;
    delete process.env.DS_SITE_RULES_URL;
  });

  it('filterAdSegments 汇总出过滤前时间轴区间，可直接回填 ignoreSegments', () => {
    const segments = makeSegments();
    const result = filterAdSegments(segments);
    assert.equal(result.removed.length, 2);
    const stats = buildAdFilterStats(segments, result);
    assert.equal(stats.status, 'filtered');
    assert.equal(stats.originalTsCount, 24);
    assert.equal(stats.originalDuration, 138);
    assert.equal(stats.removedCount, 2);
    assert.equal(stats.removedDuration, 6);
    assert.equal(stats.ranges.length, 1);
    assert.equal(stats.ranges[0].start, 72);
    assert.equal(stats.ranges[0].end, 78);
    assert.ok(stats.ranges[0].reasons.includes('foreign-run'));
    assert.equal(adRangesToIgnoreSegments(stats.ranges), '72-78');
  });

  it('POST /api/ads/preview 返回广告统计且不创建任务', async () => {
    const res = await fetch(`${baseUrl}/api/ads/preview`, {
      method: 'POST',
      headers: { authorization: hashToken(TOKEN), 'content-type': 'application/json' },
      body: JSON.stringify({ url: `${mediaUrl}/vod/index.m3u8` }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.code, 0);
    assert.equal(body.data.status, 'filtered');
    assert.equal(body.data.removedCount, 2);
    assert.equal(body.data.removedDuration, 6);
    assert.deepEqual(
      body.data.ranges.map((r: { start: number; end: number }) => [r.start, r.end]),
      [[72, 78]]
    );
    const tasks = await fetch(`${baseUrl}/api/tasks`, {
      headers: { authorization: hashToken(TOKEN) },
    }).then(r => r.json());
    assert.equal(Object.keys(tasks.data || {}).length, 0);
  });

  it('预检非 VOD 列表返回 skipped-not-vod', async () => {
    const res = await fetch(`${baseUrl}/api/ads/preview`, {
      method: 'POST',
      headers: { authorization: hashToken(TOKEN), 'content-type': 'application/json' },
      body: JSON.stringify({ url: `${mediaUrl}/live/index.m3u8` }),
    });
    const body = await res.json();
    assert.equal(body.code, 0);
    assert.equal(body.data.status, 'skipped-not-vod');
    assert.equal(body.data.removedCount, 0);
  });

  it('无效地址返回参数错误', async () => {
    const res = await fetch(`${baseUrl}/api/ads/preview`, {
      method: 'POST',
      headers: { authorization: hashToken(TOKEN), 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'not-a-url' }),
    });
    const body = await res.json();
    assert.equal(body.code, 1001);
  });

  it('下载完成后任务持久化广告统计，且成功过滤不产生告警', async () => {
    const url = `${mediaUrl}/vod/index.m3u8`;
    const authHeaders = { authorization: hashToken(TOKEN), 'content-type': 'application/json' };
    const submit = await fetch(`${baseUrl}/api/download`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        list: [{ url, convert: false, threadNum: 2, saveDir: join(tmpDir, 'out'), filename: 'ad-test.mp4' }],
      }),
    });
    assert.equal(submit.status, 200);

    let task:
      | { status?: string; adFilter?: { status: string; removedCount: number; ranges: Array<{ start: number }> }; warnings?: string[] }
      | undefined;
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const tasks = await fetch(`${baseUrl}/api/tasks`, { headers: authHeaders }).then(r => r.json());
      task = tasks.data?.[url];
      if (task?.status === 'done' || task?.status === 'error') break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(task?.status, 'done');
    assert.equal(task?.adFilter?.status, 'filtered');
    assert.equal(task?.adFilter?.removedCount, 2);
    assert.equal(task?.adFilter?.ranges[0]?.start, 72);
    assert.equal(task?.warnings, undefined);
  });

  it('预检后按所选区间下载（filterAds:false + ignoreSegments）仍保留过滤统计', async () => {
    const url = `${mediaUrl}/vod/index.m3u8?manual=1`;
    const authHeaders = { authorization: hashToken(TOKEN), 'content-type': 'application/json' };
    const submit = await fetch(`${baseUrl}/api/download`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        list: [
          {
            url,
            convert: false,
            threadNum: 2,
            saveDir: join(tmpDir, 'out'),
            filename: 'manual-ad-test.mp4',
            filterAds: false,
            ignoreSegments: '72-78',
          },
        ],
      }),
    });
    assert.equal(submit.status, 200);

    let task:
      | {
          status?: string;
          adFilter?: {
            status: string;
            removedCount: number;
            removedDuration: number;
            ranges: Array<{ start: number; end: number; reasons: string[] }>;
          };
          warnings?: string[];
        }
      | undefined;
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const tasks = await fetch(`${baseUrl}/api/tasks`, { headers: authHeaders }).then(r => r.json());
      task = tasks.data?.[url];
      if (task?.status === 'done' || task?.status === 'error') break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(task?.status, 'done');
    assert.equal(task?.adFilter?.status, 'manual');
    assert.equal(task?.adFilter?.removedCount, 2);
    assert.equal(task?.adFilter?.removedDuration, 6);
    assert.equal(task?.adFilter?.ranges.length, 1);
    assert.equal(task?.adFilter?.ranges[0]?.start, 72);
    assert.equal(task?.adFilter?.ranges[0]?.end, 78);
    assert.ok(task?.adFilter?.ranges[0]?.reasons.includes('foreign-run'));
    assert.equal(task?.warnings, undefined);
  });

  it('预检缓存键包含 Cookie 内容指纹', () => {
    const base = { name: 'sid', domain: '.test.com' };
    const a = buildAdPreviewCacheKey('https://cdn.test/v/index.m3u8', 'best', '', '', [{ ...base, value: 'a' }]);
    const b = buildAdPreviewCacheKey('https://cdn.test/v/index.m3u8', 'best', '', '', [{ ...base, value: 'b' }]);
    const c = buildAdPreviewCacheKey('https://cdn.test/v/index.m3u8', 'best', '', '', [{ ...base, value: 'a' }]);
    assert.notEqual(a, b);
    assert.equal(a, c);
  });
});
