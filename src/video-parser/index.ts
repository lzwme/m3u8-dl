import { createRequire } from 'node:module';
import { isAbsolute, resolve } from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { md5 } from '@lzwme/fe-utils';
import { VIDEO_EXT_RE } from '../lib/container.js';
import { dashDownload } from '../lib/dash-download';
import { fileDownload } from '../lib/file-download';
import { getLang, t } from '../lib/i18n.js';
import { formatHeaders, isExpiredUrlStatus, logger } from '../lib/utils';
import type {
  ApiResponse,
  M3u8DLOptions,
  M3u8DLResult,
  VideoInfo,
  VideoParserPlugin,
  VideoParserPluginLoadResult,
  VideoSource,
} from '../types';
import { BaseParser } from './parsers/base-parser';
import { BilibiliParser } from './parsers/bilibili-parser';
import { DouyinParser } from './parsers/douyin-parser';
import { PipixiaParser } from './parsers/pipixia-parser';
import { WeiboParser } from './parsers/weibo-parser';
import { YtDlpParser } from './parsers/ytdlp-parser.js';

export type { VideoParserPlugin, VideoParserPluginLoadResult } from '../types/video-parser.js';
export { BaseParser };

type Platforms = {
  [key: string]: {
    class: Pick<VideoParserPlugin, 'parse'>;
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
  /** 注册外部解析器。同名平台会被覆盖，unknown 为内置兜底平台，不可覆盖 */
  public static registerPlugin(plugin: VideoParserPlugin): void {
    if (!plugin || typeof plugin !== 'object') throw new TypeError('Parser plugin must be an object');

    const name = typeof plugin.name === 'string' ? plugin.name.trim().toLowerCase() : '';
    if (!name) throw new TypeError('Parser plugin name is required');
    if (name === 'unknown') throw new TypeError('Parser plugin name "unknown" is reserved');
    if (typeof plugin.parse !== 'function') throw new TypeError(`Parser plugin "${name}" must provide a parse function`);
    if (
      !Array.isArray(plugin.domains) ||
      plugin.domains.length === 0 ||
      plugin.domains.some(domain => typeof domain !== 'string' || !domain.trim())
    ) {
      throw new TypeError(`Parser plugin "${name}" must provide at least one valid domain`);
    }

    const domains = plugin.domains.map(domain => domain.trim().toLowerCase());
    if (domains.includes('**')) throw new TypeError('The wildcard domain is reserved for the built-in fallback parser');

    VideoParser.platforms[name] = {
      class: { parse: plugin.parse.bind(plugin) },
      domains,
    };
  }

  /**
   * 从本地路径或 npm 包加载解析器插件。模块可导出单个插件或插件数组。
   * 环境变量 M3U8DL_PARSER_PLUGINS 可配置逗号分隔的模块列表。
   */
  public static async loadPlugins(specifiers: string | string[] = []): Promise<VideoParserPluginLoadResult[]> {
    const input = Array.isArray(specifiers) ? specifiers : [specifiers];
    const envPlugins = (process.env.M3U8DL_PARSER_PLUGINS || '').split(',');
    const modules = [...new Set([...input, ...envPlugins].map(item => item.trim()).filter(Boolean))];
    const results: VideoParserPluginLoadResult[] = [];
    const requireFromCwd = createRequire(resolve(process.cwd(), 'noop.js'));

    for (const specifier of modules) {
      try {
        const request = isAbsolute(specifier) || specifier.startsWith('.') ? resolve(specifier) : specifier;
        const filename = requireFromCwd.resolve(request);
        const imported = (await import(pathToFileURL(filename).href)) as { default?: unknown; plugin?: unknown };
        const exported = imported.plugin ?? imported.default ?? imported;
        const plugins = (Array.isArray(exported) ? exported : [exported]) as VideoParserPlugin[];
        if (plugins.length === 0) throw new TypeError('Parser plugin module does not export any plugins');

        for (const plugin of plugins) {
          try {
            VideoParser.registerPlugin(plugin);
            results.push({ specifier, name: plugin.name.trim().toLowerCase(), loaded: true });
          } catch (error) {
            results.push({
              specifier,
              name: typeof plugin?.name === 'string' ? plugin.name : undefined,
              loaded: false,
              error: (error as Error)?.message || String(error),
            });
          }
        }
      } catch (error) {
        results.push({ specifier, loaded: false, error: (error as Error)?.message || String(error) });
      }
    }

    return results;
  }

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
    let result: ApiResponse<VideoInfo>;
    try {
      result = await parserClass.parse(info.url, headers);
      if (!result || typeof result !== 'object' || typeof result.code !== 'number') {
        throw new TypeError('Parser returned an invalid response');
      }
    } catch (error) {
      result = { code: 500, message: `${info.platform}: ${(error as Error)?.message || String(error)}` };
    }
    if (!result.code) return result;

    const fallback = await YtDlpParser.parse(info.url, headers, options.ytDlpPath);
    if (!fallback.code) return fallback;
    return { ...result, message: `${result.message}; ${fallback.message}` };
  }

  /** 展开支持的视频列表与多分 P 地址；其他平台保持单任务 */
  public static async expand(url: string, headers: M3u8DLOptions['headers'] = {}, bilibiliPages?: string): Promise<VideoSource[]> {
    const info = VideoParser.getPlatform(url);
    if (info.platform === 'bilibili') return BilibiliParser.expand(info.url, formatHeaders(headers), bilibiliPages);
    return [{ url }];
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
        // DASH 中间文件按原始任务地址隔离，便于暂停保护与过期缓存清理
        result = await dashDownload(
          info.data,
          {
            ...downloadOptions,
            cacheDir: resolve(downloadOptions.cacheDir || 'cache', md5(url, false)),
          },
          downloadOptions.cacheDir || 'cache'
        );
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
        if (platform === 'unknown') continue;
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
