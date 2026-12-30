import type { CollectionSearchItem } from '@lzwme/m3u8-dl/contract';

export type CollectionFieldKey =
  'year' | 'type' | 'remarks' | 'time' | 'area' | 'lang' | 'actor' | 'director' | 'tags' | 'score' | 'playFrom' | 'source' | 'content';

export interface CollectionFieldDef {
  key: CollectionFieldKey;
  labelKey: string;
  /** 默认是否在列表卡片中显示 */
  defaultVisible: boolean;
  getValue: (item: CollectionSearchItem) => string;
}

export const COLLECTION_FIELDS: CollectionFieldDef[] = [
  {
    key: 'year',
    labelKey: 'search.fields.year',
    defaultVisible: true,
    getValue: item => item.vod_year || '',
  },
  {
    key: 'type',
    labelKey: 'search.fields.type',
    defaultVisible: true,
    getValue: item => item.type_name || '',
  },
  {
    key: 'remarks',
    labelKey: 'search.fields.remarks',
    defaultVisible: true,
    getValue: item => item.vod_remarks || '',
  },
  {
    key: 'time',
    labelKey: 'search.fields.time',
    defaultVisible: true,
    getValue: item => item.vod_time || '',
  },
  {
    key: 'area',
    labelKey: 'search.fields.area',
    defaultVisible: false,
    getValue: item => item.vod_area || '',
  },
  {
    key: 'lang',
    labelKey: 'search.fields.lang',
    defaultVisible: false,
    getValue: item => item.vod_lang || '',
  },
  {
    key: 'actor',
    labelKey: 'search.fields.actor',
    defaultVisible: true,
    getValue: item => item.vod_actor || '',
  },
  {
    key: 'director',
    labelKey: 'search.fields.director',
    defaultVisible: false,
    getValue: item => item.vod_director || '',
  },
  {
    key: 'tags',
    labelKey: 'search.fields.tags',
    defaultVisible: false,
    getValue: item => [item.vod_class, item.vod_tag].filter(Boolean).join(' / '),
  },
  {
    key: 'score',
    labelKey: 'search.fields.score',
    defaultVisible: true,
    getValue: item => {
      const v = item.vod_douban_score ?? item.vod_score;
      return v != null && String(v).trim() ? String(v) : '';
    },
  },
  {
    key: 'playFrom',
    labelKey: 'search.fields.playFrom',
    defaultVisible: false,
    getValue: item =>
      String(item.vod_play_from || '')
        .split('$$$')
        .map(s => s.trim())
        .filter(Boolean)
        .join(' / '),
  },
  {
    key: 'source',
    labelKey: 'search.fields.source',
    defaultVisible: true,
    getValue: item => item.api_name || '',
  },
  {
    key: 'content',
    labelKey: 'search.fields.content',
    defaultVisible: true,
    getValue: item => item.vod_blurb || item.vod_content || '',
  },
];

export const DEFAULT_VISIBLE_FIELDS: CollectionFieldKey[] = COLLECTION_FIELDS.filter(f => f.defaultVisible).map(f => f.key);

export function loadVisibleFields(storageKey: string): CollectionFieldKey[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!Array.isArray(raw)) return [...DEFAULT_VISIBLE_FIELDS];
    const valid = new Set(COLLECTION_FIELDS.map(f => f.key));
    return raw.filter((k): k is CollectionFieldKey => typeof k === 'string' && valid.has(k as CollectionFieldKey));
  } catch {
    return [...DEFAULT_VISIBLE_FIELDS];
  }
}

/** 获取封面 URL（仅允许 http/https，避免 javascript: 等危险协议） */
export function safeImageUrl(url?: string): string {
  const value = (url || '').trim();
  if (/^https?:\/\//i.test(value)) return value;
  return '';
}

export interface HighlightPart {
  text: string;
  matched: boolean;
}

/** 将文本切分为「命中关键词/未命中」片段，前端用 {{ part.text }} 安全渲染 */
export function splitHighlight(text: string, keyword: string): HighlightPart[] {
  const source = text || '';
  const kw = keyword.trim();
  if (!source || !kw) return [{ text: source, matched: false }];

  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let re: RegExp;
  try {
    re = new RegExp(`(${escaped})`, 'gi');
  } catch {
    return [{ text: source, matched: false }];
  }

  return source
    .split(re)
    .filter(Boolean)
    .map(part => ({ text: part, matched: part.toLowerCase() === kw.toLowerCase() }));
}
