import { execFile } from 'node:child_process';
import { existsSync, promises as fsPromises } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCookieText, toNetscapeCookies, type CookieEntry } from '../../lib/credentials.js';
import { getLang, t } from '../../lib/i18n.js';
import { isSupportFfmpeg } from '../../lib/utils.js';
import { getManagedYtDlpPath } from '../../lib/ytdlp-manager.js';
import type { ApiResponse, VideoInfo, VideoParserParseOptions } from '../../types/index.js';
import { BaseParser } from './base-parser.js';

export interface YtDlpRequestedFormat {
  url?: string;
  vcodec?: string;
  acodec?: string;
}

export interface YtDlpInfo {
  id?: string;
  title?: string;
  description?: string;
  url?: string;
  ext?: string;
  thumbnail?: string;
  uploader?: string;
  channel?: string;
  uploader_id?: string;
  timestamp?: number;
  webpage_url?: string;
  requested_formats?: YtDlpRequestedFormat[];
}

const DEFAULT_EXECUTABLE = 'yt-dlp';
const DEFAULT_TIMEOUT = 60_000;
const VERSION_CACHE_TTL = 5 * 60_000;
const VERSION_FAILURE_CACHE_TTL = 30_000;

interface VersionCacheEntry {
  version?: string;
  error?: Error;
  expiresAt: number;
}

const versionCache = new Map<string, VersionCacheEntry>();

/**
 * 归一化 yt-dlp 可执行文件路径。
 *
 * 探测顺序与 ffmpeg 一致：显式参数 → 环境变量 → 应用托管目录 → 系统 PATH。
 * 托管目录（`<baseDir>/bin`）这一层让「用户手动把 yt-dlp 放进去」开箱即用。
 */
export function resolveYtDlpExecutable(executable?: string) {
  const custom = typeof executable === 'string' ? executable.trim() : '';
  if (custom) return custom;

  const fromEnv = process.env.DS_YTDLP_PATH?.trim() || process.env.YTDLP_PATH?.trim();
  if (fromEnv) return fromEnv;

  const managed = getManagedYtDlpPath();
  return existsSync(managed) ? managed : DEFAULT_EXECUTABLE;
}

/** 清除 yt-dlp 版本/可用性缓存；不传路径时清除全部。 */
export function clearYtDlpVersionCache(executable?: string) {
  if (executable === undefined) versionCache.clear();
  else versionCache.delete(resolveYtDlpExecutable(executable));
}

function execYtDlp(executable: string, args: string[], timeout = DEFAULT_TIMEOUT) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile(executable, args, { timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

/**
 * 获取 yt-dlp 版本（兼作可用性探测）。
 * 成功结果缓存 5 分钟，失败结果缓存 30 秒，避免缺失 yt-dlp 时每次探测都启动子进程。
 */
export async function getYtDlpVersion(executable?: string) {
  const resolved = resolveYtDlpExecutable(executable);
  const now = Date.now();
  const cached = versionCache.get(resolved);
  if (cached && cached.expiresAt > now) {
    if (cached.error) throw cached.error;
    return cached.version;
  }

  try {
    const { stdout } = await execYtDlp(resolved, ['--version']);
    const version = stdout.trim();
    if (!version) throw new Error(`Empty yt-dlp version output: ${resolved}`);
    versionCache.set(resolved, { version, expiresAt: now + VERSION_CACHE_TTL });
    return version;
  } catch (error) {
    versionCache.set(resolved, { error: error as Error, expiresAt: now + VERSION_FAILURE_CACHE_TTL });
    throw error;
  }
}

function normalizeParseOptions(options?: string | VideoParserParseOptions): VideoParserParseOptions {
  if (typeof options === 'string') return { ytDlpPath: options };
  return options || {};
}

/** 从地址推断 Cookie 作用域：去掉常见的 `www` / `m` / `v` 前缀并包含子域 */
function guessCookieDomain(url: string) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^(?:www|m|v)\./, '');
    return host ? `.${host}` : '';
  } catch {
    return '';
  }
}

/**
 * 生成 yt-dlp 的 Cookie 参数。
 *
 * 不通过 `--add-header Cookie:` 传递：命令行参数会暴露在进程列表里，且 yt-dlp 会把
 * 无作用域的 Cookie 发往所有域名（GHSA-v8mc-9377-rwjj）。这里统一写成 `0600` 的
 * 临时 Netscape 文件，结束后删除。返回的清理函数必须被调用。
 */
export async function prepareCookieArgs(url: string, headers: Record<string, string>, cookies?: CookieEntry[]) {
  const list = cookies?.length ? cookies : parseCookieText(`Cookie: ${headers.cookie || ''}`, guessCookieDomain(url));
  if (!list.length) return { args: [] as string[], cleanup: async (): Promise<void> => undefined };

  const dir = await fsPromises.mkdtemp(join(tmpdir(), 'm3u8dl-ytdlp-'));
  const file = join(dir, 'cookies.txt');
  await fsPromises.writeFile(file, toNetscapeCookies(list), { mode: 0o600 });

  return {
    args: ['--cookies', file],
    cleanup: async () => {
      await fsPromises.rm(dir, { recursive: true, force: true }).catch((): void => undefined);
    },
  };
}

/**
 * 生成 yt-dlp 的 `-f` 格式选择表达式。
 * ffmpeg 可用时优先选择独立音视频流（由 dashDownload 合并），否则回退到单文件流。
 */
export function resolveYtDlpFormat(quality: string | number | undefined, ffmpegAvailable: boolean) {
  const normalized = String(quality ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'worst') {
    return ffmpegAvailable ? 'wv*+wa/w' : 'w[acodec!=none][vcodec!=none]/w';
  }

  const height = /^(\d+)p?$/.exec(normalized)?.[1];
  if (height) {
    return ffmpegAvailable
      ? `bv*[height<=${height}]+ba/b[height<=${height}]/b`
      : `b[height<=${height}][acodec!=none][vcodec!=none]/b[height<=${height}]/b[acodec!=none][vcodec!=none]/b`;
  }

  return ffmpegAvailable ? 'bv*+ba/b' : 'b[acodec!=none][vcodec!=none]/b';
}

/** 将 yt-dlp 元数据映射为项目统一的 VideoInfo；缺少视频地址时返回 `null`。 */
export function mapYtDlpInfo(info: YtDlpInfo, fallbackUrl = ''): VideoInfo | null {
  const requested = info.requested_formats || [];
  const video = requested.find(item => item.url && item.vcodec && item.vcodec !== 'none');
  const audio = requested.find(item => item.url && item.acodec && item.acodec !== 'none');
  const videoUrl = video?.url || info.url;
  if (!videoUrl) return null;

  return {
    url: videoUrl,
    audioUrl: audio?.url && audio.url !== videoUrl ? audio.url : undefined,
    title: info.title || info.id || '',
    author: info.uploader || info.channel,
    uid: info.uploader_id,
    cover: info.thumbnail,
    time: info.timestamp,
    referer: info.webpage_url || fallbackUrl,
    ext: info.ext?.replace(/^\./, ''),
  };
}

/** 通过用户安装的 yt-dlp 扩展未知平台，并为内置解析器提供失败兜底。 */
export class YtDlpParser extends BaseParser {
  /** 检测当前环境是否可用（带缓存） */
  public static async isAvailable(options: string | VideoParserParseOptions = {}) {
    const parseOptions = normalizeParseOptions(options);
    try {
      await getYtDlpVersion(parseOptions.ytDlpPath);
      return true;
    } catch {
      return false;
    }
  }

  public static override async parse(
    url: string,
    headers: Record<string, string> = {},
    options: string | VideoParserParseOptions = {}
  ): Promise<ApiResponse<VideoInfo>> {
    const parseOptions = normalizeParseOptions(options);
    const executable = resolveYtDlpExecutable(parseOptions.ytDlpPath);
    const lang = getLang();
    try {
      await getYtDlpVersion(executable);
    } catch {
      return YtDlpParser.error(503, t('ytdlp.notFound', lang, { executable }));
    }

    // Cookie 走临时 cookies.txt（见 prepareCookieArgs），不再作为请求头参数传递
    const headerArgs = Object.entries(headers)
      .filter(([key, value]) => value != null && value !== '' && key.toLowerCase() !== 'cookie')
      .flatMap(([key, value]) => ['--add-header', `${key}:${value}`]);
    const format =
      parseOptions.format?.trim() || resolveYtDlpFormat(parseOptions.quality, isSupportFfmpeg(parseOptions.ffmpegPath || 'ffmpeg'));
    const proxy = parseOptions.proxyMode === 'custom' ? parseOptions.proxyUrl?.trim() || '' : '';
    const timeout =
      typeof parseOptions.timeout === 'number' && Number.isFinite(parseOptions.timeout) && parseOptions.timeout > 0
        ? parseOptions.timeout
        : DEFAULT_TIMEOUT;
    const extraArgs = Array.isArray(parseOptions.extraArgs)
      ? parseOptions.extraArgs.filter((arg): arg is string => typeof arg === 'string' && arg.length > 0)
      : [];

    try {
      const cookieArgs = await prepareCookieArgs(url, headers, parseOptions.cookies);
      try {
        const { stdout, stderr } = await execYtDlp(
          executable,
          [
            '--dump-single-json',
            '--no-playlist',
            '--no-warnings',
            '--socket-timeout',
            '30',
            '-f',
            format,
            ...(proxy ? ['--proxy', proxy] : []),
            ...cookieArgs.args,
            ...headerArgs,
            ...extraArgs,
            '--',
            url,
          ],
          timeout
        );
        const info = JSON.parse(stdout) as YtDlpInfo;
        const videoInfo = mapYtDlpInfo(info, url);
        if (!videoInfo) return YtDlpParser.error(500, stderr || t('ytdlp.noUrl', lang));

        return YtDlpParser.success<VideoInfo>(videoInfo);
      } finally {
        await cookieArgs.cleanup();
      }
    } catch (error) {
      const detail = (error as Error & { stderr?: string }).stderr || (error as Error).message;
      return YtDlpParser.error(500, t('ytdlp.parseFailed', lang, { detail }));
    }
  }
}
