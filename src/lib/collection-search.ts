import type { CollectionDetail, CollectionEpisode, CollectionSearchItem } from '../types/contract.js';
import { getLang, t } from './i18n.js';
import { CommSearchApi } from './search-api/CommSearchApi.js';

function validateApi(api: string) {
  const value = api?.trim();
  if (!/^https?:\/\//i.test(value || '')) throw new Error(t('search.apiUrlInvalid', getLang()));
  return value;
}

export async function searchCollection(api: string, keyword: string) {
  const query = keyword?.trim();
  if (!query) throw new Error(t('search.keywordRequired', getLang()));
  const client = new CommSearchApi({ api: validateApi(api) });
  const result = await client.search(query);
  return (result.list || []) as CollectionSearchItem[];
}

export async function getCollectionDetail(api: string, id: string | number): Promise<CollectionDetail> {
  const client = new CommSearchApi({ api: validateApi(api) });
  const result = await client.detail(id);
  const info = result.list?.[0] as CollectionSearchItem;
  if (!info) throw new Error(t('search.detailNotFound', getLang()));
  return { info, episodes: parseEpisodes(info) };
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
