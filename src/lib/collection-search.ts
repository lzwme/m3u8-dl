import type {
  CollectionApiProbeResult,
  CollectionApiType,
  CollectionCategory,
  CollectionDetail,
  CollectionListResult,
  CollectionPlayGroup,
  CollectionSearchItem,
  CollectionSearchResponse,
} from '../types/contract.js';
import { getLang, t } from './i18n.js';
import { request } from './utils.js';

const PROBE_TIMEOUT = 8000;
const SEARCH_TIMEOUT = 15000;
const LIST_TIMEOUT = 20000;
const PROBE_SEARCH_KEYWORD = 'test';

/** 常见苹果 CMS 采集接口路径，用于仅输入域名时的自动探测 */
const COMMON_API_PATHS = [
  '/api.php/provide/vod/',
  '/provide/vod/',
  '/api.php/provide/vod/at/json/',
  '/inc/api.php',
  '/api.php/provide/vod/at/xml/',
];

/** 归一化后的原始响应结构（list 元素已完成基础字段清洗） */
interface RawCollectionPayload {
  total: number;
  page: number;
  pagecount: number;
  pageSize: number;
  list: CollectionSearchItem[];
  class: CollectionCategory[];
}

interface ParsedCollectionResponse {
  apiType: CollectionApiType;
  payload: RawCollectionPayload;
  hasList: boolean;
  hasClass: boolean;
}

export interface CollectionSearchSiteTarget {
  id?: string;
  name: string;
  api: string;
  apiType?: CollectionApiType;
}

export interface CollectionFetchListOptions {
  /** 页码（1 起始），默认 1 */
  page?: number;
  /** 分类 id（苹果 CMS 的 `t` 参数），缺省为全部分类 */
  typeId?: string | number;
  /** 搜索关键字；非空时按关键字检索并支持分页 */
  keyword?: string;
}

export interface CollectionSearchOptions {
  /** 页码（1 起始），默认 1 */
  page?: number;
  /** 分类 id（苹果 CMS 的 `t` 参数，支持的源生效） */
  typeId?: string | number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function decodeXml(raw: string) {
  const trimmed = raw.trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(trimmed);
  if (cdata) return decodeXmlEntities(cdata[1]);
  return decodeXmlEntities(trimmed);
}

function decodeXmlEntities(text: string) {
  return text.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (match, entity: string) => {
    if (entity === 'amp') return '&';
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x') || entity.startsWith('#X')) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    if (entity.startsWith('#')) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return match;
  });
}

function xmlTag(block: string, tag: string) {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
  return match ? decodeXml(match[1]) : '';
}

function xmlAttr(attrs: string, name: string) {
  const match = new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(attrs);
  return match ? decodeXml(match[1]) : '';
}

/** 去掉简介 HTML 标签与多余空白（前端只按纯文本渲染，杜绝 XSS） */
function stripHtml(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toCleanString(value: unknown): string | undefined {
  if (value == null) return undefined;
  const s = String(value).trim();
  return s || undefined;
}

function toIdValue(value: unknown): number | string | undefined {
  if (value == null || value === '') return undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const s = String(value).trim();
  if (!s) return undefined;
  return /^\d+$/.test(s) ? Number(s) : s;
}

/** 统一清洗 JSON / XML 单条影片字段，收敛别名并清理空值 */
export function normalizeCollectionItem(raw: Record<string, unknown>, apiBaseUrl?: string): CollectionSearchItem | null {
  const id = toIdValue(raw.vod_id ?? raw.id);
  const name = toCleanString(raw.vod_name ?? raw.name);
  if (id == null || !name) return null;

  let pic = toCleanString(raw.vod_pic ?? raw.pic);
  if (pic && apiBaseUrl) {
    if (pic.startsWith('//')) pic = `https:${pic}`;
    else if (pic.startsWith('/')) {
      try {
        pic = new URL(pic, apiBaseUrl).toString();
      } catch {
        // keep original pic
      }
    }
  }

  const contentRaw = toCleanString(raw.vod_content ?? raw.content ?? raw.des);
  const blurbRaw = toCleanString(raw.vod_blurb ?? raw.blurb);
  const content = contentRaw ? stripHtml(contentRaw) || contentRaw : undefined;
  const blurb = blurbRaw ? stripHtml(blurbRaw) || blurbRaw : undefined;

  const doubanScore = toCleanString(raw.vod_douban_score ?? raw.douban_score ?? raw.score_douban);
  const score = toCleanString(raw.vod_score ?? raw.score);

  const item: CollectionSearchItem = {
    vod_id: id,
    vod_name: name,
    type_id: toIdValue(raw.type_id ?? raw.tid),
    type_name: toCleanString(raw.type_name ?? raw.type),
    vod_sub: toCleanString(raw.vod_sub ?? raw.sub),
    vod_en: toCleanString(raw.vod_en ?? raw.en),
    vod_year: toCleanString(raw.vod_year ?? raw.year),
    vod_time: toCleanString(raw.vod_time ?? raw.last ?? raw.time),
    vod_remarks: toCleanString(raw.vod_remarks ?? raw.note ?? raw.remarks),
    vod_pic: pic,
    vod_actor: toCleanString(raw.vod_actor ?? raw.actor),
    vod_director: toCleanString(raw.vod_director ?? raw.director),
    vod_area: toCleanString(raw.vod_area ?? raw.area),
    vod_lang: toCleanString(raw.vod_lang ?? raw.lang),
    vod_class: toCleanString(raw.vod_class ?? raw.class),
    vod_tag: toCleanString(raw.vod_tag ?? raw.tag),
    vod_douban_score: doubanScore && doubanScore !== '0.0' && doubanScore !== '0' ? doubanScore : undefined,
    vod_score: score && score !== '0.0' && score !== '0' ? score : undefined,
    vod_isend: typeof raw.vod_isend === 'number' || typeof raw.vod_isend === 'boolean' ? raw.vod_isend : undefined,
    vod_blurb: blurb,
    vod_content: content,
    vod_play_url: toCleanString(raw.vod_play_url ?? raw.play_url),
    vod_play_from: toCleanString(raw.vod_play_from ?? raw.play_from),
  };

  for (const key of Object.keys(item) as Array<keyof CollectionSearchItem>) {
    if (item[key] === undefined) delete item[key];
  }
  return item;
}

function parseCategoriesJson(rawList: unknown[]): CollectionCategory[] {
  const categories: CollectionCategory[] = [];
  for (const entry of rawList) {
    if (!isRecord(entry)) continue;
    const id = toIdValue(entry.type_id ?? entry.id);
    const name = toCleanString(entry.type_name ?? entry.name);
    if (id == null || !name) continue;
    const pid = toIdValue(entry.type_pid ?? entry.pid ?? 0);
    categories.push({ type_id: id, type_name: name, type_pid: pid ?? 0 });
  }
  return categories;
}

/** 将苹果 CMS XML 响应转换为与 JSON 响应一致的结构 */
function parseMaccmsXml(xml: string): ParsedCollectionResponse | null {
  const listMatch = /<list\b([^>]*)>([\s\S]*?)<\/list>/i.exec(xml);
  if (!listMatch) return null;

  const attrs = listMatch[1];
  const body = listMatch[2];
  const list: CollectionSearchItem[] = [];
  const videoRe = /<video\b[^>]*>([\s\S]*?)<\/video>/gi;
  let videoMatch: RegExpExecArray | null;

  while ((videoMatch = videoRe.exec(body))) {
    const block = videoMatch[1];
    const name = xmlTag(block, 'name') || xmlTag(block, 'title');
    if (!name) continue;

    let vodPlayFrom = '';
    let vodPlayUrl = '';
    const dlBlock = /<dl\b[^>]*>([\s\S]*?)<\/dl>/i.exec(block)?.[1];
    if (dlBlock) {
      const froms: string[] = [];
      const urls: string[] = [];
      const ddRe = /<dd\b([^>]*)>([\s\S]*?)<\/dd>/gi;
      let ddMatch: RegExpExecArray | null;
      while ((ddMatch = ddRe.exec(dlBlock))) {
        froms.push(xmlAttr(ddMatch[1], 'flag'));
        urls.push(decodeXml(ddMatch[2]).trim());
      }
      vodPlayFrom = froms.join('$$$');
      vodPlayUrl = urls.join('$$$');
    }

    const item = normalizeCollectionItem({
      id: xmlTag(block, 'id'),
      name,
      tid: xmlTag(block, 'tid'),
      type: xmlTag(block, 'type'),
      note: xmlTag(block, 'note'),
      last: xmlTag(block, 'last') || xmlTag(block, 'time'),
      pic: xmlTag(block, 'pic'),
      actor: xmlTag(block, 'actor'),
      director: xmlTag(block, 'director'),
      year: xmlTag(block, 'year'),
      area: xmlTag(block, 'area'),
      lang: xmlTag(block, 'lang'),
      des: xmlTag(block, 'des') || xmlTag(block, 'content'),
      blurb: xmlTag(block, 'blurb'),
      tag: xmlTag(block, 'tag'),
      class: xmlTag(block, 'class'),
      douban_score: xmlTag(block, 'douban_score'),
      score: xmlTag(block, 'score'),
      play_from: vodPlayFrom || xmlTag(block, 'dt'),
      play_url: vodPlayUrl,
    });
    if (item) list.push(item);
  }

  const classMatch = /<class\b[^>]*>([\s\S]*?)<\/class>/i.exec(xml);
  const categories: CollectionCategory[] = [];
  if (classMatch) {
    const tyRe = /<ty\b([^>]*)>([\s\S]*?)<\/ty>/gi;
    let tyMatch: RegExpExecArray | null;
    while ((tyMatch = tyRe.exec(classMatch[1]))) {
      const id = toIdValue(xmlAttr(tyMatch[1], 'id'));
      const name = decodeXml(tyMatch[2]).trim();
      if (id == null || !name) continue;
      const pid = toIdValue(xmlAttr(tyMatch[1], 'pid')) ?? 0;
      categories.push({ type_id: id, type_name: name, type_pid: pid });
    }
  }

  const page = Number(xmlAttr(attrs, 'page')) || 1;
  const pagecount = Number(xmlAttr(attrs, 'pagecount')) || 1;
  const pageSize = Number(xmlAttr(attrs, 'pagesize')) || list.length || 20;
  const total = Number(xmlAttr(attrs, 'recordcount')) || list.length;

  return {
    apiType: 'xml',
    hasList: true,
    hasClass: categories.length > 0,
    payload: {
      total,
      page,
      pagecount,
      pageSize,
      list,
      class: categories,
    },
  };
}

function parseJsonPayload(value: Record<string, unknown>): ParsedCollectionResponse {
  const hasList = Array.isArray(value.list);
  const rawList = hasList ? (value.list as unknown[]) : [];
  const list = rawList
    .filter(isRecord)
    .map(item => normalizeCollectionItem(item))
    .filter((item): item is CollectionSearchItem => Boolean(item));

  const rawClass = Array.isArray(value.class) ? (value.class as unknown[]) : [];
  const categories = parseCategoriesJson(rawClass);
  const hasClass = categories.length > 0 || rawClass.length > 0;

  const listLen = list.length || rawList.length;
  const pageSize = Number(value.limit ?? value.pagesize ?? value.page_size) || listLen || 20;
  const page = Number(value.page) || 1;
  const total = value.total != null && Number.isFinite(Number(value.total)) ? Number(value.total) : listLen;
  const pagecount = Number(value.pagecount) || (pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1);

  return {
    apiType: 'json',
    hasList,
    hasClass,
    payload: {
      total,
      page,
      pagecount,
      pageSize,
      list,
      class: categories,
    },
  };
}

function parseCollectionResponse(data: unknown, buffer?: Buffer): ParsedCollectionResponse | null {
  if (isRecord(data)) {
    const parsed = parseJsonPayload(data);
    if (parsed.hasList || parsed.hasClass) return parsed;
    return null;
  }

  let text = typeof data === 'string' ? data : buffer ? buffer.toString('utf8') : '';
  text = text.trim();
  if (!text) return null;

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (isRecord(parsed)) {
        const result = parseJsonPayload(parsed);
        if (result.hasList || result.hasClass) return result;
      }
    } catch {
      // fall through to XML / error
    }
  }

  if (text.startsWith('<')) return parseMaccmsXml(text);
  return null;
}

function extractResponseMessage(data: unknown): string {
  if (typeof data === 'string') return data.trim().slice(0, 200);
  if (isRecord(data) && typeof data.msg === 'string') return data.msg.trim();
  return '';
}

/**
 * 规范化采集站 API 地址。
 *
 * 仅输入域名时补全协议；补全常见 `provide/vod` 路径结尾斜杠，并移除协议控制参数
 * （ac/wd/ids/pg/t），避免从复制来的带参数地址重复拼接。
 */
export function normalizeCollectionApiInput(input: string): string {
  const raw = String(input || '').trim();
  if (!raw) throw new Error(t('search.apiUrlInvalid', getLang()));

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/\//, '')}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error(t('search.apiUrlInvalid', getLang()));
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname) throw new Error(t('search.apiUrlInvalid', getLang()));

  url.hash = '';
  if (/\/provide\/vod\/?$/i.test(url.pathname)) url.pathname = url.pathname.replace(/\/provide\/vod\/?$/i, '/provide/vod/');
  for (const key of ['ac', 'wd', 'ids', 'pg', 't', 'at']) url.searchParams.delete(key);
  return url.toString();
}

function buildProbeCandidates(input: string) {
  const normalized = normalizeCollectionApiInput(input);
  const url = new URL(normalized);
  const explicitPath = url.pathname !== '/' || Boolean(url.search);

  if (!explicitPath) {
    return [...new Set(COMMON_API_PATHS.map(path => new URL(path, url.origin).toString()))];
  }

  const candidates = [normalized];
  if (/\/api\.php\/?$/i.test(url.pathname)) {
    const suffix = url.pathname.endsWith('/') ? '' : '/';
    const extra = new URL(`${url.pathname}${suffix}provide/vod/`, url.origin);
    extra.search = url.search;
    candidates.push(extra.toString());
  }
  return [...new Set(candidates)];
}

async function requestCollection(api: string, params: Record<string, string>, timeout: number): Promise<ParsedCollectionResponse> {
  const { data, buffer, response } = await request.get<unknown>(api, params, null, {
    timeout,
    rejectUnauthorized: false,
  });
  const status = response?.statusCode || 0;
  if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);

  const parsed = parseCollectionResponse(data, buffer);
  if (!parsed) {
    const message = extractResponseMessage(data);
    throw new Error(message || t('search.apiResponseInvalid', getLang()));
  }
  return parsed;
}

function normalizeProbeKeyword(params: Record<string, string>) {
  return { ...params, wd: PROBE_SEARCH_KEYWORD };
}

/** 采集站健康检测的实测明细 */
export interface CollectionApiCheckDetail {
  latencyMs: number;
  apiType?: CollectionApiType;
  list: { ok: boolean; error?: string };
  search: { ok: boolean; error?: string };
}

/**
 * 采集站健康检测：并行实测 `ac=list` 列表与 `wd=` 关键字搜索两个请求维度。
 * 单个维度失败不影响另一个，请求错误信息原样保留供展示。
 */
export async function checkCollectionApi(api: string): Promise<CollectionApiCheckDetail> {
  const start = Date.now();
  const [listResult, searchResult] = await Promise.all([
    requestCollection(api, { ac: 'list' }, PROBE_TIMEOUT)
      .then(parsed => ({ ok: parsed.hasList || parsed.hasClass, apiType: parsed.apiType, error: undefined as string | undefined }))
      .catch((error: Error) => ({ ok: false, apiType: undefined as CollectionApiType | undefined, error: error.message })),
    requestCollection(api, { wd: PROBE_SEARCH_KEYWORD }, PROBE_TIMEOUT)
      .then(parsed => ({ ok: parsed.hasList, apiType: parsed.apiType, error: undefined as string | undefined }))
      .catch((error: Error) => ({ ok: false, apiType: undefined as CollectionApiType | undefined, error: error.message })),
  ]);
  return {
    latencyMs: Date.now() - start,
    apiType: listResult.apiType || searchResult.apiType,
    list: { ok: listResult.ok, error: listResult.error },
    search: { ok: searchResult.ok, error: searchResult.error },
  };
}

async function probeSearchSupport(api: string) {
  const variants: Record<string, string>[] = [
    normalizeProbeKeyword({ ac: 'videolist' }),
    normalizeProbeKeyword({}),
    normalizeProbeKeyword({ ac: 'detail' }),
  ];

  for (const params of variants) {
    try {
      const parsed = await requestCollection(api, params, PROBE_TIMEOUT);
      if (parsed.hasList) return { supportsSearch: true, apiType: parsed.apiType };
    } catch {
      // try next variant
    }
  }
  return { supportsSearch: false, apiType: undefined as CollectionApiType | undefined };
}

async function probeCollectionSupport(api: string) {
  try {
    const parsed = await requestCollection(api, { ac: 'list' }, PROBE_TIMEOUT);
    if (parsed.hasList || parsed.hasClass) return { supportsCollection: true, apiType: parsed.apiType };
  } catch {
    // not a collection-capable endpoint
  }
  return { supportsCollection: false, apiType: undefined as CollectionApiType | undefined };
}

function defaultSiteName(api: string) {
  try {
    return new URL(api).hostname.replace(/^www\./i, '');
  } catch {
    return api;
  }
}

/**
 * 自动探测采集站 API。
 *
 * 输入域名时并行尝试常见苹果 CMS 接口路径；输入完整地址时优先探测该地址。
 * 结果包含响应格式（JSON/XML）以及是否支持 `wd` 搜索与 `ac=list` 采集。
 */
export async function probeCollectionApi(input: string): Promise<CollectionApiProbeResult> {
  const candidates = buildProbeCandidates(input);

  const collectionResults = await Promise.all(
    candidates.map(async api => {
      const result = await probeCollectionSupport(api);
      return { api, ...result };
    })
  );
  const collectionCandidate = collectionResults.find(item => item.supportsCollection);
  if (collectionCandidate) {
    const searchResult = await probeSearchSupport(collectionCandidate.api);
    return {
      api: collectionCandidate.api,
      name: defaultSiteName(collectionCandidate.api),
      apiType: searchResult.apiType || collectionCandidate.apiType || 'json',
      supportsSearch: searchResult.supportsSearch,
      supportsCollection: true,
    };
  }

  const searchResults = await Promise.all(
    candidates.map(async api => {
      const result = await probeSearchSupport(api);
      return { api, ...result };
    })
  );
  const searchCandidate = searchResults.find(item => item.supportsSearch);
  if (searchCandidate) {
    return {
      api: searchCandidate.api,
      name: defaultSiteName(searchCandidate.api),
      apiType: searchCandidate.apiType || 'json',
      supportsSearch: true,
      supportsCollection: false,
    };
  }

  throw new Error(t('search.probeFailed', getLang(), { url: normalizeCollectionApiInput(input) }));
}

/**
 * 请求单源分页数据（搜索 `wd` 或列表浏览）。
 * 优先 `ac=videolist`（含封面/演员/年份/简介等全字段），失败或不支持时降级为简版列表。
 */
async function requestPageData(
  api: string,
  opts: CollectionFetchListOptions
): Promise<ParsedCollectionResponse & { categories: CollectionCategory[] }> {
  const pg = Math.max(1, Math.floor(Number(opts.page) || 1));
  const typeId = opts.typeId != null && String(opts.typeId).trim() !== '' ? String(opts.typeId).trim() : undefined;
  const keyword = opts.keyword?.trim();
  const baseParams: Record<string, string> = { pg: String(pg) };
  if (typeId) baseParams.t = typeId;
  if (keyword) baseParams.wd = keyword;

  // 优先富字段接口（按指定顺序降级）
  const richVariants: Record<string, string>[] = [{ ac: 'videolist', ...baseParams }, { ...baseParams }];
  if (!keyword && !typeId) richVariants.push({ ac: 'detail', pg: String(pg) });

  let lastError: unknown;
  for (const params of richVariants) {
    try {
      const parsed = await requestCollection(api, params, LIST_TIMEOUT);
      if (!parsed.hasList) {
        lastError = new Error(t('search.apiResponseInvalid', getLang()));
        continue;
      }
      // 分类列表接口 ac=videolist 通常不返回 class，单独并发补取分类
      const needClass = parsed.payload.class.length === 0;
      let categories = parsed.payload.class;
      if (needClass) {
        try {
          const classParsed = await requestCollection(api, { ac: 'list', pg: '1' }, PROBE_TIMEOUT);
          categories = classParsed.payload.class;
        } catch {
          // 分类获取失败不阻塞列表展示
        }
      }
      return { ...parsed, categories };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(t('search.apiResponseInvalid', getLang()));
}

/** 对外保留的旧接口：单源关键字搜索（返回条目列表） */
export async function searchCollection(api: string, keyword: string) {
  const query = keyword?.trim();
  if (!query) throw new Error(t('search.keywordRequired', getLang()));
  const url = normalizeCollectionApiInput(api);
  const parsed = await requestPageData(url, { keyword: query, page: 1 });
  return parsed.payload.list;
}

function parsePlayGroups(info: CollectionSearchItem): CollectionPlayGroup[] {
  const sources = String(info.vod_play_from || '')
    .split('$$$')
    .map(s => s.trim());
  const groups: CollectionPlayGroup[] = [];
  String(info.vod_play_url || '')
    .split('$$$')
    .forEach((group, groupIndex) => {
      const source = sources[groupIndex] || '';
      const label = source || t('search.playGroupFallback', getLang(), { index: groupIndex + 1 });
      const episodes = group
        .split('#')
        .map((entry, index) => {
          const separator = entry.lastIndexOf('$');
          const url = (separator >= 0 ? entry.slice(separator + 1) : entry).trim();
          const name =
            (separator >= 0 ? entry.slice(0, separator) : '').trim() || t('search.episodeNameFallback', getLang(), { index: index + 1 });
          return { name, url, source: label };
        })
        .filter(item => /^https?:\/\//i.test(item.url));
      if (episodes.length) groups.push({ source: label, episodes });
    });
  return groups;
}

export async function getCollectionDetail(api: string, id: string | number): Promise<CollectionDetail> {
  const url = normalizeCollectionApiInput(api);
  const idText = String(id ?? '').trim();
  if (!idText) throw new Error(t('search.idRequired', getLang()));

  const variants: Record<string, string>[] = [{ ac: 'videolist', ids: idText }, { ac: 'detail', ids: idText }, { ids: idText }];
  let lastError: unknown;

  for (const params of variants) {
    try {
      const parsed = await requestCollection(url, params, SEARCH_TIMEOUT);
      if (!parsed.hasList) {
        lastError = new Error(t('search.apiResponseInvalid', getLang()));
        continue;
      }
      const info = parsed.payload.list[0] as CollectionSearchItem;
      if (!info) throw new Error(t('search.detailNotFound', getLang()));
      const playGroups = parsePlayGroups(info);
      return {
        info: { ...info, api_url: info.api_url || url },
        episodes: playGroups.flatMap(group => group.episodes),
        playGroups,
      };
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError instanceof Error && lastError.message === t('search.detailNotFound', getLang())) throw lastError;
  throw lastError instanceof Error ? lastError : new Error(t('search.detailNotFound', getLang()));
}

/**
 * 单源分页列表采集（非搜索模式或单源搜索）。
 * 返回富字段条目、分页元数据与分类列表。
 */
export async function fetchCollectionList(
  site: CollectionSearchSiteTarget,
  opts: CollectionFetchListOptions = {}
): Promise<CollectionListResult> {
  const apiUrl = normalizeCollectionApiInput(site.api);
  const parsed = await requestPageData(apiUrl, opts);
  const { list, total, page, pagecount, pageSize } = parsed.payload;

  // 部分源没有返回 class：若条目带分类 id/名称则聚合出部分分类供筛选参考
  const categories = parsed.categories.length ? parsed.categories : dedupeCategoriesFromItems(list);

  return {
    items: list.map(item => ({
      ...item,
      api_id: site.id,
      api_name: site.name,
      api_url: apiUrl,
      api_type: site.apiType,
    })),
    total,
    page,
    pageCount: Math.max(1, pagecount || 1),
    pageSize: pageSize || list.length || 20,
    categories,
  };
}

function dedupeCategoriesFromItems(items: CollectionSearchItem[]): CollectionCategory[] {
  const map = new Map<string, CollectionCategory>();
  for (const item of items) {
    if (item.type_id == null || !item.type_name) continue;
    const key = String(item.type_id);
    if (!map.has(key)) map.set(key, { type_id: item.type_id, type_name: item.type_name, type_pid: 0 });
  }
  return [...map.values()];
}

/**
 * 多来源并发搜索并聚合结果（支持页码分页）。
 *
 * 单个来源失败不会影响其他来源，失败信息通过 `sources[].error` 返回；
 * 每条结果会附加来源信息（api_id/api_name/api_url/api_type）供详情与下载使用。
 */
export async function searchCollectionSites(
  sites: CollectionSearchSiteTarget[],
  keyword: string,
  options: CollectionSearchOptions = {}
): Promise<CollectionSearchResponse> {
  const query = keyword?.trim();
  if (!query) throw new Error(t('search.keywordRequired', getLang()));
  if (!sites.length) throw new Error(t('search.noSites', getLang()));

  const results = await Promise.all(
    sites.map(async site => {
      try {
        const apiUrl = normalizeCollectionApiInput(site.api);
        const parsed = await requestPageData(apiUrl, {
          keyword: query,
          page: options.page,
          typeId: options.typeId,
        });
        const items = parsed.payload.list.map(item => ({
          ...item,
          api_id: site.id,
          api_name: site.name,
          api_url: apiUrl,
          api_type: site.apiType || parsed.apiType,
        }));
        return {
          source: {
            apiId: site.id,
            apiName: site.name,
            api: apiUrl,
            success: true,
            count: items.length,
            total: parsed.payload.total,
            page: parsed.payload.page || 1,
            pageCount: Math.max(1, parsed.payload.pagecount || 1),
          },
          items,
        };
      } catch (error) {
        return {
          source: {
            apiId: site.id,
            apiName: site.name,
            api: site.api,
            success: false,
            count: 0,
            page: options.page || 1,
            pageCount: 0,
            error: (error as Error)?.message || String(error),
          },
          items: [] as CollectionSearchItem[],
        };
      }
    })
  );

  return {
    items: results.flatMap(result => result.items),
    sources: results.map(result => result.source),
  };
}
