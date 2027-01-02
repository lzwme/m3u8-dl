import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { AD_MAX_REMOVE_RATIO, buildAdFilterStats, filterAdSegments } from '../src/lib/ad-filter.js';
import { formatOptions } from '../src/lib/format-options.js';
import { m3u8Download } from '../src/lib/m3u8-download.js';
import { getAdMarkedIndexes, parseM3U8 } from '../src/lib/parseM3u8.js';
import type { TsItemInfo } from '../src/types/m3u8.js';

const TEST_TMP = join(process.cwd(), '.box-agent/scratch/ad-filter-test-cache');

after(async () => {
  await rm(TEST_TMP, { recursive: true, force: true });
});

function makeSegment(index: number, uri: string, duration = 6, extra: Partial<TsItemInfo> = {}): TsItemInfo {
  return {
    m3u8: 'https://cdn.test/main.m3u8',
    index,
    seq: index,
    duration,
    timeline: index * duration,
    uri,
    tsOut: join(TEST_TMP, 'ts', `${index}-${Math.random().toString(36).slice(2)}.ts`),
    keyUri: '',
    ...extra,
  };
}

function contentSegments(count: number, opts: { start?: number; duration?: number } = {}): TsItemInfo[] {
  const start = opts.start ?? 0;
  return Array.from({ length: count }, (_, i) =>
    makeSegment(start + i, `https://cdn.test/20260101/movie/1080p/seg${String(i).padStart(6, '0')}.ts`, opts.duration ?? 6)
  );
}

describe('filterAdSegments', () => {
  it('在无广告的干净列表上不做任何改动', () => {
    const list = contentSegments(12);
    const result = filterAdSegments(list);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 0);
    assert.equal(result.data.length, 12);
  });

  it('剔除异目录且被 DISCONTINUITY 包裹的广告分组', () => {
    const before = contentSegments(11).map((seg, i) => ({ ...seg, index: i }));
    const ads = [
      makeSegment(11, 'https://cdn.test/20250830/ad/hls/ad0.ts', 3, { discontinuity: true }),
      makeSegment(12, 'https://cdn.test/20250830/ad/hls/ad1.ts', 3),
    ];
    const after = contentSegments(11).map((seg, i) => ({
      ...seg,
      index: i + 13,
      uri: seg.uri.replace('seg', 'segb'),
      discontinuity: i === 0,
    }));
    const list = [...before, ...ads, ...after];

    const result = filterAdSegments(list);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 2);
    assert.ok(result.reasons.includes('foreign-directory'));
    assert.equal(result.data.length, 22);
  });

  it('剔除同目录但文件名含 ad 关键字且带 DISCONTINUITY 边界的小分组', () => {
    const before = contentSegments(10);
    const ads = [
      makeSegment(10, 'https://cdn.test/20260101/movie/1080p/ad0.ts', 3, { discontinuity: true }),
      makeSegment(11, 'https://cdn.test/20260101/movie/1080p/ad1.ts', 3),
    ];
    const after = contentSegments(10).map((seg, i) => ({
      ...seg,
      index: i + 12,
      uri: seg.uri.replace('seg', 'tail'),
      discontinuity: i === 0,
    }));

    const result = filterAdSegments([...before, ...ads, ...after]);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 2);
    assert.ok(result.reasons.includes('ad-keyword'));
  });

  it('识别被 DISCONTINUITY 包裹且跨位置重复出现的广告块', () => {
    // 广告块（2 片，各自由相同 URI 组成）在全片插播 3 次：每次出现 2 个分片 -> 每 URI 出现 6 次（>=3）
    const adUris = ['https://cdn.test/20250830/ad/hls/repeat_a.ts', 'https://cdn.test/20250830/ad/hls/repeat_b.ts'];
    const makeAdPair = () => adUris.map(uri => makeSegment(0, uri, 3));
    const makeMainRange = (start: number, count: number, discFirst: boolean) =>
      Array.from({ length: count }, (_, i) =>
        makeSegment(0, `https://cdn.test/20260101/movie/1080p/seg${String(start + i).padStart(6, '0')}.ts`, 6, {
          discontinuity: discFirst && i === 0,
        })
      );

    const list = [
      ...makeMainRange(0, 10, false),
      ...makeAdPair().map((s, i) => ({ ...s, discontinuity: i === 0 })),
      ...makeMainRange(10, 10, true),
      ...makeAdPair().map((s, i) => ({ ...s, discontinuity: i === 0 })),
      ...makeMainRange(20, 10, true),
      ...makeAdPair().map((s, i) => ({ ...s, discontinuity: i === 0 })),
      ...makeMainRange(30, 10, true),
    ].map((s, i) => ({ ...s, index: i }));

    const result = filterAdSegments(list);
    assert.equal(result.aborted, false);
    assert.deepEqual(
      result.removed.map(seg => seg.uri),
      [...adUris, ...adUris, ...adUris]
    );
    assert.equal(result.data.length, 40);
  });

  it('识别编号带断裂且两侧有 DISCONTINUITY 的同目录插播', () => {
    const content = contentSegments(22).map((seg, i) => ({
      ...seg,
      uri: `https://cdn.test/20260101/movie/1080p/seg${String(i).padStart(6, '0')}.ts`,
    }));
    const ads = [
      makeSegment(10, 'https://cdn.test/20260101/movie/1080p/359691.ts', 6, { discontinuity: true }),
      makeSegment(11, 'https://cdn.test/20260101/movie/1080p/359692.ts', 6),
    ];
    const list = [...content.slice(0, 10), ...ads, ...content.slice(10).map((seg, i) => ({ ...seg, discontinuity: i === 0 }))];
    list.forEach((seg, i) => {
      seg.index = i;
    });

    const result = filterAdSegments(list);
    assert.equal(result.aborted, false);
    assert.deepEqual(
      result.removed.map(seg => seg.uri.split('/').pop()),
      ['359691.ts', '359692.ts']
    );
    assert.ok(result.reasons.includes('numbering-gap'));
  });

  it('重点特征：无 DISCONTINUITY 也无源站标记时，异前缀短块被编号无缝的正片夹住仍可识别', () => {
    // 模拟真实样本去掉标记和 DISCONTINUITY 后的结构：正片 seg000000..seg000074 -> [7 片异前缀广告] -> seg000075...
    const before = contentSegments(75);
    const ads = Array.from({ length: 7 }, (_, i) =>
      makeSegment(75 + i, `https://v.cdn2.test/20261224/abc/1500kb/hls/254be31202400000${i}.ts`, 3)
    );
    const after = contentSegments(30).map((seg, i) => ({
      ...seg,
      index: 82 + i,
      uri: `https://cdn.test/20260101/movie/1080p/seg${String(75 + i).padStart(6, '0')}.ts`,
    }));

    const result = filterAdSegments([...before, ...ads, ...after]);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 7);
    assert.ok(result.reasons.includes('foreign-run'));
    // 正片 75 + 30 = 105 片完整保留，顺序不变
    assert.deepEqual(
      result.data.map(seg => seg.index),
      Array.from({ length: 105 }, (_, i) => (i < 75 ? i : i + 7))
    );
  });

  it('识别片头广告（前贴）：开头的异目录短块被 DISCONTINUITY 与正片分隔仍能剔除', () => {
    // 模拟片头前贴结构：开头 9 片来自另一剧号/清晰度目录，之后以 DISCONTINUITY 切换到正片主目录
    const headDurations = [5, 2.5, 2.5, 2.5, 2.5, 5, 2.5, 2.5, 1.067];
    const headNames = ['headaaaa', 'headbbbb', 'headcccc', 'headdddd', 'headeeee', 'headffff', 'headgggg', 'headhhhh', 'headiiii'];
    const ads = headDurations.map((duration, i) =>
      makeSegment(i, `https://cdn.test/20260101/other-show/870kb/hls/${headNames[i]}.ts`, duration)
    );
    const body = Array.from({ length: 92 }, (_, i) =>
      makeSegment(9 + i, `https://cdn.test/20260102/main-show/1500kb/hls/x${String(i).padStart(6, '0')}z.ts`, 2.5, {
        discontinuity: i === 0,
      })
    );
    const list = [...ads, ...body];
    let timeline = 0;
    for (const seg of list) {
      seg.timeline = timeline;
      timeline += seg.duration;
    }

    const result = filterAdSegments(list);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 9);
    assert.equal(result.data.length, 92);
    assert.ok(result.removed.every(seg => seg.uri.includes('/other-show/')));
    assert.ok(result.reasons.includes('foreign-directory'));
    assert.ok(result.reasons.includes('foreign-run'));

    const stats = buildAdFilterStats(list, result);
    assert.equal(stats.status, 'filtered');
    assert.equal(stats.removedCount, 9);
    assert.equal(stats.ranges.length, 1);
    assert.equal(stats.ranges[0].start, 0);
    assert.equal(stats.ranges[0].end, 26.067);
    assert.equal(stats.ranges[0].count, 9);
  });

  it('识别片尾广告（后贴）：末尾的异目录短块以 DISCONTINUITY 与正片分隔', () => {
    const body = Array.from({ length: 30 }, (_, i) =>
      makeSegment(i, `https://cdn.test/20260101/movie/1080p/x${String(i).padStart(6, '0')}z.ts`, 6)
    );
    const tail = Array.from({ length: 2 }, (_, i) =>
      makeSegment(30 + i, `https://cdn.test/20250830/promo/hls/pxyz${i}.ts`, 3, { discontinuity: i === 0 })
    );

    const result = filterAdSegments([...body, ...tail]);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 2);
    assert.equal(result.data.length, 30);
    assert.ok(result.reasons.includes('foreign-run'));
  });

  it('拟删除时长超过总时长 15% 时整批放弃', () => {
    const before = contentSegments(10, { duration: 6 });
    const ads = Array.from({ length: 3 }, (_, i) =>
      makeSegment(10 + i, `https://cdn.test/ad/hls/ad${i}.ts`, 6, { discontinuity: i === 0 })
    );
    const list = [...before, ...ads];
    const result = filterAdSegments(list);
    assert.equal(result.aborted, true);
    assert.equal(result.abortedReason, 'ratio-exceeded');
    assert.equal(result.removed.length, 0);
    assert.equal(result.data.length, 13);
    assert.ok((3 * 6) / (13 * 6) > AD_MAX_REMOVE_RATIO);
  });

  it('分片数少于阈值时不做判断', () => {
    const result = filterAdSegments(contentSegments(5));
    assert.equal(result.aborted, true);
    assert.equal(result.abortedReason, 'too-few-segments');
  });

  it('源站显式标记的分片会被剔除', () => {
    const list = contentSegments(12).map((seg, i) =>
      makeSegment(i, seg.uri, i < 2 ? 3 : seg.duration, {
        adMarked: i === 0 || i === 1,
        uri: i < 2 ? `https://cdn.test/other/ad${i}.ts` : seg.uri,
      })
    );
    const result = filterAdSegments(list);
    assert.equal(result.aborted, false);
    assert.equal(result.removed.length, 2);
    assert.ok(result.reasons.includes('source-marker'));
  });

  // ---------------- 防误删负样本回归 ----------------

  it('防误删：EXT-X-BYTERANGE 多分片共用同一文件（不同 offset）不得当成重复分片', () => {
    const brList = [
      ...Array.from({ length: 8 }, (_, i) =>
        makeSegment(i, 'https://cdn.test/20260101/movie/part1.bin', 1, {
          byterange: { length: 1000, offset: i * 1000 },
        })
      ),
      ...Array.from({ length: 42 }, (_, i) => makeSegment(8 + i, `https://cdn.test/20260101/movie/seg${String(1000 + i)}.ts`, 10)),
    ];
    const result = filterAdSegments(brList);
    assert.equal(result.removed.length, 0);
    assert.equal(result.data.length, 50);
  });

  it('防误删：正片分散重复引用 3 次同一过场素材（无 DISCONTINUITY / 异目录）不得删除', () => {
    const list: TsItemInfo[] = [];
    let pos = 0;
    for (let cycle = 0; cycle < 3; cycle++) {
      for (let i = 0; i < 12; i++) {
        list.push(makeSegment(pos, `https://cdn.test/20260101/movie/seg${String(1000 + cycle * 12 + i)}.ts`, 6));
        pos++;
      }
      list.push(makeSegment(pos++, 'https://cdn.test/20260101/movie/intro.ts', 2));
    }
    for (let i = 0; i < 12; i++) list.push(makeSegment(pos++, `https://cdn.test/20260101/movie/seg${1200 + i}.ts`, 6));

    const result = filterAdSegments(list);
    assert.equal(result.removed.length, 0);
    assert.equal(result.data.length, list.length);
  });

  it('防误删：放在独立目录的 50s 片头曲（时长/帧率/加密与正片一致、无 DISCONTINUITY）不得仅凭异前缀删除', () => {
    const op = Array.from({ length: 5 }, (_, i) => makeSegment(i, `https://cdn.test/op/op_part${i}.ts`, 10));
    const main = Array.from({ length: 40 }, (_, i) => makeSegment(5 + i, `https://cdn.test/main/seg${String(100000 + i)}.ts`, 10));
    const result = filterAdSegments([...op, ...main]);
    assert.equal(result.removed.length, 0);
  });

  it('防误删：正片中间某几片换目录存放但编号严格连续，且时长帧率一致时不得删除', () => {
    const before = Array.from({ length: 5 }, (_, i) => makeSegment(i, `https://cdn.test/20260101/movie/seg${String(100000 + i)}.ts`, 10));
    const foreignHostedContent = Array.from({ length: 5 }, (_, i) =>
      makeSegment(5 + i, `https://cdn2.test/20260101/movie/seg${String(100005 + i)}.ts`, 10)
    );
    const after = Array.from({ length: 30 }, (_, i) =>
      makeSegment(10 + i, `https://cdn.test/20260101/movie/seg${String(100010 + i)}.ts`, 10)
    );
    const result = filterAdSegments([...before, ...foreignHostedContent, ...after]);
    assert.equal(result.removed.length, 0);
  });

  it('防误删：正片分两批上传（第二批 20 片同前缀连续编号但有 DISCONTINUITY）不得按编号带断裂误删', () => {
    const batch1 = Array.from({ length: 80 }, (_, i) => makeSegment(i, `https://cdn.test/movie/seg${String(1000 + i)}.ts`, 10));
    const batch2 = Array.from({ length: 20 }, (_, i) =>
      makeSegment(80 + i, `https://cdn.test/movie/seg${String(5000 + i)}.ts`, 10, { discontinuity: i === 0 })
    );
    const result = filterAdSegments([...batch1, ...batch2]);
    assert.equal(result.removed.length, 0);
  });

  it('防误删：非最长分组内只有 1 个重复 URI 不得给整组连坐加分', () => {
    // 前后主正片文件名长度均为 11（seg100000），中间非最长分组 6 片文件名长度也是 11（seg100100），
    // 同目录、无关键字、同加密、6s 同帧率、全部被 DISCONTINUITY 规范包裹；其中仅第 1 片 uri 在正片中重复出现 3 次。
    const sharedUri = 'https://cdn.test/20260101/movie/1080p/seg999999.ts';
    const makeMain = (start: number, count: number, discFirst: boolean) =>
      Array.from({ length: count }, (_, i) =>
        makeSegment(0, `https://cdn.test/20260101/movie/1080p/seg${String(start + i).padStart(6, '0')}.ts`, 6, {
          discontinuity: discFirst && i === 0,
        })
      );
    const midGroup = [makeSegment(0, sharedUri, 6, { discontinuity: true }), ...makeMain(100100, 5, false)];
    // sharedUri 再单独在正片不同位置出现 2 次，使其总出现次数为 3 次（分散、非连续块）
    const list = [
      ...makeMain(0, 10, false),
      makeSegment(0, sharedUri, 6),
      ...makeMain(10, 10, false),
      makeSegment(0, sharedUri, 6),
      ...makeMain(20, 10, false),
      ...midGroup,
      ...makeMain(200100, 20, true),
    ].map((s, i) => ({ ...s, index: i }));

    const result = filterAdSegments(list);
    assert.equal(result.removed.length, 0);
  });
});

describe('getAdMarkedIndexes 边界安全', () => {
  it('支持标记后先出现起始 DISCONTINUITY、再到广告分片、最后闭合 DISCONTINUITY（真实 ppvod 格式）', () => {
    const text = [
      '#EXTM3U',
      '# ppvod-ad-injected v1',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:6,',
      'https://cdn.test/ad/0.ts',
      '#EXTINF:3,',
      'https://cdn.test/ad/1.ts',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:6,',
      'https://cdn.test/v/0.ts',
      '#EXTINF:6,',
      'https://cdn.test/v/1.ts',
    ].join('\n');
    assert.deepEqual(
      [...getAdMarkedIndexes(text)].sort((a, b) => a - b),
      [0, 1]
    );
  });

  it('支持标记后直接跟广告分片再遇到闭合 DISCONTINUITY 的格式', () => {
    const text = [
      '#EXTM3U',
      '# ppvod-ad-injected',
      '#EXTINF:3,',
      'https://cdn.test/ad/0.ts',
      '#EXTINF:3,',
      'https://cdn.test/ad/1.ts',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:6,',
      'https://cdn.test/v/0.ts',
    ].join('\n');
    assert.deepEqual(
      [...getAdMarkedIndexes(text)].sort((a, b) => a - b),
      [0, 1]
    );
  });

  it('标记后遇到连续两个空 DISCONTINUITY（广告为空）不会误标后续正片', () => {
    const lines = ['#EXTM3U', '# ppvod-ad-injected', '#EXT-X-DISCONTINUITY', '#EXT-X-DISCONTINUITY'];
    for (let i = 0; i < 30; i++) lines.push('#EXTINF:6,', `https://cdn.test/v/${i}.ts`);
    lines.push('#EXT-X-DISCONTINUITY');
    for (let i = 30; i < 330; i++) lines.push('#EXTINF:6,', `https://cdn.test/v/${i}.ts`);
    const text = lines.join('\n');
    assert.equal(getAdMarkedIndexes(text).size, 0);
  });

  it('标记直到 EOF 都没有闭合 DISCONTINUITY 时整段作废，不误标正片', () => {
    const lines = ['#EXTM3U', '# ppvod-ad-injected'];
    for (let i = 0; i < 20; i++) lines.push('#EXTINF:6,', `https://cdn.test/v/${i}.ts`);
    assert.equal(getAdMarkedIndexes(lines.join('\n')).size, 0);
  });

  it('EXT-X-DISCONTINUITY-SEQUENCE 不会被误判为闭合的 DISCONTINUITY 标签', () => {
    const text = [
      '#EXTM3U',
      '#EXT-X-DISCONTINUITY-SEQUENCE:5',
      '# ppvod-ad-injected',
      '#EXT-X-DISCONTINUITY-SEQUENCE:6',
      '#EXTINF:3,',
      'https://cdn.test/ad/0.ts',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:6,',
      'https://cdn.test/v/0.ts',
    ].join('\n');
    assert.deepEqual([...getAdMarkedIndexes(text)], [0]);
  });

  it('标记段超过 30 片仍未闭合时视为异常并放弃标记', () => {
    const lines = ['#EXTM3U', '# ppvod-ad-injected', '#EXT-X-DISCONTINUITY'];
    for (let i = 0; i < 40; i++) lines.push('#EXTINF:2,', `https://cdn.test/ad/${i}.ts`);
    lines.push('#EXT-X-DISCONTINUITY');
    for (let i = 0; i < 30; i++) lines.push('#EXTINF:6,', `https://cdn.test/v/${i}.ts`);
    assert.equal(getAdMarkedIndexes(lines.join('\n')).size, 0);
  });

  it('真实线上样本（lzcdn34 / ppvod 插播结构）多形态验证：完整、去标记、无重复 URI 异前缀短块均精准剔除 21 片', async () => {
    const base = 'https://v.lzcdn34.com/20260813/889_3013936b/2000k/hls/';
    const adPathPrefix = '/20261224/gLe77TjI_lz/1500kb/hls/254be';
    const durs = [6, 3, 3, 3, 3, 6, 1.76];
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:8', '#EXT-X-MEDIA-SEQUENCE:0'];
    let seq = 0;
    const pushMain = (count: number) => {
      for (let i = 0; i < count; i++) {
        const dur = ((i * 7) % 5) + 2.5; // 非 3/6 整数倍为主的正片时长分布
        lines.push(`#EXTINF:${dur.toFixed(6)},`, `2fec9e05c0c${String(seq++).padStart(6, '0')}.ts`);
      }
    };
    const pushAds = () => {
      lines.push('# ppvod-ad-injected v1', '#EXT-X-DISCONTINUITY');
      for (let i = 0; i < 7; i++) lines.push(`#EXTINF:${durs[i]},`, `${adPathPrefix}31202400000${i}.ts`);
      lines.push('#EXT-X-DISCONTINUITY');
    };
    // 还原线上样本的 4 段正片（75 / 420 / 450 / 1063 片）+ 3 段 7 片插播广告
    pushMain(75);
    pushAds();
    pushMain(420);
    pushAds();
    pushMain(450);
    pushAds();
    pushMain(1063);
    lines.push('#EXT-X-ENDLIST');

    const toAbsText = (text: string, rewriteAd?: (i: number) => string) => {
      let adSeq = 0;
      return text
        .split('\n')
        .map(l => {
          const t = l.trim();
          if (!t || t.startsWith('#')) return l;
          if (rewriteAd && t.startsWith(adPathPrefix)) {
            adSeq++;
            return rewriteAd(adSeq);
          }
          if (!t.startsWith('http')) return new URL(t, base).toString();
          return l;
        })
        .join('\n');
    };

    // 形态 1：完整原始结构
    const info1 = await parseM3U8(toAbsText(lines.join('\n')), join(TEST_TMP, 'sample-abs-1'));
    const r1 = filterAdSegments(info1.data);
    assert.equal(info1.tsCount, 2029);
    assert.equal(r1.removed.length, 21);
    assert.equal(r1.data.length, 2008);
    assert.ok(r1.reasons.includes('source-marker'));
    assert.ok(r1.data.every(s => !s.uri.includes('/20261224/')));

    // 形态 2：去掉源站注释标记（仅靠异目录/重复/短块等信号）
    const noMarkText = toAbsText(lines.filter(l => !l.includes('# ppvod-ad-injected')).join('\n'));
    const info2 = await parseM3U8(noMarkText, join(TEST_TMP, 'sample-abs-2'));
    const r2 = filterAdSegments(info2.data);
    assert.equal(r2.removed.length, 21);
    assert.equal(r2.data.length, 2008);
    assert.ok(!r2.reasons.includes('source-marker'));

    // 形态 3：无标记 + 广告 URI 不重复（每次换文件名）+ 文件名无广告关键字 + 无尾随编号，仅靠异前缀短块特征
    const noDupText = toAbsText(
      lines.filter(l => !l.includes('# ppvod-ad-injected')).join('\n'),
      idx => `https://external-media.othercdn.net/promo/banner_x.ts?t=${idx}`
    );
    const info3 = await parseM3U8(noDupText, join(TEST_TMP, 'sample-abs-3'));
    const r3 = filterAdSegments(info3.data);
    assert.equal(r3.removed.length, 21);
    assert.equal(r3.data.length, 2008);
    assert.ok(r3.reasons.includes('foreign-run'));
    assert.ok(
      r3.data.every(s => !s.uri.includes('othercdn.net')),
      '保留的必须 100% 是正片分片'
    );
  });

  it('parseM3U8 生成的 timeline 是真实秒级时间起点（即使存在 DISCONTINUITY）', async () => {
    const lines = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:6',
      '#EXTINF:6,',
      'https://cdn.test/v/0.ts',
      '#EXTINF:6,',
      'https://cdn.test/v/1.ts',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:4,',
      'https://cdn.test/v/2.ts',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:6,',
      'https://cdn.test/v/3.ts',
      '#EXT-X-ENDLIST',
    ];
    const info = await parseM3U8(lines.join('\n'), join(TEST_TMP, 'timeline-parse'));
    assert.deepEqual(
      info.data.map(d => d.timeline),
      [0, 6, 12, 16]
    );
  });
});

describe('广告过滤与下载链路集成', () => {
  let server: Server;
  let baseUrl = '';
  let cacheRoot = '';

  const mediaLines = (opts: { endList?: boolean } = {}) => {
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:0'];
    // 12 片正片（编号 0..11）
    for (let i = 0; i < 12; i++) lines.push('#EXTINF:6,', `seg${String(i).padStart(4, '0')}.ts`);
    // 2 片广告（异前缀 + 编号非正片延续 + 编号无缝夹心），时长 12s / 总 132s ≈ 9.09%
    lines.push('#EXTINF:3,', '/other/ad_dir/ad_part1.ts');
    lines.push('#EXTINF:3,', '/other/ad_dir/ad_part2.ts');
    // 10 片正片（编号 12..21，紧接 11 即 12，编号无缝跨过广告）
    for (let i = 12; i < 22; i++) lines.push('#EXTINF:6,', `seg${String(i).padStart(4, '0')}.ts`);
    if (opts.endList !== false) lines.push('#EXT-X-ENDLIST');
    return lines.join('\n');
  };

  before(async () => {
    cacheRoot = join(TEST_TMP, `integration-${Date.now()}`);
    await mkdir(cacheRoot, { recursive: true });
    server = createServer((req, res) => {
      const path = (req.url || '').split('?')[0];
      if (path.startsWith('/plain/index.m3u8')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(mediaLines());
        return;
      }
      if (path.startsWith('/live/index.m3u8')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(mediaLines({ endList: false }));
        return;
      }
      if (path.startsWith('/withaudio/index.m3u8')) {
        const master = [
          '#EXTM3U',
          '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="zh",DEFAULT=YES,URI="../audio/zh.m3u8"',
          '#EXT-X-STREAM-INF:BANDWIDTH=1000000,AUDIO="aud"',
          '../media/v.m3u8',
        ].join('\n');
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(master);
        return;
      }
      if (path.endsWith('.m3u8')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(mediaLines());
        return;
      }
      // 分片请求：返回非空字节；下载 convert:false 不会调用 ffmpeg
      res.writeHead(200, { 'content-type': 'video/mp2t' });
      res.end(Buffer.from(`segment:${path}`));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(cacheRoot, { recursive: true, force: true });
  });

  it('默认开启过滤：剔除异前缀短块后重排 timeline，且与 ignoreSegments 按新时间轴联动', async () => {
    const result = await m3u8Download(`${baseUrl}/plain/index.m3u8`, {
      cacheDir: join(cacheRoot, 'c1'),
      saveDir: join(cacheRoot, 'o1'),
      filename: 'case1.mp4',
      convert: false,
      threadNum: 4,
      // 过滤后时间轴总长 132s；END-6 对应 [126, 132] 应命中最后 1 片正片（原分片 seg0021.ts）
      ignoreSegments: 'END-6',
    });
    assert.equal(result.errmsg, '');
    assert.equal(result.m3u8Info?.tsCount, 21, '应剔除 2 片广告（剩 22 片），再被 ignoreSegments 忽略末尾 1 片');
    assert.equal(result.m3u8Info?.data.length, 21);
    // 广告之后的正片 seg0012.ts 的新 timeline 应为 12*6=72s（而非原始位置 12*6+6=78s）
    const seg12 = result.m3u8Info?.data.find(d => d.uri.endsWith('seg0012.ts'));
    assert.ok(seg12, 'seg0012.ts 应保留');
    assert.equal(seg12.timeline, 72);
    // 所有 index 连续重排为 0..20
    assert.deepEqual(
      result.m3u8Info?.data.map(d => d.index),
      Array.from({ length: 21 }, (_, i) => i)
    );
    assert.equal(result.m3u8Info?.duration, 126);
  });

  it('filterAds: false 时不做自动过滤', async () => {
    const result = await m3u8Download(`${baseUrl}/plain/index.m3u8`, {
      cacheDir: join(cacheRoot, 'c2'),
      saveDir: join(cacheRoot, 'o2'),
      filename: 'case2.mp4',
      convert: false,
      filterAds: false,
      threadNum: 4,
    });
    assert.equal(result.errmsg, '');
    assert.equal(result.m3u8Info?.tsCount, 24);
  });

  it('非 VOD（无 EXT-X-ENDLIST）列表即使未指定 --live 也跳过自动过滤', async () => {
    const result = await m3u8Download(`${baseUrl}/live/index.m3u8`, {
      cacheDir: join(cacheRoot, 'c3'),
      saveDir: join(cacheRoot, 'o3'),
      filename: 'case3.mp4',
      convert: false,
      threadNum: 4,
    });
    assert.equal(result.errmsg, '');
    assert.equal(result.m3u8Info?.tsCount, 24, '无 ENDLIST 的非点播列表不应自动删片');
  });

  it('存在独立外挂音轨时跳过自动广告过滤，防止音画不同步', async () => {
    const result = await m3u8Download(`${baseUrl}/withaudio/index.m3u8`, {
      cacheDir: join(cacheRoot, 'c4'),
      saveDir: join(cacheRoot, 'o4'),
      filename: 'case4.mp4',
      convert: false,
      audioTrack: 'zh',
      threadNum: 4,
    });
    assert.equal(result.errmsg, '');
    assert.ok(result.m3u8Info?.audioTrack, '应选中外挂音轨');
    assert.equal(result.m3u8Info?.tsCount, 24, '有外挂音轨时不应过滤视频分片');
  });

  it('formatOptions 对 filterAds 做严格布尔归一：仅显式 false 关闭', async () => {
    assert.equal((await formatOptions('https://example.com/a.m3u8', {})).options.filterAds, true);
    assert.equal((await formatOptions('https://example.com/a.m3u8', { filterAds: true })).options.filterAds, true);
    assert.equal((await formatOptions('https://example.com/a.m3u8', { filterAds: false })).options.filterAds, false);
    assert.equal((await formatOptions('https://example.com/a.m3u8', { filterAds: 'false' as unknown as boolean })).options.filterAds, true);
  });

  it('端到端闭环：ad-injected 紧邻空边界时不误删正片', async () => {
    // 构造与复现脚本同款的列表（无广告、标记异常），写入本地 m3u8 文件通过 parseM3U8 + filterAdSegments 验证
    const lines = ['#EXTM3U', '# ppvod-ad-injected', '#EXT-X-DISCONTINUITY', '#EXT-X-DISCONTINUITY'];
    for (let i = 0; i < 30; i++) lines.push('#EXTINF:6,', `https://cdn.test/movie/seg${String(1000 + i)}.ts`);
    lines.push('#EXT-X-DISCONTINUITY');
    for (let i = 30; i < 330; i++) lines.push('#EXTINF:6,', `https://cdn.test/movie/seg${String(1000 + i)}.ts`);
    const filePath = join(cacheRoot, 'no-ad-trap.m3u8');
    await writeFile(filePath, lines.join('\n'), 'utf8');

    const info = await parseM3U8(filePath, join(cacheRoot, 'c-trap'));
    const result = filterAdSegments(info.data);
    assert.equal(result.removed.length, 0);
    assert.equal(result.data.length, 330);
  });
});
