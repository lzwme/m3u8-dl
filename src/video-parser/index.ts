import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { isAbsolute, resolve } from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { md5 } from '@lzwme/fe-utils';
import { VIDEO_EXT_RE } from '../lib/container.js';
import { resolveRequestHeaders } from '../lib/credentials.js';
import { dashDownload } from '../lib/dash-download';
import { fileDownload } from '../lib/file-download';
import { getLang, t } from '../lib/i18n.js';
import { formatHeaders, isExpiredUrlStatus, logger } from '../lib/utils';
import type {
  ApiResponse,
  M3u8DLOptions,
  M3u8DLResult,
  VideoInfo,
  VideoParserFallback,
  VideoParserParseOptions,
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

export type {
  VideoParserFallback,
  VideoParserParseOptions,
  VideoParserPlugin,
  VideoParserPluginLoadResult,
} from '../types/video-parser.js';
export { BaseParser };

const PREFETCH_TTL = 30_000;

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
  /** 兜底解析器链：未知平台或内置解析失败时按注册顺序依次尝试 */
  private static readonly fallbacks: VideoParserFallback[] = [
    {
      name: 'yt-dlp',
      isAvailable: options => YtDlpParser.isAvailable(options),
      parse: (url, headers, options) => YtDlpParser.parse(url, headers, options),
    },
  ];
  /** formatOptions 判定为 parser 后预取的结果，供紧随其后的 download 复用，避免重复解析 */
  private static readonly prefetchedResults = new Map<string, { result: ApiResponse<VideoInfo>; expiresAt: number }>();

  /** 注册兜底解析器。同名覆盖已注册项 */
  public static registerFallbackParser(fallback: VideoParserFallback): void {
    if (!fallback || typeof fallback !== 'object') throw new TypeError('Fallback parser must be an object');

    const name = typeof fallback.name === 'string' ? fallback.name.trim() : '';
    if (!name) throw new TypeError('Fallback parser name is required');
    if (typeof fallback.parse !== 'function') throw new TypeError(`Fallback parser "${name}" must provide a parse function`);

    const entry = { ...fallback, name };
    const index = VideoParser.fallbacks.findIndex(item => item.name.toLowerCase() === name.toLowerCase());
    if (index >= 0) VideoParser.fallbacks[index] = entry;
    else VideoParser.fallbacks.push(entry);
  }

  /** 是否存在当前环境可用的兜底解析器 */
  public static async hasAvailableFallback(options: VideoParserParseOptions = {}): Promise<boolean> {
    for (const fallback of VideoParser.fallbacks) {
      if (!fallback.isAvailable) return true;
      try {
        if (await fallback.isAvailable(options)) return true;
      } catch {
        // 单个兜底解析器探测失败不影响后续候选
      }
    }
    return false;
  }

  private static parseCacheKey(url: string, headers: Record<string, string> = {}, options: VideoParserParseOptions = {}) {
    const headerKey = Object.keys(headers)
      .sort()
      .map(key => [key, headers[key]]);
    const optionKey = [
      options.ytDlpPath?.trim() || '',
      options.quality ?? '',
      options.proxyMode || '',
      options.proxyUrl?.trim() || '',
      options.ffmpegPath?.trim() || '',
    ].join('\n');
    const cookieKey = (options.cookies || []).map(cookie => `${cookie.domain}|${cookie.name}|${cookie.value}`).join('\n');
    // 缓存键不能长期保存登录态明文：统一摘要化，不同凭证仍得到不同键
    return createHash('sha1')
      .update(`${url}\n${optionKey}\n${JSON.stringify(headerKey)}\n${cookieKey}`)
      .digest('hex');
  }

  /**
   * 预取解析结果。
   * 供 formatOptions 在判定为 parser 后复用刚取得的解析结果，避免 download 立即重复启动一次解析。
   */
  public static prefetch(url: string, headers: Record<string, string>, options: VideoParserParseOptions, result: ApiResponse<VideoInfo>) {
    const now = Date.now();
    for (const [key, entry] of VideoParser.prefetchedResults) {
      if (entry.expiresAt <= now) VideoParser.prefetchedResults.delete(key);
    }
    while (VideoParser.prefetchedResults.size >= 50) {
      const oldest = VideoParser.prefetchedResults.keys().next().value;
      if (oldest === undefined) break;
      VideoParser.prefetchedResults.delete(oldest);
    }
    VideoParser.prefetchedResults.set(VideoParser.parseCacheKey(url, headers, options), {
      result,
      expiresAt: now + PREFETCH_TTL,
    });
  }

  private static takePrefetchedResult(url: string, headers: Record<string, string>, options: VideoParserParseOptions) {
    const key = VideoParser.parseCacheKey(url, headers, options);
    const entry = VideoParser.prefetchedResults.get(key);
    if (!entry) return undefined;
    VideoParser.prefetchedResults.delete(key);
    return entry.expiresAt > Date.now() ? entry.result : undefined;
  }

  private static async parseWithFallbacks(
    url: string,
    headers: Record<string, string>,
    options: VideoParserParseOptions
  ): Promise<ApiResponse<VideoInfo>> {
    let lastError: ApiResponse<VideoInfo> = null;
    for (const fallback of VideoParser.fallbacks) {
      let result: ApiResponse<VideoInfo>;
      try {
        result = await fallback.parse(url, headers, options);
        if (!result || typeof result !== 'object' || typeof result.code !== 'number') {
          throw new TypeError('Parser returned an invalid response');
        }
      } catch (error) {
        result = { code: 500, message: `${fallback.name}: ${(error as Error)?.message || String(error)}` };
      }
      if (!result.code) return result;
      lastError = result;
    }
    return lastError || { code: 400, message: '不支持的视频平台' };
  }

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
    options: VideoParserParseOptions = {}
  ): Promise<ApiResponse<VideoInfo>> {
    const prefetched = VideoParser.takePrefetchedResult(url, headers, options);
    if (prefetched) return prefetched;

    const info = VideoParser.getPlatform(url);
    if (info.errmsg) return { code: 400, message: info.errmsg || '不支持的视频平台' };
    if (info.platform === 'unknown') return VideoParser.parseWithFallbacks(info.url, headers, options);

    const parserClass = VideoParser.platforms[info.platform].class;
    let result: ApiResponse<VideoInfo>;
    try {
      result = await parserClass.parse(info.url, headers, options);
      if (!result || typeof result !== 'object' || typeof result.code !== 'number') {
        throw new TypeError('Parser returned an invalid response');
      }
    } catch (error) {
      result = { code: 500, message: `${info.platform}: ${(error as Error)?.message || String(error)}` };
    }
    if (!result.code) return result;

    const fallback = await VideoParser.parseWithFallbacks(info.url, headers, options);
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
    // 解析接口需要登录态：账号 Cookie 按目标地址的作用域注入，不进入下载直链的请求头
    const parseHeaders = resolveRequestHeaders({ url, taskHeaders: options.headers, cookies: options.cookies });
    let hasRefreshed = false;

    while (true) {
      // 透传请求头：部分平台（如 B 站、微博）需要 cookie 才能取到可用地址
      const info = await VideoParser.parse(url, parseHeaders, options);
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

      // 解析阶段已使用 Cookie；下载阶段只带解析后的请求头，结构化 Cookie 不下发给下载器
      const { cookies: _cookies, ...downloadBaseOptions } = options;
      const downloadOptions: M3u8DLOptions = {
        ...downloadBaseOptions,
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

      // 解析阶段的告警（如未登录导致画质降级）必须带到任务结果，否则用户无从感知
      if (info.data.warnings?.length) {
        result.warnings = [...info.data.warnings, ...(result.warnings || [])];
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
