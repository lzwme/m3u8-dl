import { existsSync, promises, statSync } from 'node:fs';
import type { OutgoingHttpHeaders } from 'node:http';
import { dirname, resolve } from 'node:path';
import { md5, mkdirp } from '@lzwme/fe-utils';
import { Parser } from 'm3u8-parser';
import type {
  M3u8AudioTrack,
  M3u8ContainerType,
  M3u8Crypto,
  M3u8DLOptions,
  M3u8Info,
  M3u8MapInfo,
  M3u8SubtitleTrack,
  M3u8Variant,
  TsItemInfo,
} from '../types/m3u8.js';
import { detectContainerByFile, detectContainerByHeader, detectContainerType, getSegmentExt } from './container.js';
import { decryptSegmentData } from './crypto.js';
import { getLang, t } from './i18n.js';
import { createHttpError, getRetry, isExpiredUrlStatus, isOkStatus, logger, sliceByterange, withRangeHeader } from './utils.js';

/** m3u8-parser 未完整导出 EXT-X-MAP 上的 key 信息，这里做类型补全 */
type MapInfoRaw = { uri: string; byterange?: { length: number; offset: number }; key?: { method: string; uri: string; iv?: unknown } };

/**
 * 解析 m3u8 文件
 * @param content m3u8 文件的内容，可为 http 远程地址、本地文件路径
 * @param cacheDir 缓存文件保存目录
 */
export async function parseM3U8(
  content: string,
  cacheDir = './cache',
  headers?: OutgoingHttpHeaders | string,
  options: Pick<M3u8DLOptions, 'quality' | 'audioTrack' | 'subtitle' | 'lang'> = {}
) {
  const lang = getLang(options.lang);
  let url = process.cwd();

  if (content.startsWith('http')) {
    url = content;
    const response = await getRetry<string>(url, headers);
    if (!isOkStatus(response.response.statusCode)) throw createHttpError(response.response.statusCode);
    content = response.data;
  } else if (!content.includes('\n') && existsSync(content)) {
    url = resolve(process.cwd(), content);
    content = await promises.readFile(url, 'utf8');
  }

  if (!content) {
    logger.error('获取播放列表为空！', url);
  }

  logger.debug('starting parsing m3u8 file:', url);

  let parser = new Parser();
  parser.push(content);
  parser.end();
  logger.debug('parser.manifest', parser.manifest);

  let variants: M3u8Variant[] = [];
  let audioTracks: M3u8AudioTrack[] = [];
  let selectedVariant: M3u8Variant | undefined;
  let selectedAudio: M3u8AudioTrack | undefined;
  let subtitleTracks: M3u8SubtitleTrack[] = [];
  let selectedSubtitle: M3u8SubtitleTrack | undefined;

  if (parser.manifest.playlists?.length > 0) {
    variants = parser.manifest.playlists.map(item => {
      const resolution = item.attributes?.RESOLUTION as { width?: number; height?: number } | undefined;
      return {
        uri: new URL((item as unknown as { uri: string }).uri, url).toString(),
        bandwidth: Number(item.attributes?.BANDWIDTH) || 0,
        width: resolution?.width,
        height: resolution?.height,
        audioGroup: item.attributes?.AUDIO as string | undefined,
        subtitleGroup: item.attributes?.SUBTITLES as string | undefined,
      };
    });
    selectedVariant = selectVariant(variants, options.quality, lang);
    audioTracks = getAudioTracks(parser.manifest.mediaGroups, url, selectedVariant.audioGroup);
    selectedAudio = selectAudioTrack(audioTracks, options.audioTrack, lang);
    subtitleTracks = getSubtitleTracks(parser.manifest.mediaGroups, url, selectedVariant.subtitleGroup);
    selectedSubtitle = selectSubtitleTrack(subtitleTracks, options.subtitle, lang);

    url = selectedVariant.uri;
    logger.debug('selectedVariant', selectedVariant, 'selectedAudio', selectedAudio);

    const response = await getRetry<string>(url, headers);
    if (!isOkStatus(response.response.statusCode)) throw createHttpError(response.response.statusCode);
    content = response.data;
    parser = new Parser();
    parser.push(content);
    parser.end();
  }

  const tsList = parser.manifest.segments || [];
  const adMarkedIndexes = getAdMarkedIndexes(content);
  const result: M3u8Info = {
    manifest: parser.manifest,
    variants,
    audioTracks,
    selectedVariant,
    audioTrack: selectedAudio,
    subtitleTracks,
    subtitle: selectedSubtitle,
    /** ts 文件数量 */
    tsCount: tsList.length,
    /** 总时长 */
    duration: 0,
    data: [] as TsItemInfo[],
    /** 加密相关信息 */
    crypto: {},
    /** 分片容器类型，默认为 MPEG-TS */
    container: 'ts',
  };

  if (!result.tsCount) {
    logger.error('m3u8 file error!\n', url, content);
    return result;
  }

  /**
   * 解析 EXT-X-MAP 初始化段。
   * fMP4(m4s) 分片的 `ftyp` + `moov` 均位于初始化段中，
   * 缺失初始化段时，所有分片都无法被解码，也无法合并为可播放的 mp4
   */
  const mapInfoList = tsList.filter(d => d.map?.uri).map(d => d.map as MapInfoRaw);
  if (mapInfoList.length > 1) {
    const mapUriList = [...new Set(mapInfoList.map(d => d.uri))];
    if (mapUriList.length > 1) logger.warn('检测到多个 EXT-X-MAP 初始化段，当前仅使用第一个:', mapUriList.join('\n'));
  }

  const mapInfo = mapInfoList[0];
  const mediaSequence = Number(parser.manifest.mediaSequence) || 0;
  const initSegment = mapInfo?.uri ? await fetchInitSegment(mapInfo, url, cacheDir, result.crypto, headers, mediaSequence) : null;

  if (initSegment) result.initSegment = initSegment;
  result.container = resolveContainer(initSegment, mapInfo?.uri, tsList[0].uri);

  const segmentExt = getSegmentExt(result.container);

  /**
   * RFC 8216 §4.3.2.2：`BYTERANGE` 省略 offset 时，区间起始为同一 url 上一个分片结束之后的字节。
   * m3u8-parser 只做字面解析，这里补全隐式 offset，避免共用 url 的分片请求同一区间、缓存文件相互覆盖
   */
  const lastByteEnd = new Map<string, number>();

  let timelineSec = 0;
  for (const [i, item] of tsList.entries()) {
    if (!item.uri.includes('://')) item.uri = new URL(item.uri, url).toString();

    if (item.key) {
      const tsKeyInfo = item.key;
      if (!tsKeyInfo.uri.includes('://')) tsKeyInfo.uri = new URL(tsKeyInfo.uri, url).toString();
      await fetchKeyInfo(tsKeyInfo.method, tsKeyInfo.uri, result.crypto, tsKeyInfo.iv, headers);
    }

    let byterange = item.byterange;
    if (byterange && byterange.offset == null) {
      const prevEnd = lastByteEnd.get(item.uri);
      if (prevEnd != null) byterange = { ...byterange, offset: prevEnd };
    }
    if (byterange) lastByteEnd.set(item.uri, (byterange.offset ?? 0) + byterange.length);

    // 有 byterange 时纳入区间信息作为缓存文件名种子，避免共用 url 的分片相互覆盖
    const nameSeed = byterange ? `${item.uri}@${byterange.offset ?? 0}+${byterange.length}` : item.uri;

    // m3u8-parser 的 item.timeline 是 discontinuity 分组序号而非秒数，这里按分片时长累计真实时间起点
    const timeline = +timelineSec.toFixed(3);
    timelineSec += Number(item.duration) || 0;

    result.data.push({
      index: i,
      seq: mediaSequence + i,
      duration: item.duration,
      timeline,
      discontinuity: Boolean(item.discontinuity),
      adMarked: adMarkedIndexes.has(i),
      uri: item.uri,
      tsOut: resolve(cacheDir, `${md5(nameSeed)}${segmentExt}`),
      byterange,
      keyUri: item.key?.uri || '',
      m3u8: url,
    });
    result.duration += item.duration;
  }
  result.duration = +Number(result.duration).toFixed(2);
  return result;
}

/** 单个源站标记广告段允许的最大分片数，超出仍未闭合则视为标记异常并整段作废 */
const AD_MARK_MAX_SEGMENTS = 30;
/** 单个源站标记广告段允许的最大时长（秒），超出仍未闭合则视为标记异常并整段作废 */
const AD_MARK_MAX_DURATION = 180;

/** 精确匹配 DISCONTINUITY 标签本身，排除 EXT-X-DISCONTINUITY-SEQUENCE */
const DISCONTINUITY_TAG_RE = /^#EXT-X-DISCONTINUITY(?:\s|$)/i;
/** 源站广告注释标记（如 `# ppvod-ad-injected v1`） */
const AD_MARK_RE = /ad-injected|ad_injected/i;

/**
 * 找出源站显式标记的广告分片序号。
 *
 * 兼容 `# ppvod-ad-injected` 这类注释，支持两种源站排版：
 * - 注释 -> DISCONTINUITY -> 广告分片 -> DISCONTINUITY -> 正片（起始边界在标记后）；
 * - 注释 -> 广告分片 -> DISCONTINUITY -> 正片（标记紧跟广告分片）。
 *
 * 安全约束（宁可漏标也不误标正片）：
 * - 必须在收集到至少 1 个分片后、遇到下一个闭合的 DISCONTINUITY 才确认标记生效；
 * - 未闭合（直到 EOF 都没有闭合 DISCONTINUITY）或超过 30 片仍未闭合的标记段整段作废，避免延伸到正片；
 * - 精确匹配 `EXT-X-DISCONTINUITY` 标签，不会被 `EXT-X-DISCONTINUITY-SEQUENCE` 干扰。
 *
 * m3u8-parser 不保留普通注释行，因此在原始文本层面单独扫描。
 */
export function getAdMarkedIndexes(content: string): Set<number> {
  const confirmed = new Set<number>();
  let pending: number[] = [];
  let pendingDuration = 0;
  let nextDuration = 0;
  let inAd = false;
  let startBoundarySeen = false;
  let segIndex = -1;

  const resetPending = () => {
    inAd = false;
    startBoundarySeen = false;
    pending = [];
    pendingDuration = 0;
    nextDuration = 0;
  };

  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      if (line.startsWith('#EXTINF:')) {
        nextDuration = Number(line.slice(8).split(',')[0]) || 0;
        continue;
      }
      if (!line.toUpperCase().startsWith('#EXT') && AD_MARK_RE.test(line)) {
        // 新标记开始时，上一段若未闭合则直接作废
        resetPending();
        inAd = true;
        continue;
      }
      if (inAd && DISCONTINUITY_TAG_RE.test(line)) {
        if (pending.length > 0) {
          for (const idx of pending) confirmed.add(idx);
          resetPending();
        } else if (startBoundarySeen) {
          // 标记后连续两个 DISCONTINUITY 且中间没有任何分片：说明广告区间为空，立即退出标记状态
          resetPending();
        } else {
          // 标记后的起始 DISCONTINUITY，继续保持 inAd 等待广告分片
          startBoundarySeen = true;
        }
      }
      continue;
    }
    segIndex++;
    if (inAd) {
      if (pending.length >= AD_MARK_MAX_SEGMENTS || pendingDuration + nextDuration > AD_MARK_MAX_DURATION) {
        // 超上限仍未闭合：视为标记异常，整段作废
        resetPending();
      } else {
        pending.push(segIndex);
        pendingDuration += nextDuration;
      }
      nextDuration = 0;
    } else {
      nextDuration = 0;
    }
  }
  // 文件结束仍有未闭合 pending：不并入 confirmed，直接丢弃

  return confirmed;
}

export function selectVariant(variants: M3u8Variant[], quality: string | number | undefined, lang: string) {
  const sorted = [...variants].sort((a, b) => a.bandwidth - b.bandwidth);
  const value = String(quality ?? 'best')
    .trim()
    .toLowerCase();
  if (!value || value === 'best' || value === 'high') return sorted.at(-1);
  if (value === 'worst' || value === 'low') return sorted[0];

  const numeric = Number(value.replace(/p$/, ''));
  const selected = Number.isFinite(numeric)
    ? sorted.find(item => item.height === numeric) || sorted.find(item => item.bandwidth === numeric)
    : undefined;
  if (!selected) {
    const available = variants.map(item => (item.height ? `${item.height}p(${item.bandwidth})` : String(item.bandwidth))).join(', ');
    throw new Error(t('parse.qualityNotFound', lang, { value, available }));
  }
  return selected;
}

function getAudioTracks(mediaGroups: unknown, baseUrl: string, selectedGroup?: string): M3u8AudioTrack[] {
  const groups = (mediaGroups as { AUDIO?: Record<string, Record<string, { uri?: string; language?: string; default?: unknown }>> })?.AUDIO;
  const result: M3u8AudioTrack[] = [];
  for (const [groupId, tracks] of Object.entries(groups || {})) {
    if (selectedGroup && groupId !== selectedGroup) continue;
    for (const [name, track] of Object.entries(tracks)) {
      if (!track.uri) continue;
      result.push({
        id: `${groupId}:${name}`,
        groupId,
        name,
        language: track.language,
        uri: new URL(track.uri, baseUrl).toString(),
        isDefault: track.default === true || String(track.default).toUpperCase() === 'YES',
      });
    }
  }
  return result;
}

/** 媒体轨（音轨与字幕轨）的公共字段，供统一的匹配逻辑使用 */
interface MediaTrackLike {
  id: string;
  name?: string;
  language?: string;
  isDefault?: boolean;
}

/**
 * 按选择器匹配媒体轨，音轨与字幕轨共用同一套匹配规则。
 *
 * 选择器支持 `none`（禁用）、`default`（默认轨）以及轨道的 id / 名称 / 语言。
 * `fallbackToDefault` 决定未指定选择器时是否回退到默认轨：
 * 外挂音轨默认启用（部分流的视频轨本身不含音频），字幕默认不下载。
 */
export function selectMediaTrack<T extends MediaTrackLike>(
  tracks: T[],
  selector: string | undefined,
  lang: string,
  options: { fallbackToDefault: boolean; missingKey: string; notFoundKey: string }
) {
  const value = selector?.trim();
  if (value?.toLowerCase() === 'none') return undefined;
  if (!tracks.length) {
    if (value) throw new Error(t(options.missingKey, lang, { value }));
    return undefined;
  }
  if (!value) return options.fallbackToDefault ? tracks.find(track => track.isDefault) || tracks[0] : undefined;
  if (value.toLowerCase() === 'default') return tracks.find(track => track.isDefault) || tracks[0];

  const normalized = value.toLowerCase();
  const selected = tracks.find(track => [track.id, track.name, track.language].some(key => key?.toLowerCase() === normalized));
  if (!selected) {
    throw new Error(t(options.notFoundKey, lang, { value, available: tracks.map(track => track.id).join(', ') }));
  }
  return selected;
}

export function selectAudioTrack(tracks: M3u8AudioTrack[], audioTrack: string | undefined, lang: string) {
  return selectMediaTrack(tracks, audioTrack, lang, {
    fallbackToDefault: true,
    missingKey: 'parse.audioTrackMissing',
    notFoundKey: 'parse.audioTrackNotFound',
  });
}

function getSubtitleTracks(mediaGroups: unknown, baseUrl: string, selectedGroup?: string): M3u8SubtitleTrack[] {
  const groups = (
    mediaGroups as {
      SUBTITLES?: Record<string, Record<string, { uri?: string; language?: string; default?: unknown; forced?: unknown }>>;
    }
  )?.SUBTITLES;
  const result: M3u8SubtitleTrack[] = [];
  for (const [groupId, tracks] of Object.entries(groups || {})) {
    if (selectedGroup && groupId !== selectedGroup) continue;
    for (const [name, track] of Object.entries(tracks)) {
      if (!track.uri) continue;
      result.push({
        id: `${groupId}:${name}`,
        groupId,
        name,
        language: track.language,
        uri: new URL(track.uri, baseUrl).toString(),
        isDefault: track.default === true || String(track.default).toUpperCase() === 'YES',
        forced: track.forced === true || String(track.forced).toUpperCase() === 'YES',
      });
    }
  }
  return result;
}

export function selectSubtitleTrack(tracks: M3u8SubtitleTrack[], subtitle: string | undefined, lang: string) {
  return selectMediaTrack(tracks, subtitle, lang, {
    fallbackToDefault: false,
    missingKey: 'parse.subtitleTrackMissing',
    notFoundKey: 'parse.subtitleNotFound',
  });
}

/** 确定分片的容器类型。优先以初始化段的实际文件头为准，其次依据 url 后缀推断 */
function resolveContainer(initSegment: M3u8MapInfo | null, mapUri: string | undefined, firstSegmentUri: string): M3u8ContainerType {
  if (initSegment?.container && initSegment.container !== 'unknown') return initSegment.container;

  const byUri = detectContainerType(mapUri || firstSegmentUri);
  if (byUri !== 'unknown') return byUri;

  // 有 EXT-X-MAP 但无法识别时，按 fMP4 处理（EXT-X-MAP 几乎只用于 fMP4/CMAF）
  return mapUri ? 'fmp4' : 'ts';
}

/** 获取并缓存加密 key */
async function fetchKeyInfo(method: string, uri: string, crypto: M3u8Info['crypto'], iv: unknown, headers?: OutgoingHttpHeaders | string) {
  if (!uri || crypto[uri]) return;

  const r = await getRetry(uri, headers);

  if (r.response.statusCode !== 200) {
    logger.error('获取加密 key 失败:', uri, r.response.statusCode, r.data);
    if (isExpiredUrlStatus(r.response.statusCode)) throw createHttpError(r.response.statusCode);
    return;
  }

  crypto[uri] = {
    uri,
    method: method?.toUpperCase() || 'AES-128',
    iv: typeof iv === 'string' ? new Uint8Array(Buffer.from(iv)) : (iv as M3u8Crypto['iv']),
    key: r.buffer,
  };
}

/**
 * 下载 `EXT-X-MAP` 声明的初始化段到缓存目录。
 * 初始化段体积通常只有几 KB，在解析阶段直接下载，确保后续合并阶段一定可用
 */
async function fetchInitSegment(
  mapInfo: MapInfoRaw,
  baseUrl: string,
  cacheDir: string,
  crypto: M3u8Info['crypto'],
  headers?: OutgoingHttpHeaders | string,
  mediaSequence = 0
): Promise<M3u8MapInfo | null> {
  const uri = mapInfo.uri.includes('://') ? mapInfo.uri : new URL(mapInfo.uri, baseUrl).toString();
  const result: M3u8MapInfo = { uri, tsOut: '', byterange: mapInfo.byterange, keyUri: '' };

  try {
    if (mapInfo.key?.uri) {
      const keyUri = mapInfo.key.uri.includes('://') ? mapInfo.key.uri : new URL(mapInfo.key.uri, baseUrl).toString();
      await fetchKeyInfo(mapInfo.key.method, keyUri, crypto, mapInfo.key.iv, headers);
      result.keyUri = keyUri;
    }

    // 初始化段本质为 MP4(ftyp+moov)，固定扩展名以保证缓存查找键与落盘文件名一致、缓存可复用
    const tsOut = resolve(cacheDir, `init-${md5(uri)}.mp4`);

    if (existsSync(tsOut) && statSync(tsOut).size > 0) {
      result.tsOut = tsOut;
      result.tsSize = statSync(tsOut).size;
      result.container = detectContainerByFile(tsOut) || detectContainerType(uri);
      return result;
    }

    // EXT-X-MAP 支持 BYTERANGE，此时只请求初始化段所在的字节区间
    const r = await getRetry<Buffer>(uri, withRangeHeader(headers, mapInfo.byterange));

    if (!isOkStatus(r.response.statusCode)) {
      logger.warn('[EXT-X-MAP][failed]', r.response.statusCode, uri, r.data);
      if (isExpiredUrlStatus(r.response.statusCode)) throw createHttpError(r.response.statusCode);
      return null;
    }

    if (!r.buffer?.byteLength) {
      logger.warn('[EXT-X-MAP][empty]', uri);
      return null;
    }

    const initBuffer = sliceByterange(r.buffer, mapInfo.byterange);
    const data = decryptSegmentData(initBuffer, result.keyUri ? crypto[result.keyUri] : undefined, mediaSequence);
    const container = detectContainerByHeader(data.subarray(0, 256)) || detectContainerType(uri) || 'fmp4';

    mkdirp(dirname(tsOut));
    await promises.writeFile(tsOut, data);

    result.tsOut = tsOut;
    result.tsSize = data.byteLength;
    result.container = container;
    logger.debug('[EXT-X-MAP]', { uri, tsOut, container, size: data.byteLength });

    return result;
  } catch (e) {
    logger.warn('[EXT-X-MAP][error]', uri, (e as Error)?.message || e);
    if (isExpiredUrlStatus(e)) throw e;
    return null;
  }
}

// parseM3U8('', 't.m3u8').then(d => console.log(d));
