import { getLang, t } from '../../lib/i18n.js';
import { formatHeaders, getLocation, logger } from '../../lib/utils.js';
import type { ApiResponse, VideoInfo, VideoSource } from '../../types';
import { BaseParser } from './base-parser';
import type { BiliListVideo, BiliPage, BiliVideoInfo } from './bilibili/api.js';
import {
  BILI_REFERER,
  BILI_UA,
  getDashStreams,
  getDefaultFavoriteId,
  getDurlStream,
  getFavoriteVideos,
  getSpaceVideos,
  getVideoInfo,
  getWatchLaterVideos,
} from './bilibili/api.js';

/**
 * B 站视频解析器
 *
 * 取流分三级降级：
 * 1. 已登录（提供 cookie）→ WBI 签名接口的 DASH 流，画质最高（受账号权限限制）
 * 2. 未登录 → 旧接口 + `try_look=1` 的 DASH 流，实测可拿到 1080P
 * 3. DASH 不可用 → MP4(durl) 单文件流，音视频已合并，无需二次合并
 *
 * DASH 流的视频与音频分离，需要下载后用 ffmpeg 合并。
 */
export class BilibiliParser extends BaseParser {
  /** 解析请求头，补齐 B 站必需的 UA 与 Referer */
  private static getHeaders(headers: Record<string, string> = {}) {
    return {
      'user-agent': BILI_UA,
      referer: BILI_REFERER,
      ...formatHeaders(headers),
    };
  }

  /** 是否携带了登录 cookie */
  private static hasCookie(headers: Record<string, string>) {
    return /sessdata|bili_jct|buvid3/i.test(headers.cookie || '');
  }

  /** 识别收藏夹、稍后再看与空间投稿列表地址 */
  private static resolveListTarget(target: string) {
    if (/\/watchlater(?:\/|$)/i.test(target)) return { type: 'watchlater' as const };

    const mediaId = /[?&]fid=(\d+)/.exec(target)?.[1] || /\/(?:list|medialist\/detail)\/ml(\d+)/i.exec(target)?.[1];
    if (mediaId) return { type: 'favorite' as const, mediaId };

    // 空间投稿列表：space.bilibili.com/<mid>/video。收藏夹首页为 /favlist，两者必须区分
    const spaceMid = /space\.bilibili\.com\/(\d+)\/(?:upload\/)?video(?:[/?#]|$)/i.exec(target)?.[1];
    if (spaceMid) return { type: 'space' as const, mid: spaceMid };

    const mid = /space\.bilibili\.com\/(\d+)\/favlist(?:[/?#]|$)/i.exec(target)?.[1];
    return mid ? { type: 'favoriteHome' as const, mid } : null;
  }

  /** 将 all 或 1,3-5 形式的选择器转换为实际分 P */
  private static selectPages(pages: BiliPage[], selector: string) {
    const value = selector.trim().toLowerCase();
    if (value === 'all' || value === '*') return pages;

    const wanted = new Set<number>();
    for (const part of value.split(',')) {
      const match = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
      if (!match) throw new Error(t('bilibili.invalidPageRange', getLang(), { selector }));
      const start = Number(match[1]);
      const end = Number(match[2] || match[1]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) {
        throw new Error(t('bilibili.invalidPageRange', getLang(), { selector }));
      }
      const lastPage = Math.min(end, pages.at(-1)?.page || end);
      for (let page = start; page <= lastPage; page++) wanted.add(page);
    }

    const selected = pages.filter(page => wanted.has(page.page));
    if (!selected.length) throw new Error(t('bilibili.pageNotFound', getLang(), { selector }));
    return selected;
  }

  private static expandVideoPages(info: BiliVideoInfo, selector: string): VideoSource[] {
    if (!info.pages.length) throw new Error(t('bilibili.noPages', getLang(), { bvid: info.bvid }));
    return BilibiliParser.selectPages(info.pages, selector).map(page => ({
      url: `https://www.bilibili.com/video/${info.bvid}?p=${page.page}`,
      title: info.pages.length > 1 && page.part ? `${info.title} - ${page.part}` : info.title,
    }));
  }

  /**
   * 展开多分 P、收藏夹与稍后再看地址。
   * 普通单 P 地址原样返回，避免增加额外接口请求。
   */
  public static async expand(url: string, headers: Record<string, string> = {}, bilibiliPages?: string): Promise<VideoSource[]> {
    const reqHeaders = BilibiliParser.getHeaders(headers);
    const { target, bvid, pageParam } = await BilibiliParser.resolveTarget(url);
    const listTarget = BilibiliParser.resolveListTarget(target);
    const optionSelector = bilibiliPages?.trim() || '';
    const urlSelector = pageParam && !/^\d+$/.test(pageParam) ? decodeURIComponent(pageParam) : '';
    const selector = optionSelector || urlSelector;

    if (!listTarget && (!bvid || !selector)) return [{ url }];

    let sources: VideoSource[] = [];
    if (listTarget) {
      let videos: BiliListVideo[];
      if (listTarget.type === 'watchlater') {
        videos = await getWatchLaterVideos(reqHeaders);
      } else if (listTarget.type === 'space') {
        videos = await getSpaceVideos(listTarget.mid, reqHeaders);
      } else {
        const mediaId = listTarget.type === 'favoriteHome' ? await getDefaultFavoriteId(listTarget.mid, reqHeaders) : listTarget.mediaId;
        videos = await getFavoriteVideos(mediaId, reqHeaders);
      }
      if (!videos.length) throw new Error(t('bilibili.listEmpty', getLang()));

      if (!selector) {
        sources = videos.map(video => ({ url: `https://www.bilibili.com/video/${video.bvid}`, title: video.title }));
      } else {
        let firstError: Error | null = null;
        for (const video of videos) {
          try {
            const info = await getVideoInfo(video.bvid, reqHeaders);
            sources.push(...BilibiliParser.expandVideoPages(info, selector));
          } catch (error) {
            firstError ||= error as Error;
            logger.warn('[bilibili]跳过列表视频:', video.bvid, (error as Error)?.message || error);
          }
        }
        if (!sources.length && firstError) throw firstError;
      }
    } else {
      if (!bvid) throw new Error(t('bilibili.unrecognizedUrl', getLang()));
      const info = await getVideoInfo(bvid, reqHeaders);
      sources = BilibiliParser.expandVideoPages(info, selector);
    }

    return [...new Map(sources.map(source => [source.url, source])).values()];
  }

  /**
   * 从输入中提取 BV 号与分P序号。
   * `b23.tv` 短链需先展开为真实地址。
   */
  private static async resolveTarget(url: string) {
    let target = /https?:\/\/[^\s|$]+/.exec(url)?.[0] || url;

    if (/b23\.tv/i.test(target)) {
      try {
        target = await getLocation(target, 'GET');
      } catch (e) {
        logger.warn('[bilibili]短链展开失败:', (e as Error).message);
      }
    }

    const bvid = /\/video\/(BV[0-9A-Za-z]{10})/.exec(target)?.[1] || /BV[0-9A-Za-z]{10}/.exec(target)?.[0] || '';
    const pageParam = /[?&]p=([^&#]+)/.exec(target)?.[1] || '';
    const parsedPage = Number(pageParam);
    const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

    return { target, bvid, page, pageParam };
  }

  public static override async parse(url: string, headers: Record<string, string> = {}): Promise<ApiResponse<VideoInfo>> {
    try {
      const reqHeaders = BilibiliParser.getHeaders(headers);
      const { target, bvid, page } = await BilibiliParser.resolveTarget(url);

      if (!bvid) return BilibiliParser.error(400, t('bilibili.unparsableUrl', getLang()));

      const info = await getVideoInfo(bvid, reqHeaders);
      if (!info.cid) return BilibiliParser.error(201, t('bilibili.videoInfoNotFound', getLang(), { bvid }));

      // 分P：优先取 url 中指定的分P，未指定则取第一P
      const currentPage = info.pages.find(p => p.page === page) || info.pages[0];
      const cid = currentPage?.cid || info.cid;

      // 取流：DASH 优先，失败降级为单文件
      let streams = null;
      const useWbi = BilibiliParser.hasCookie(reqHeaders);

      if (useWbi) {
        try {
          streams = await getDashStreams(bvid, cid, reqHeaders, true);
        } catch (e) {
          logger.warn('[bilibili]WBI 接口取流失败，尝试降级:', (e as Error).message);
        }
      }

      if (!streams) {
        try {
          streams = await getDashStreams(bvid, cid, reqHeaders, false);
        } catch (e) {
          logger.warn('[bilibili]DASH 取流失败，尝试降级为单文件:', (e as Error).message);
        }
      }

      if (!streams) {
        streams = await getDurlStream(bvid, cid, reqHeaders);
      }

      if (!streams?.videoUrl) return BilibiliParser.error(201, t('bilibili.streamNotFound', getLang(), { bvid }));

      const title = info.pages.length > 1 && currentPage?.part ? `${info.title} - ${currentPage.part}` : info.title;

      // 画质降级必须显式告知用户：未登录、账号权限不足都会让可下载画质低于接口声明的上限
      const warnings: string[] = [];
      if (!useWbi) warnings.push(t('bilibili.notLoggedIn', getLang()));
      if (streams.missingQualities.length) {
        warnings.push(
          t('bilibili.qualityLimited', getLang(), { missing: streams.missingQualities.join(t('common.listSeparator', getLang())) })
        );
      }

      logger.debug('[bilibili]解析结果', {
        bvid,
        cid,
        page,
        quality: streams.quality,
        dash: !!streams.audioUrl,
        title,
      });

      return BilibiliParser.success<VideoInfo>({
        url: streams.videoUrl,
        audioUrl: streams.audioUrl,
        backupUrls: streams.backupUrls,
        audioBackupUrls: streams.audioBackupUrls,
        title,
        author: info.owner,
        uid: String(info.mid || ''),
        cover: info.cover,
        like: info.like,
        time: info.pubdate,
        referer: target,
        warnings,
      });
    } catch (error) {
      return BilibiliParser.error(
        500,
        t('bilibili.parseFailed', getLang(), { message: error instanceof Error ? error.message : String(error) })
      );
    }
  }
}
