import { URL } from 'node:url';
import { VIDEO_EXT_RE } from '../lib/container.js';
import { dashDownload } from '../lib/dash-download';
import { fileDownload } from '../lib/file-download';
import { getLang, t } from '../lib/i18n.js';
import { formatHeaders, isExpiredUrlStatus, logger } from '../lib/utils';
import type { ApiResponse, M3u8DLOptions, M3u8DLResult, VideoInfo } from '../types';
import { BaseParser } from './parsers/base-parser';
import { BilibiliParser } from './parsers/bilibili-parser';
import { DouyinParser } from './parsers/douyin-parser';
import { PipixiaParser } from './parsers/pipixia-parser';
import { WeiboParser } from './parsers/weibo-parser';
import { YtDlpParser } from './parsers/ytdlp-parser.js';

type Platforms = {
  [key: string]: {
    class: typeof BaseParser;
    domains: string[];
  };
};

export class VideoParser {
  private static readonly platforms: Platforms = {
    pipixia: {
      class: PipixiaParser,
      domains: ['pipix.com'],
    },
    douyin: {
      class: DouyinParser,
      domains: ['douyin.com'],
    },
    weibo: {
      class: WeiboParser,
      domains: ['weibo.com'],
    },
    bilibili: {
      class: BilibiliParser,
      domains: ['bilibili.com', 'b23.tv'],
    },
    unknown: {
      class: BaseParser,
      domains: ['**'],
    },
  };
  /**
   * 解析视频 URL
   */
  public static async parse(
    url: string,
    headers: Record<string, string> = {},
    options: Pick<M3u8DLOptions, 'ytDlpPath'> = {}
  ): Promise<ApiResponse<VideoInfo>> {
    const info = VideoParser.getPlatform(url);
    if (info.errmsg) return { code: 400, message: info.errmsg || '不支持的视频平台' };
    if (info.platform === 'unknown') return YtDlpParser.parse(info.url, headers, options.ytDlpPath);

    const parserClass = VideoParser.platforms[info.platform].class;
    const result = await parserClass.parse(info.url, headers);
    if (!result.code) return result;

    const fallback = await YtDlpParser.parse(info.url, headers, options.ytDlpPath);
    if (!fallback.code) return fallback;
    return { ...result, message: `${result.message}; ${fallback.message}` };
  }

  public static async download(url: string, options: M3u8DLOptions): Promise<M3u8DLResult> {
    // 始终使用原始请求头回源，避免上一次解析生成的 Referer 覆盖新直链的 Referer
    const requestHeaders = formatHeaders(options.headers);
    let hasRefreshed = false;

    while (true) {
      // 透传请求头：部分平台（如 B 站、微博）需要 cookie 才能取到可用地址
      const info = await VideoParser.parse(url, requestHeaders, options);
      logger.debug('解析视频信息', info);

      if (info.code || !info.data?.url) return { errmsg: info.message || '解析视频信息失败', options };

      if (!options.filename && info.data.title) {
        options.filename = info.data.title.replaceAll(/[\s\\/:*?"<>|]/g, '_');
      }

      if (!options.type) options.type = 'parser';

      // 解析结果可能没有标题，此时 filename 为空，等 fileDownload/formatOptions 兜底生成，
      // 不能直接对 undefined 调 extname（会抛 TypeError）。
      // 用视频扩展名白名单判断：标题里的 `.导学课` 这类点号后缀不是扩展名，需补 `.mp4`
      if (options.filename && !VIDEO_EXT_RE.test(options.filename)) {
        const ext = info.data.ext && /^\w+$/.test(info.data.ext) ? info.data.ext : 'mp4';
        options.filename += `.${ext}`;
      }

      if (options.library) {
        options.library = {
          ...options.library,
          author: options.library.author || info.data.author,
          cover: options.library.cover || info.data.cover,
        };
      }

      const downloadOptions: M3u8DLOptions = {
        ...options,
        headers: {
          referer: info.data.referer || info.data.url,
          ...requestHeaders,
        },
      };
      let result: M3u8DLResult;

      // yt-dlp 可能返回 HLS 地址，必须交回分片下载器，而不是按普通文件保存播放列表文本
      if (/\.m3u8(?:$|\?)/i.test(info.data.url)) {
        const { m3u8Download } = await import('../lib/m3u8-download.js');
        result = await m3u8Download(info.data.url, { ...downloadOptions, type: 'm3u8' });
      } else if (info.data.audioUrl) {
        // 音视频分离的平台（如 B 站 DASH）返回两条流，需要下载后合并
        result = await dashDownload(info.data, downloadOptions);
      } else {
        result = await fileDownload(info.data.url, downloadOptions);
      }

      if (hasRefreshed || !result.errmsg || !isExpiredUrlStatus(result)) return result;
      hasRefreshed = true;
      logger.warn(t('download.status.refreshingUrl', getLang(options.lang), { status: result.statusCode }));
    }
  }
  /**
   * 根据 URL 获取平台标识
   */
  public static getPlatform(url: string) {
    try {
      url = /https?:\/\/[^ ]+/.exec(url)?.[0];

      const parsedUrl = new URL(url);
      const host = parsedUrl.hostname.replace(/^www\./, '');

      for (const [platform, config] of Object.entries(VideoParser.platforms)) {
        if (config.domains.some(domain => host.includes(domain))) {
          return { url, platform };
        }
      }

      return { url, platform: 'unknown' };
    } catch (error) {
      // console.error('[parser]解析 URL 失败', url, (error as Error).message);
      return { url, platform: 'unknown', errmsg: (error as Error).message };
    }
  }
  /**
   * 获取所有支持的平台列表
   */
  public static getSupportedPlatforms(): string[] {
    return Object.keys(VideoParser.platforms);
  }
}
