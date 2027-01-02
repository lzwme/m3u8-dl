import type { AdFilterRange, AdFilterReason, AdFilterStats, AdFilterStatus } from '../types/contract.js';
import type { TsItemInfo } from '../types/m3u8.js';

export type { AdFilterReason };

/**
 * 播放列表层广告分片识别与过滤。
 *
 * 设计原则：宁可漏删广告，也不误删正片。
 * - 只在下载前、基于播放列表信息做静态判断，不发额外网络请求；
 * - 单个启发式信号不足以定罪：弱信号需组合打分达到阈值（强插播结构证据除外）；
 * - 插播重点特征：URL 前缀（目录 + 文件名前缀）与正片显著不同、连续分片数少，
 *   且两侧正片编号无缝衔接（或具备完整 DISCONTINUITY 边界）；
 * - 删除总时长超过全片 15% 时整批放弃。
 *
 * 规则综合自 M3U8Downloader（SegmentInspector）、hls-adskip 与 m3u8-adfilter，
 * 参考源码与对比见 `local/reference/`。
 */

/** 自动过滤允许删除的最大时长占比 */
export const AD_MAX_REMOVE_RATIO = 0.15;
/** 分片数过少时不做判断 */
export const AD_MIN_SEGMENTS = 10;
/** 单个广告分组的时长上限（秒） */
export const AD_MAX_BLOCK_SEC = 180;
/** 异前缀连续短块的最大分片数 */
export const AD_MAX_FOREIGN_RUN_SEGMENTS = 12;
/** 异前缀连续短块的最大时长（秒） */
export const AD_MAX_FOREIGN_RUN_SEC = 60;
/** 未命中强插播结构证据时，组合打分需要达到的阈值 */
export const AD_SCORE_THRESHOLD = 3;
/** 重复 URI 判定为候选广告的最小出现次数 */
export const AD_DUPLICATE_MIN_COUNT = 3;

const FPS_LIST = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];

/** 仅匹配完整路径段或文件名中的广告词，避免误伤 `adventure`、`load` 等词 */
const AD_WORD_RE = /(^|[/_.-])(ad|ads|adv|advert|advertisement|guanggao|midroll|preroll|postroll)\d*([/_.-]|$)/i;

export interface AdFilterResult {
  /** 过滤后保留的分片 */
  data: TsItemInfo[];
  /** 被自动剔除的分片 */
  removed: TsItemInfo[];
  /** 被剔除分片的总时长（秒） */
  removedDuration: number;
  /** 命中过的规则 */
  reasons: AdFilterReason[];
  /** 是否因安全约束放弃过滤 */
  aborted: boolean;
  abortedReason?: 'too-few-segments' | 'ratio-exceeded';
  /** 每个被剔除分片在原列表中的下标及其命中规则 */
  removedReasons?: Map<number, Set<AdFilterReason>>;
}

interface Prepared {
  info: TsItemInfo;
  /** 在当前列表中的数组下标（不依赖调用方传入的 index 是否连续） */
  index: number;
  /** 含 origin 的目录，避免不同域名下相同路径被误判为同目录 */
  dir: string;
  /** 目录名（末级） */
  dirName: string;
  /** 文件名去掉扩展名 */
  nameNoExt: string;
  /** 文件名去掉末尾数字后的前缀（如 2fec9e05c0c000123 -> 2fec9e05c0c） */
  nameStem: string;
  /** 用于分组比较的 URL 前缀：主文件名前缀有辨识度时为 dir + nameStem，否则为 dir */
  urlPrefix: string;
  /** 文件名尾随 >=3 位数字编号（无则 null） */
  trailingNum: number | null;
  nameLen: number;
  encrypted: boolean;
  keyword: boolean;
  duplicateCount: number;
}

interface DiscontinuityGroup {
  start: number;
  end: number;
  duration: number;
}

function parseUrl(uri: string): URL | null {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

function getPathname(uri: string): string {
  return parseUrl(uri)?.pathname || uri.split(/[?#]/)[0];
}

/**
 * 含 origin 的分片目录（统一不带末尾 `/`，根目录为 `${origin}`）。
 * 域名不同即使 pathname 目录相同也视为不同来源，避免跨域广告混入主目录。
 */
export function getSegmentDir(uri: string): string {
  const url = parseUrl(uri);
  const pathname = url ? url.pathname : uri.split(/[?#]/)[0];
  const index = pathname.lastIndexOf('/');
  const dirPath = index <= 0 ? '' : pathname.slice(0, index);
  return url ? `${url.origin}${dirPath}` : dirPath || '/';
}

/** 获取目录键（保留兼容导出：含 origin 的目录） */
export function getPathPrefix(uri: string): string {
  return getSegmentDir(uri);
}

function getBaseName(uri: string): string {
  const pathname = getPathname(uri);
  const base = pathname.slice(pathname.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(base);
  } catch {
    return base;
  }
}

function getDirName(uri: string): string {
  const pathname = getPathname(uri);
  const dir = pathname.slice(0, pathname.lastIndexOf('/'));
  return dir.slice(dir.lastIndexOf('/') + 1);
}

function getTrailingNumber(nameNoExt: string): number | null {
  const match = /(\d{3,})$/.exec(nameNoExt);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) ? value : null;
}

function isAdKeyword(nameOrDir: string): boolean {
  return AD_WORD_RE.test(nameOrDir);
}

function fitsFps(duration: number, fps: number): boolean {
  if (!(duration > 0)) return false;
  const frames = duration * fps;
  return Math.abs(frames - Math.round(frames)) < 0.06;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

function sumDuration(items: Prepared[]): number {
  return items.reduce((sum, item) => sum + (Number(item.info.duration) || 0), 0);
}

function segmentDuration(item: Prepared): number {
  return Number(item.info.duration) || 0;
}

/** 按时长加权求众数；时长为 0 时退化为按个数计数 */
function weightedMode<T>(items: Prepared[], getter: (item: Prepared) => T): T | undefined {
  const weights = new Map<T, number>();
  for (const item of items) {
    const key = getter(item);
    weights.set(key, (weights.get(key) || 0) + Math.max(segmentDuration(item), 0.001));
  }
  let best: T | undefined;
  let bestWeight = -1;
  for (const [key, weight] of weights) {
    if (weight > bestWeight) {
      best = key;
      bestWeight = weight;
    }
  }
  return best;
}

/**
 * 分片唯一性标识：考虑 EXT-X-BYTERANGE 的 offset/length。
 * 多个分片通过不同字节区间共用同一个物理文件时，不能视为重复分片。
 */
function segmentIdentity(info: TsItemInfo): string {
  const br = info.byterange;
  return br ? `${info.uri}@${br.offset ?? 0}+${br.length}` : info.uri;
}

function getDiscontinuityGroups(segments: Prepared[]): DiscontinuityGroup[] {
  const groups: DiscontinuityGroup[] = [];
  let current: DiscontinuityGroup | null = null;
  segments.forEach((seg, index) => {
    if (!current || seg.info.discontinuity) {
      current = { start: index, end: index, duration: 0 };
      groups.push(current);
    }
    current.end = index;
    current.duration += segmentDuration(seg);
  });
  return groups;
}

/** 块是否被 DISCONTINUITY 边界（或播放列表首尾）包住 */
function hasBoundaryWrap(segments: Prepared[], start: number, end: number): boolean {
  const leading = start === 0 || Boolean(segments[start].info.discontinuity);
  const trailing = end + 1 >= segments.length || Boolean(segments[end + 1].info.discontinuity);
  return leading && trailing;
}

/** 播放列表首/尾的分组，且与相邻正片以 DISCONTINUITY 分隔（片头/片尾广告的边界形态） */
function isEdgeSeparatedGroup(segments: Prepared[], start: number, end: number): boolean {
  const atHead = start === 0 && end + 1 < segments.length && Boolean(segments[end + 1].info.discontinuity);
  const atTail = end + 1 === segments.length && start > 0 && Boolean(segments[start].info.discontinuity);
  return atHead || atTail;
}

/** 块内文件名长度中位数 */
function medianNameLen(items: Prepared[]): number {
  return median(items.map(item => item.nameLen));
}

/** 块内主导加密方式 */
function dominantKeyMode(items: Prepared[]): string | undefined {
  return weightedMode(items, item => (item.encrypted ? 'AES' : 'NONE'));
}

/** 块内匹配指定 fps 的时长占比 */
function fpsFitRatio(items: Prepared[], fps: number): number {
  const total = sumDuration(items);
  if (!(total > 0)) return 0;
  const fit = items.reduce((sum, item) => sum + (fitsFps(segmentDuration(item), fps) ? segmentDuration(item) : 0), 0);
  return fit / total;
}

/**
 * 编号带断裂：同目录、不重复、密钥正常的插播广告也能识别（门槛严格，任一不满足整条放弃）。
 * 额外保护：带外块若本身是一条较长的连续编号序列（>10 片严格 +1），更像追加的正片批次而非插播，予以跳过。
 */
function detectNumberingGap(segments: Prepared[]): number[] {
  if (segments.length < 20) return [];
  const numbered: Array<{ index: number; value: number; stem: string; dir: string }> = [];
  segments.forEach((seg, index) => {
    if (seg.trailingNum != null) {
      numbered.push({ index, value: seg.trailingNum, stem: seg.nameStem, dir: seg.dir });
    }
  });
  if (numbered.length < segments.length * 0.9) return [];

  const uniqueValues = new Set(numbered.map(item => item.value));
  if (uniqueValues.size !== numbered.length) return [];

  const sorted = [...numbered].sort((a, b) => a.value - b.value);
  let bestStart = 0;
  let bestLength = 1;
  let runStart = 0;
  for (let i = 1; i <= sorted.length; i++) {
    const continues = i < sorted.length && sorted[i].value === sorted[i - 1].value + 1;
    if (continues) continue;
    if (i - runStart > bestLength) {
      bestLength = i - runStart;
      bestStart = runStart;
    }
    runStart = i;
  }
  if (bestLength < sorted.length * 0.7) return [];

  const mainBandStem = sorted[bestStart]?.stem;
  const mainBandDir = sorted[bestStart]?.dir;

  const inBand = new Set<number>();
  for (let i = bestStart; i < bestStart + bestLength; i++) inBand.add(sorted[i].index);
  const outsiders: number[] = [];
  segments.forEach((_, index) => {
    if (!inBand.has(index)) outsiders.push(index);
  });
  if (!outsiders.length || outsiders.length > 30) return [];

  // 带外分片必须连续成段，且每段被前后两个 DISCONTINUITY 夹住
  const runs: Array<[number, number]> = [];
  for (let i = 0; i < segments.length; i++) {
    if (inBand.has(i)) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }

  const accepted: number[] = [];
  for (const [start, end] of runs) {
    if (!hasBoundaryWrap(segments, start, end)) return [];

    const runItems = segments.slice(start, end + 1);
    // 保护：带外块自身也是与主带同前缀、同目录且长度 >10 的严格连续编号序列时，视为正片追加批次
    const isSelfContinuous =
      runItems.length > 10 &&
      runItems.every((item, i) => {
        if (item.trailingNum == null) return false;
        if (i === 0) return true;
        return item.trailingNum === runItems[i - 1].trailingNum! + 1;
      }) &&
      runItems.every(item => item.nameStem === mainBandStem && item.dir === mainBandDir);
    if (isSelfContinuous) continue;

    for (let i = start; i <= end; i++) accepted.push(i);
  }
  return accepted;
}

/**
 * 识别并剔除疑似广告分片。
 *
 * @param segments 解析后的分片列表（来自 parseM3U8）
 */
export function filterAdSegments(segments: TsItemInfo[]): AdFilterResult {
  const unchanged = (aborted: boolean, abortedReason?: AdFilterResult['abortedReason']): AdFilterResult => ({
    data: segments,
    removed: [],
    removedDuration: 0,
    reasons: [],
    aborted,
    abortedReason,
    removedReasons: new Map(),
  });

  if (segments.length < AD_MIN_SEGMENTS) return unchanged(true, 'too-few-segments');

  // BYTERANGE 感知的分片唯一性计数
  const identityCounts = new Map<string, number>();
  for (const seg of segments) {
    const key = segmentIdentity(seg);
    identityCounts.set(key, (identityCounts.get(key) || 0) + 1);
  }

  // 先统计文件名非数字前缀（stem）分布：只有单一 stem 覆盖 >=50% 时才纳入 urlPrefix，
  // 避免纯数字命名（000123.ts）或随机哈希文件名把每个分片拆成独立前缀。
  const rawStemCounts = new Map<string, number>();
  for (const info of segments) {
    const baseName = getBaseName(info.uri);
    const nameNoExt = baseName.replace(/\.[a-z0-9]+$/i, '');
    const stem = nameNoExt.replace(/\d+$/, '');
    if (stem) rawStemCounts.set(stem, (rawStemCounts.get(stem) || 0) + 1);
  }
  let topStem = '';
  let topStemCount = 0;
  for (const [stem, count] of rawStemCounts) {
    if (count > topStemCount) {
      topStem = stem;
      topStemCount = count;
    }
  }
  const useNameStemInPrefix = Boolean(topStem) && topStemCount >= segments.length * 0.5;

  const prepared: Prepared[] = segments.map((info, index) => {
    const baseName = getBaseName(info.uri);
    const dirName = getDirName(info.uri);
    const nameNoExt = baseName.replace(/\.[a-z0-9]+$/i, '');
    const nameStem = nameNoExt.replace(/\d+$/, '');
    const dir = getSegmentDir(info.uri);
    return {
      info,
      index,
      dir,
      dirName,
      nameNoExt,
      nameStem,
      urlPrefix: useNameStemInPrefix && nameStem ? `${dir}/${nameStem}` : dir,
      trailingNum: getTrailingNumber(nameNoExt),
      nameLen: nameNoExt.length,
      // 关键字只检查文件名与末级目录，避免上级目录偶然含 ad/ads 误判
      encrypted: Boolean(info.keyUri),
      keyword: isAdKeyword(baseName) || isAdKeyword(dirName),
      duplicateCount: identityCounts.get(segmentIdentity(info)) || 1,
    };
  });

  const totalDuration = sumDuration(prepared);

  // ---- 正片特征 ----
  const mainDir = weightedMode(prepared, item => item.dir) ?? '/';
  const mainSegments = prepared.filter(item => item.dir === mainDir);
  const mainScope = mainSegments.length ? mainSegments : prepared;
  const mainNameLen = medianNameLen(mainScope);
  const mainKey = dominantKeyMode(mainScope);

  let mainFps = 0;
  let mainFit = 0;
  for (const fps of FPS_LIST) {
    const ratio = fpsFitRatio(prepared, fps);
    if (ratio > mainFit) {
      mainFit = ratio;
      mainFps = fps;
    }
  }
  const fpsReliable = mainFps > 0 && mainFit > 0.9;
  const mainPrefix = weightedMode(prepared, item => item.urlPrefix) ?? '';

  const removeReasons = new Map<number, Set<AdFilterReason>>();
  const mark = (index: number, reason: AdFilterReason) => {
    const set = removeReasons.get(index) || new Set<AdFilterReason>();
    set.add(reason);
    removeReasons.set(index, set);
  };
  const markRange = (start: number, end: number, reasons: AdFilterReason[]) => {
    for (let i = start; i <= end; i++) {
      for (const reason of reasons) mark(i, reason);
    }
  };

  // ---- 规则 1：源站显式标记（已由 parseM3U8 做闭合与长度校验，这里再做正片误标防护） ----
  const markedRuns: Array<[number, number]> = [];
  for (let i = 0; i < prepared.length; i++) {
    if (!prepared[i].info.adMarked) continue;
    let j = i;
    while (j + 1 < prepared.length && prepared[j + 1].info.adMarked) j++;
    markedRuns.push([i, j]);
    i = j;
  }
  for (const [start, end] of markedRuns) {
    const runItems = prepared.slice(start, end + 1);
    // 误标防护：标记段与主正片同 URL 前缀，且紧邻正片（说明是源站注释位置异常把正片圈进来了），不删
    const sameAsMain = runItems.every(item => item.urlPrefix === mainPrefix);
    const adjacentMain =
      (start > 0 && prepared[start - 1].urlPrefix === mainPrefix) ||
      (end + 1 < prepared.length && prepared[end + 1].urlPrefix === mainPrefix);
    if (sameAsMain && adjacentMain) continue;
    markRange(start, end, ['source-marker']);
  }

  // ---- 规则 2：重复分片（按位置聚成连续块，要求非正片佐证，避免误删正片复用的过场素材） ----
  const dupIndexes: number[] = [];
  prepared.forEach(item => {
    if (item.duplicateCount >= AD_DUPLICATE_MIN_COUNT) dupIndexes.push(item.index);
  });
  if (dupIndexes.length > 0 && dupIndexes.length <= prepared.length * 0.5) {
    const runs: Array<[number, number]> = [];
    for (const idx of dupIndexes) {
      const last = runs[runs.length - 1];
      if (last && last[1] === idx - 1) last[1] = idx;
      else runs.push([idx, idx]);
    }
    for (const [start, end] of runs) {
      const runItems = prepared.slice(start, end + 1);
      const wrapped = hasBoundaryWrap(prepared, start, end) && start !== 0 && end + 1 < prepared.length;
      const foreignDir = runItems.some(item => item.dir !== mainDir);
      const keyword = runItems.some(item => item.keyword);
      if (wrapped || foreignDir || keyword) markRange(start, end, ['duplicate-uri']);
    }
  }

  // ---- 规则 3：编号带断裂 ----
  for (const index of detectNumberingGap(prepared)) mark(index, 'numbering-gap');

  // ---- 规则 4：按 DISCONTINUITY 分组组合打分（单项信号不直接定罪） ----
  const groups = getDiscontinuityGroups(prepared);
  if (groups.length >= 2) {
    let longest = groups[0];
    for (const group of groups) {
      if (group.duration > longest.duration) longest = group;
    }
    for (const group of groups) {
      if (group === longest) continue;
      if (!(group.duration > 0) || group.duration > AD_MAX_BLOCK_SEC) continue;

      const groupSegments = prepared.slice(group.start, group.end + 1);
      let score = 0;
      const reasons: AdFilterReason[] = [];

      const groupDir = weightedMode(groupSegments, item => item.dir);
      if (groupDir !== mainDir) {
        score += 2;
        reasons.push('foreign-directory');
      }
      if (groupSegments.some(item => item.keyword)) {
        score += 2;
        reasons.push('ad-keyword');
      }
      // 仅当组内半数以上分片本身是高频重复项时才计重复信号，避免个别重复项连坐整组
      const dupInGroup = groupSegments.filter(item => item.duplicateCount >= AD_DUPLICATE_MIN_COUNT).length;
      if (dupInGroup >= Math.ceil(groupSegments.length * 0.5)) {
        score += 2;
        reasons.push('duplicate-uri');
      }
      if (fpsReliable && fpsFitRatio(groupSegments, mainFps) < 0.5) {
        score += 2;
        reasons.push('fps-mismatch');
      }
      if (Math.abs(medianNameLen(groupSegments) - mainNameLen) >= 3) {
        score += 1;
        reasons.push('name-length');
      }
      if (dominantKeyMode(groupSegments) !== mainKey) {
        score += 2;
        reasons.push('key-mismatch');
      }

      // 片头/片尾分组没有两侧正片可做编号无缝佐证，列表边缘 + DISCONTINUITY 边界补一条弱佐证
      if (isEdgeSeparatedGroup(prepared, group.start, group.end)) score += 1;

      if (score >= AD_SCORE_THRESHOLD) markRange(group.start, group.end, reasons);
    }
  }

  // ---- 规则 5：异前缀连续短块（重点识别特征：前缀差异大、连续分片少） ----
  const prefixSet = new Set(prepared.map(item => item.urlPrefix));
  const mainPrefixCount = prepared.filter(item => item.urlPrefix === mainPrefix).length;

  if (prefixSet.size > 1 && mainPrefixCount >= prepared.length * 0.6) {
    // 先按 urlPrefix 连续性切分块（不受 discontinuity 影响）
    const runs: Array<[number, number]> = [];
    let i = 0;
    while (i < prepared.length) {
      let j = i;
      while (j + 1 < prepared.length && prepared[j + 1].urlPrefix === prepared[i].urlPrefix) j++;
      runs.push([i, j]);
      i = j + 1;
    }

    for (const [start, end] of runs) {
      const runItems = prepared.slice(start, end + 1);
      if (runItems[0].urlPrefix === mainPrefix) continue;

      const runLen = runItems.length;
      const runDuration = sumDuration(runItems);
      if (runLen > AD_MAX_FOREIGN_RUN_SEGMENTS || runDuration > AD_MAX_FOREIGN_RUN_SEC) continue;

      const prev = start > 0 ? prepared[start - 1] : undefined;
      const next = end + 1 < prepared.length ? prepared[end + 1] : undefined;
      const prevIsMain = prev?.urlPrefix === mainPrefix;
      const nextIsMain = next?.urlPrefix === mainPrefix;

      // 强插播结构证据（编号无缝夹心）：
      // 1. 两侧都是同前缀主正片，且正片尾随编号严格 +1（说明正片编号流直接跨过了这段外部内容）；
      // 2. 异前缀短块自身的尾随编号并不是正片序列的延续（排除「正片某几片只是换目录存放、编号仍连续」的场景）。
      // 例：正片 ...000074 -> [7 片编号为 ...000 起的外部广告] -> 正片 ...000075。
      // 仅对连续多片（runLen >= 2）启用：孤立单片夹在正片中间更可能是正片复用的过场/片花镜头，保守保留。
      const isOwnNumberingSequence = runItems.every(
        (item, idx) => item.trailingNum != null && prev?.trailingNum != null && item.trailingNum === prev.trailingNum + 1 + idx
      );
      const seamlessSandwich = Boolean(
        runLen >= 2 &&
          prevIsMain &&
          nextIsMain &&
          prev &&
          next &&
          prev.nameStem === next.nameStem &&
          prev.trailingNum != null &&
          next.trailingNum === prev.trailingNum + 1 &&
          !isOwnNumberingSequence
      );
      if (seamlessSandwich) {
        markRange(start, end, ['foreign-run']);
        continue;
      }

      // 普通评分通道：异前缀本身只给弱分（+1），必须有其他信号或完整边界佐证
      let score = 1;
      const reasons: AdFilterReason[] = ['foreign-run'];

      if (prevIsMain && nextIsMain) score += 1; // 被正片前后夹住
      const edgeWrapped = isEdgeSeparatedGroup(prepared, start, end) && (start === 0 ? nextIsMain : prevIsMain);
      if (edgeWrapped) {
        // 片头/片尾异前缀短块：列表边缘 + DISCONTINUITY 边界，等价于被两侧正片夹住的强佐证
        score += 2;
      } else if (hasBoundaryWrap(prepared, start, end) && start !== 0 && end + 1 < prepared.length) {
        score += 1;
      }
      if (runItems.some(item => item.keyword)) {
        score += 2;
        reasons.push('ad-keyword');
      }
      // 仅连续多片分组（runLen >= 2）内部成簇重复才计重复信号；
      // 孤立单片在全片各处分散复用 3 次（如过场素材）不算广告证据
      const dupInRun = runItems.filter(item => item.duplicateCount >= AD_DUPLICATE_MIN_COUNT).length;
      if (runLen >= 2 && dupInRun >= Math.ceil(runItems.length * 0.5)) {
        score += 2;
        reasons.push('duplicate-uri');
      }
      if (fpsReliable && fpsFitRatio(runItems, mainFps) < 0.5) {
        score += 2;
        reasons.push('fps-mismatch');
      }
      if (dominantKeyMode(runItems) !== mainKey) {
        score += 2;
        reasons.push('key-mismatch');
      }

      if (score >= AD_SCORE_THRESHOLD) markRange(start, end, reasons);
    }
  }

  if (!removeReasons.size) return unchanged(false);

  let removedDuration = 0;
  const removed: TsItemInfo[] = [];
  const data: TsItemInfo[] = [];
  for (const item of prepared) {
    if (removeReasons.has(item.index)) {
      removed.push(item.info);
      removedDuration += segmentDuration(item);
    } else {
      data.push(item.info);
    }
  }

  if (!data.length || (totalDuration > 0 && removedDuration > totalDuration * AD_MAX_REMOVE_RATIO)) {
    return unchanged(true, 'ratio-exceeded');
  }

  const reasons = new Set<AdFilterReason>();
  for (const set of removeReasons.values()) {
    for (const reason of set) reasons.add(reason);
  }

  return {
    data,
    removed,
    removedDuration: Number(removedDuration.toFixed(2)),
    reasons: [...reasons],
    aborted: false,
    removedReasons: removeReasons,
  };
}

/**
 * 将过滤结果汇总为可持久化、可展示的统计信息。
 *
 * 区间使用**过滤前的原始时间轴**：既便于用户在预览时定位，也能直接回填到
 * `ignoreSegments`（该参数作用于重排前的播放列表）。
 */
export function buildAdFilterStats(
  segments: TsItemInfo[],
  result: AdFilterResult,
  status: AdFilterStatus = result.removed.length ? 'filtered' : 'none'
): AdFilterStats {
  const originalDuration = Number(segments.reduce((sum, item) => sum + (Number(item.duration) || 0), 0).toFixed(2));
  const base: AdFilterStats = {
    status,
    removedCount: result.removed.length,
    removedDuration: result.removedDuration,
    originalTsCount: segments.length,
    originalDuration,
    reasons: result.reasons,
    ranges: [],
  };
  if (result.aborted && status === 'none') {
    base.status = result.abortedReason === 'ratio-exceeded' ? 'aborted-ratio' : 'aborted-few-segments';
  }
  if (!result.removed.length) return base;

  const removedSet = new Set(result.removed);
  const ranges: AdFilterRange[] = [];
  let current: AdFilterRange | null = null;
  const pushRange = () => {
    if (current) ranges.push(current);
    current = null;
  };

  segments.forEach((seg, index) => {
    if (!removedSet.has(seg)) {
      pushRange();
      return;
    }
    const start = Number(seg.timeline) || 0;
    const end = start + (Number(seg.duration) || 0);
    const reasons = [...(result.removedReasons?.get(index) || [])];
    if (current && Math.abs(current.end - start) < 0.05) {
      current.end = Number(end.toFixed(3));
      current.duration = Number((current.duration + (Number(seg.duration) || 0)).toFixed(2));
      current.count += 1;
      for (const reason of reasons) {
        if (!current.reasons.includes(reason)) current.reasons.push(reason);
      }
    } else {
      pushRange();
      current = {
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        duration: Number((Number(seg.duration) || 0).toFixed(2)),
        count: 1,
        reasons,
      };
    }
  });
  pushRange();
  base.ranges = ranges;
  return base;
}

/** 未执行过滤（关闭、非点播、外挂轨道等）时的统计占位 */
export function emptyAdFilterStats(segments: TsItemInfo[], status: AdFilterStatus): AdFilterStats {
  return buildAdFilterStats(segments, { data: segments, removed: [], removedDuration: 0, reasons: [], aborted: false }, status);
}

/**
 * 手动按时间区间（ignoreSegments）跳过时的统计。
 * 若跳过区间来自预检识别结果，可传入 `detectedReasons` 保留命中的规则标签。
 */
export function buildManualAdFilterStats(
  segments: TsItemInfo[],
  removed: TsItemInfo[],
  detectedReasons?: Map<number, Set<AdFilterReason>>
): AdFilterStats {
  const removedSet = new Set(removed);
  const removedReasons = new Map<number, Set<AdFilterReason>>();
  const reasons = new Set<AdFilterReason>();
  segments.forEach((seg, index) => {
    if (!removedSet.has(seg)) return;
    const hit = detectedReasons?.get(index);
    if (!hit?.size) return;
    removedReasons.set(index, new Set(hit));
    for (const reason of hit) reasons.add(reason);
  });
  const removedDuration = Number(removed.reduce((sum, item) => sum + (Number(item.duration) || 0), 0).toFixed(2));
  const result: AdFilterResult = {
    data: segments.filter(seg => !removedSet.has(seg)),
    removed,
    removedDuration,
    reasons: [...reasons],
    aborted: false,
    removedReasons,
  };
  return buildAdFilterStats(segments, result, 'manual');
}
