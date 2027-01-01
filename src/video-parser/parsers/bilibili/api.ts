import { getLang, t } from '../../../lib/i18n.js';
import { formatHeaders, getRetry, logger, request } from '../../../lib/utils.js';
import { encWbi, getWbiMixinKey } from './wbi.js';

export const BILI_API = 'https://api.bilibili.com';
export const BILI_REFERER = 'https://www.bilibili.com/';
export const BILI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** DASH 格式：音视频分离 */
export const FNVAL_DASH = 16;
/** DASH + 4K 分辨率 */
export const FNVAL_DASH_4K = 16 | 128;
/** MP4(durl) 格式：音视频已合并为单个文件 */
export const FNVAL_MP4 = 1;

export interface BiliApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T | null;
}

export interface BiliPage {
  cid: number;
  page: number;
  part: string;
  duration: number;
}

export interface BiliVideoInfo {
  bvid: string;
  aid: number;
  cid: number;
  title: string;
  part: string;
  duration: number;
  owner: string;
  mid: number;
  cover: string;
  pages: BiliPage[];
  view: number;
  like: number;
  pubdate: number;
}

/** DASH 中的一条流 */
export interface BiliStream {
  id: number;
  codecs: string;
  bandwidth: number;
  width?: number;
  height?: number;
  baseUrl?: string;
  base_url?: string;
  backupUrl?: string[];
  backup_url?: string[];
}

/** durl 中的一个文件 */
export interface BiliDurl {
  url: string;
  size: number;
  length: number;
  backup_url?: string[];
}

/** 接口声明支持的画质项，用于提示「登录/会员后才能拿到更高画质」 */
export interface BiliSupportFormat {
  quality: number;
  new_description?: string;
  display_desc?: string;
}

export interface BiliPlayUrl {
  quality: number;
  accept_quality: number[];
  support_formats?: BiliSupportFormat[];
  dash?: { video?: BiliStream[]; audio?: BiliStream[] };
  durl?: BiliDurl[];
}

/** 解析出的取流结果 */
export interface BiliStreams {
  /** 视频流地址 */
  videoUrl: string;
  /** 音频流地址（DASH 音视频分离时存在） */
  audioUrl?: string;
  /** 视频流备用地址，主地址失效时重试 */
  backupUrls: string[];
  /** 音频流备用地址 */
  audioBackupUrls: string[];
  /** 实际清晰度 id */
  quality: number;
  /** 接口声明支持、但当前账号拿不到的画质描述 */
  missingQualities: string[];
}

/** 请求 B 站接口并校验业务状态码 */
async function biliGet<T>(url: string, headers: Record<string, string>): Promise<T> {
  const { data } = await getRetry<BiliApiResponse<T>>(url, headers);
  if (!data) throw new Error('B 站接口返回为空');
  if (data.code !== 0) throw new Error(data.message || `B 站接口请求失败(code=${data.code})`);
  return data.data as T;
}

/** view 接口返回的原始结构（仅声明用到的字段） */
interface BiliViewData {
  bvid?: string;
  aid?: number;
  cid?: number;
  title?: string;
  duration?: number;
  pubdate?: number;
  pic?: string;
  owner?: { mid?: number; name?: string };
  stat?: { view?: number; like?: number };
  pages?: Array<{ cid?: number; page?: number; part?: string; duration?: number }>;
}

/** 获取视频信息（标题、分P、UP 主等），该接口无需签名 */
export async function getVideoInfo(bvid: string, headers: Record<string, string>): Promise<BiliVideoInfo> {
  const data = await biliGet<BiliViewData>(`${BILI_API}/x/web-interface/view?bvid=${bvid}`, headers);

  const pages: BiliPage[] = (data.pages || []).map((p, idx) => ({
    cid: p.cid || 0,
    page: p.page || idx + 1,
    part: p.part || '',
    duration: p.duration || 0,
  }));

  return {
    bvid: data.bvid || bvid,
    aid: data.aid || 0,
    cid: data.cid || pages[0]?.cid || 0,
    title: data.title || '',
    part: pages[0]?.part || '',
    duration: data.duration || 0,
    owner: data.owner?.name || '',
    mid: data.owner?.mid || 0,
    cover: data.pic || '',
    pages,
    view: data.stat?.view || 0,
    like: data.stat?.like || 0,
    pubdate: data.pubdate || 0,
  };
}

export interface BiliListVideo {
  bvid: string;
  title: string;
}

interface BiliFavoriteData {
  medias?: Array<{ bvid?: string; title?: string }>;
  has_more?: boolean;
}

/** 获取用户默认收藏夹 id，用于不带 fid 的收藏主页 */
export async function getDefaultFavoriteId(mid: string, headers: Record<string, string>): Promise<string> {
  const qs = new URLSearchParams({ up_mid: mid, pn: '1', ps: '1', type: '0' }).toString();
  const data = await biliGet<{ list?: Array<{ id?: number; fid?: number }> }>(`${BILI_API}/x/v3/fav/folder/created/list?${qs}`, headers);
  const mediaId = data.list?.[0]?.id || data.list?.[0]?.fid;
  if (!mediaId) throw new Error('未找到 B 站默认收藏夹');
  return String(mediaId);
}

/** 获取收藏夹中的视频，按接口分页直到取完 */
export async function getFavoriteVideos(mediaId: string, headers: Record<string, string>): Promise<BiliListVideo[]> {
  const videos: BiliListVideo[] = [];
  let page = 1;

  while (true) {
    const qs = new URLSearchParams({ media_id: mediaId, pn: String(page), ps: '40', platform: 'web' }).toString();
    const data = await biliGet<BiliFavoriteData>(`${BILI_API}/x/v3/fav/resource/list?${qs}`, headers);
    const medias = data.medias || [];
    videos.push(...medias.filter(item => item.bvid).map(item => ({ bvid: item.bvid, title: item.title || item.bvid })));
    if (!data.has_more || !medias.length) break;
    page++;
  }

  return videos;
}

/** 获取当前登录账号的稍后再看列表 */
export async function getWatchLaterVideos(headers: Record<string, string>): Promise<BiliListVideo[]> {
  if (!/(?:^|;\s*)SESSDATA=/i.test(headers.cookie || '')) {
    throw new Error('获取 B 站稍后再看列表需要登录 Cookie（SESSDATA）');
  }

  const data = await biliGet<{ list?: Array<{ bvid?: string; title?: string }> }>(`${BILI_API}/x/v2/history/toview`, headers);
  return (data.list || []).filter(item => item.bvid).map(item => ({ bvid: item.bvid, title: item.title || item.bvid }));
}

/** 空间投稿列表接口返回结构（仅声明用到的字段） */
interface BiliSpaceArcData {
  list?: { vlist?: Array<{ bvid?: string; title?: string }> };
  page?: { count?: number; pn?: number; ps?: number };
}

/** 空间投稿列表单页条数 */
const SPACE_PAGE_SIZE = 30;
/** 空间投稿列表最多取回的视频数，避免超大空间淹没下载队列 */
const SPACE_MAX_VIDEOS = 300;

/**
 * 补齐 buvid3 / buvid4 cookie。
 *
 * 空间投稿接口带风控校验，缺少 buvid 时接口会返回 -352（风控校验失败）；
 * 用户已自带 cookie 时直接沿用，不再额外请求。
 */
async function withBuvid(headers: Record<string, string>): Promise<Record<string, string>> {
  if (/(?:^|;\s*)buvid3=/i.test(headers.cookie || '')) return headers;
  try {
    const data = await biliGet<{ b_3?: string; b_4?: string }>(`${BILI_API}/x/frontend/finger/spi`, headers);
    const cookie = [headers.cookie, data.b_3 && `buvid3=${data.b_3}`, data.b_4 && `buvid4=${data.b_4}`].filter(Boolean).join('; ');
    return cookie ? { ...headers, cookie } : headers;
  } catch {
    return headers;
  }
}

/** 生成随机可打印字符（用于风控指纹） */
function randomPrintable(min: number, max: number) {
  const length = min + Math.floor(Math.random() * (max - min + 1));
  let text = '';
  for (let i = 0; i < length; i++) text += String.fromCharCode(32 + Math.floor(Math.random() * 95));
  return text;
}

/**
 * 生成风控（DM）参数。
 *
 * space/wbi/* 网关会校验 dm_img_* 参数，缺失时直接返回 HTTP 412；
 * 这里按公开实现的做法填入随机指纹参数，值为随机内容即可。
 */
function buildDmImgParams() {
  return {
    dm_img_list: '[]',
    dm_img_str: Buffer.from(randomPrintable(16, 64), 'utf8').toString('base64').slice(0, -2),
    dm_cover_img_str: Buffer.from(randomPrintable(32, 128), 'utf8').toString('base64').slice(0, -2),
    dm_img_inter: '{"ds":[],"wh":[6093,6631,31],"of":[430,760,380]}',
  };
}

/**
 * 取回接口自身的错误提示。
 *
 * 网关拦截（HTTP 412）时重试工具只能给出通用错误，这里直接读一次响应，
 * 优先使用接口返回的业务提示（如「风控校验失败」「账号未登录」）。
 */
async function probeSpaceError(url: string, headers: Record<string, string>): Promise<string> {
  try {
    const res = await request.request<BiliApiResponse<unknown>>(
      'GET',
      url,
      null,
      { headers: formatHeaders(headers), rejectUnauthorized: false },
      false
    );
    const status = res.response?.statusCode || 0;
    const body = res.data;
    if (body && typeof body === 'object' && body.message) return body.message;
    return status ? `HTTP ${status}` : '';
  } catch {
    return '';
  }
}

/**
 * 获取 UP 主空间投稿列表（space.bilibili.com/<mid>/video）。
 *
 * 该接口需要 WBI 签名、buvid cookie 与风控参数，登录后可取到完整列表：
 * 未登录或触发风控时接口会返回错误码（-101 账号未登录 / -352 风控校验失败），
 * 此处统一转换为可读的错误信息，避免抛出无意义的原始报错。
 */
export async function getSpaceVideos(mid: string, headers: Record<string, string>, maxVideos = SPACE_MAX_VIDEOS): Promise<BiliListVideo[]> {
  try {
    const videos: BiliListVideo[] = [];
    const mixinKey = await getWbiMixinKey(headers);
    const requestHeaders = await withBuvid(headers);
    let page = 1;

    while (videos.length < maxVideos) {
      const params = {
        mid,
        pn: page,
        ps: SPACE_PAGE_SIZE,
        index: 1,
        order: 'pubdate',
        order_avoided: 'true',
        platform: 'web',
        web_location: 1550101,
        ...buildDmImgParams(),
      };
      const signed = encWbi(params, mixinKey);
      const qs = Object.entries(signed)
        .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
        .join('&');
      const url = `${BILI_API}/x/space/wbi/arc/search?${qs}`;

      let data: BiliSpaceArcData;
      try {
        data = await biliGet<BiliSpaceArcData>(url, requestHeaders);
      } catch (error) {
        const detail = (await probeSpaceError(url, requestHeaders)) || (error as Error)?.message || String(error);
        // 首页失败说明整个列表不可用（未登录/风控），必须抛出明确错误；后续分页失败则保留已取到的部分
        if (!videos.length) throw new Error(detail);
        logger.warn('[bilibili]空间投稿列表分页失败:', detail);
        break;
      }

      const vlist = data.list?.vlist || [];
      videos.push(...vlist.filter(item => item.bvid).map(item => ({ bvid: item.bvid, title: item.title || item.bvid })));

      const total = Number(data.page?.count) || 0;
      if (!vlist.length || !total || page * SPACE_PAGE_SIZE >= total) break;
      page++;
      // 连续翻页过快会触发 B 站 IP 风控，稍作等待
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    return videos.slice(0, maxVideos);
  } catch (error) {
    throw new Error(t('bilibili.parseFailed', getLang(), { message: (error as Error)?.message || String(error) }));
  }
}

/** 从流信息中取出可用的地址列表 */
function getStreamUrls(stream: BiliStream) {
  const primary = stream.baseUrl || stream.base_url || '';
  const backups = stream.backupUrl || stream.backup_url || [];
  return { primary, backups };
}

/**
 * 找出接口声明支持、但当前账号拿不到的画质。
 *
 * 与 yt-dlp 的 `_check_missing_formats` 同思路：把「登录/大会员才能下载」显式告知用户，
 * 避免用户误以为视频本来只有低画质。
 */
export function getMissingQualities(playUrl: BiliPlayUrl, available: Set<number>) {
  return (playUrl.support_formats || [])
    .filter(item => !available.has(item.quality))
    .map(item => item.new_description || item.display_desc || String(item.quality))
    .filter(Boolean);
}

/**
 * 选择视频流。
 *
 * 优先 H.264(avc1) —— 兼容性最好，合并进 mp4 后各端都能播放；
 * 其次 H.265(hvc1)；再退而求其次取任意编码（可能为 AV1）。
 * 同清晰度下按码率从高到低选择。
 */
function pickVideoStream(streams: BiliStream[]) {
  const ranked = [...streams].sort((a, b) => {
    const codecWeight = (s: BiliStream) => (s.codecs?.startsWith('avc1') ? 2 : s.codecs?.startsWith('hvc1') ? 1 : 0);
    const codecDiff = codecWeight(b) - codecWeight(a);
    if (codecDiff !== 0) return codecDiff;
    if (b.id !== a.id) return b.id - a.id;
    return (b.bandwidth || 0) - (a.bandwidth || 0);
  });
  return ranked[0];
}

/** 选择音频流：取码率最高的 AAC */
function pickAudioStream(streams: BiliStream[]) {
  const aac = streams.filter(s => s.codecs?.startsWith('mp4a'));
  const pool = aac.length ? aac : streams;
  return [...pool].sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0];
}

/**
 * 获取 DASH 音视频分离流。
 *
 * @param useWbi 是否使用 WBI 签名接口（登录后画质更高，未登录时会被限流到 480P）
 */
export async function getDashStreams(
  bvid: string,
  cid: number,
  headers: Record<string, string>,
  useWbi: boolean
): Promise<BiliStreams | null> {
  const baseParams = { bvid, cid, qn: useWbi ? 120 : 80, fnval: useWbi ? FNVAL_DASH_4K : FNVAL_DASH, fnver: 0, fourk: 1 };

  let playUrl: BiliPlayUrl;
  if (useWbi) {
    const mixinKey = await getWbiMixinKey(headers);
    const signed = encWbi(baseParams, mixinKey);
    const qs = Object.entries(signed)
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    playUrl = await biliGet<BiliPlayUrl>(`${BILI_API}/x/player/wbi/playurl?${qs}`, headers);
  } else {
    // 未登录时，旧接口配合 try_look=1 可拿到 1080P（实测），WBI 接口则会被限制到 480P
    const qs = new URLSearchParams({ ...baseParams, try_look: '1' } as unknown as Record<string, string>).toString();
    playUrl = await biliGet<BiliPlayUrl>(`${BILI_API}/x/player/playurl?${qs}`, headers);
  }

  const videos = playUrl.dash?.video || [];
  const audios = playUrl.dash?.audio || [];
  if (!videos.length) return null;

  const video = pickVideoStream(videos);
  const audio = pickAudioStream(audios);
  const videoUrls = getStreamUrls(video);
  if (!videoUrls.primary) return null;

  const audioUrls = audio ? getStreamUrls(audio) : { primary: '', backups: [] };

  return {
    videoUrl: videoUrls.primary,
    audioUrl: audioUrls.primary || undefined,
    backupUrls: videoUrls.backups,
    audioBackupUrls: audioUrls.backups,
    quality: video.id,
    missingQualities: getMissingQualities(playUrl, new Set(videos.map(item => item.id))),
  };
}

/** 获取 MP4(durl) 单文件流：音视频已合并，无需二次合并 */
export async function getDurlStream(bvid: string, cid: number, headers: Record<string, string>): Promise<BiliStreams | null> {
  const qs = new URLSearchParams({ bvid, cid: String(cid), qn: '80', fnval: String(FNVAL_MP4), fnver: '0', fourk: '1' }).toString();
  const playUrl = await biliGet<BiliPlayUrl>(`${BILI_API}/x/player/playurl?${qs}`, headers);

  const durl = playUrl.durl?.[0];
  if (!durl?.url) return null;

  return {
    videoUrl: durl.url,
    backupUrls: durl.backup_url || [],
    audioBackupUrls: [],
    quality: playUrl.quality || 0,
    missingQualities: getMissingQualities(playUrl, new Set(playUrl.quality ? [playUrl.quality] : [])),
  };
}
