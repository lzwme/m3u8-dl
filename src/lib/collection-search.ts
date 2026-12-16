import type {
  CollectionApiProbeResult,
  CollectionApiType,
  CollectionDetail,
  CollectionEpisode,
  CollectionSearchItem,
  CollectionSearchResponse,
} from '../types/contract.js';
import { getLang, t } from './i18n.js';
import { request } from './utils.js';

const PROBE_TIMEOUT = 8000;
const SEARCH_TIMEOUT = 15000;
const PROBE_SEARCH_KEYWORD = 'test';

/** 常见苹果 CMS 采集接口路径，用于仅输入域名时的自动探测 */
const COMMON_API_PATHS = [
  '/api.php/provide/vod/',
  '/provide/vod/',
  '/api.php/provide/vod/at/json/',
  '/inc/api.php',
  '/api.php/provide/vod/at/xml/',
];

interface RawCollectionPayload {
  total: number;
  page?: number;
  pagecount?: number;
  list: CollectionSearchItem[];
  class?: unknown[];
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function decodeXml(raw: string) {
  const trimmed = raw.trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(trimmed);
  if (cdata) return cdata[1];
  return trimmed.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (match, entity: string) => {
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
    const id = xmlTag(block, 'id');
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

    list.push({
      vod_id: /^\d+$/.test(id) ? Number(id) : id,
      vod_name: name,
      type_name: xmlTag(block, 'type') || undefined,
      vod_remarks: xmlTag(block, 'note') || undefined,
      vod_time: xmlTag(block, 'time') || xmlTag(block, 'last') || undefined,
      vod_pic: xmlTag(block, 'pic') || undefined,
      vod_content: xmlTag(block, 'des') || xmlTag(block, 'content') || undefined,
      vod_play_from: vodPlayFrom || undefined,
      vod_play_url: vodPlayUrl || undefined,
    });
  }

  const hasList = /<list\b/i.test(xml);
  return {
    apiType: 'xml',
    hasList,
    hasClass: false,
    payload: {
      total: Number(xmlAttr(attrs, 'recordcount')) || list.length,
      page: Number(xmlAttr(attrs, 'page')) || undefined,
      pagecount: Number(xmlAttr(attrs, 'pagecount')) || undefined,
      list,
    },
  };
}

function parseJsonPayload(value: Record<string, unknown>): ParsedCollectionResponse {
  const hasList = Array.isArray(value.list);
  const hasClass = Array.isArray(value.class);
  const rawList = hasList ? (value.list as unknown[]) : [];
  const list = rawList.filter(isRecord);
  return {
    apiType: 'json',
    hasList,
    hasClass,
    payload: {
      total: Number(value.total) || list.length,
      page: Number(value.page) || undefined,
      pagecount: Number(value.pagecount) || undefined,
      list: list as unknown as CollectionSearchItem[],
      class: hasClass ? (value.class as unknown[]) : undefined,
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
 * （ac/wd/ids/pg），避免从复制来的带参数地址重复拼接。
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
  for (const key of ['ac', 'wd', 'ids', 'pg']) url.searchParams.delete(key);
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

async function requestSearch(api: string, keyword: string) {
  const variants: Record<string, string>[] = [{ wd: keyword }, { ac: 'videolist', wd: keyword }];
  let lastError: unknown;

  for (const params of variants) {
    try {
      const parsed = await requestCollection(api, params, SEARCH_TIMEOUT);
      if (parsed.hasList) return parsed.payload.list;
      lastError = new Error(t('search.apiResponseInvalid', getLang()));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(t('search.apiResponseInvalid', getLang()));
}

export async function searchCollection(api: string, keyword: string) {
  const query = keyword?.trim();
  if (!query) throw new Error(t('search.keywordRequired', getLang()));
  const url = normalizeCollectionApiInput(api);
  return requestSearch(url, query);
}

export async function getCollectionDetail(api: string, id: string | number): Promise<CollectionDetail> {
  const url = normalizeCollectionApiInput(api);
  const idText = String(id ?? '').trim();
  if (!idText) throw new Error(t('search.idRequired', getLang()));

  const variants: Record<string, string>[] = [
    { ac: 'videolist', ids: idText },
    { ac: 'detail', ids: idText },
    { ids: idText },
  ];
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
      return { info, episodes: parseEpisodes(info) };
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError instanceof Error && lastError.message === t('search.detailNotFound', getLang())) throw lastError;
  throw lastError instanceof Error ? lastError : new Error(t('search.detailNotFound', getLang()));
}

/**
 * 多来源并发搜索并聚合结果。
 *
 * 单个来源失败不会影响其他来源，失败信息通过 `sources[].error` 返回；
 * 每条结果会附加来源信息（api_id/api_name/api_url/api_type）供详情与下载使用。
 */
export async function searchCollectionSites(sites: CollectionSearchSiteTarget[], keyword: string): Promise<CollectionSearchResponse> {
  const query = keyword?.trim();
  if (!query) throw new Error(t('search.keywordRequired', getLang()));
  if (!sites.length) throw new Error(t('search.noSites', getLang()));

  const results = await Promise.all(
    sites.map(async site => {
      try {
        const apiUrl = normalizeCollectionApiInput(site.api);
        const list = await requestSearch(apiUrl, query);
        const items = list.map(item => ({
          ...item,
          api_id: site.id,
          api_name: site.name,
          api_url: apiUrl,
          api_type: site.apiType,
        }));
        return {
          source: { apiId: site.id, apiName: site.name, api: apiUrl, success: true, count: items.length },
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

function parseEpisodes(info: CollectionSearchItem): CollectionEpisode[] {
  const sources = String(info.vod_play_from || '').split('$$$');
  return String(info.vod_play_url || '')
    .split('$$$')
    .flatMap((group, groupIndex) => {
      const source = sources[groupIndex] || '';
      return group
        .split('#')
        .map((entry, index) => {
          const separator = entry.lastIndexOf('$');
          const url = (separator >= 0 ? entry.slice(separator + 1) : entry).trim();
          const name =
            (separator >= 0 ? entry.slice(0, separator) : '').trim() || t('search.episodeNameFallback', getLang(), { index: index + 1 });
          return { name, url, source };
        })
        .filter(item => /^https?:\/\//i.test(item.url));
    });
}
