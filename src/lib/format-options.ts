import { cpus } from 'node:os';
import { basename, extname } from 'node:path';
import { md5 } from '@lzwme/fe-utils';
import type { M3u8DLOptions } from '../types';
import { VideoParser } from '../video-parser';
import { VIDEO_EXT_RE } from './container.js';
import { resolveRequestHeaders, sanitizeOptionsForLog } from './credentials.js';
import { applyMediaLibraryOptions } from './media-library.js';
import { normalizeSaveDir, sanitizeRelativePath } from './safe-path.js';
import { parseSpeedLimit } from './speed-limiter.js';
import { formatHeaders, logger } from './utils';

const fileSupportExtList = [
  // video
  '.mp4',
  '.mkv',
  '.avi',
  '.mov',
  '.wmv',
  '.webm',
  '.ts',
  // audio
  '.mp3',
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.flac',
  '.ape',
  // document
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.pdf',
  '.mobi',
  '.epub',
  // others
  '.exe',
  '.msi',
  '.zip',
  '.rar',
  '.7z',
  '.tar.gz',
  '.tar.bz2',
  '.tar.xz',
  '.iso',
  '.dmg',
  '.pkg',
  '.deb',
  '.rpm',
];

/**
 * 取 url 的 pathname 并小写化。
 * 扩展名与类型判断只能看路径：query/hash 里的 `.ts`、`.mp4` 不能参与，且不应区分大小写
 */
function getUrlPathname(url: string) {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return url.split(/[?#]/)[0].toLowerCase();
  }
}

/** 从 pathname 末尾匹配已知扩展名（用 endsWith 避免子串误判，兼容 `.tar.gz` 这类多段后缀） */
function getUrlPathExt(pathname: string) {
  return fileSupportExtList.find(e => pathname.endsWith(e)) || '';
}

export async function formatOptions(url: string, opts: M3u8DLOptions) {
  const options: M3u8DLOptions = {
    delCache: !opts.debug,
    saveDir: process.cwd(),
    showProgress: true,
    ...opts,
    library: opts.library ? { ...opts.library } : undefined,
  };

  // 先分离 `url|filename`（或 `filename|url`）：兼容全角竖线 `｜`；后续平台判断、扩展名推断都应基于真正的 url
  let [u, n] = url.split(/[|｜$]+/);
  if (n?.startsWith('http')) [u, n] = [n, u];
  url = u;

  const urlPathname = getUrlPathname(url);
  const urlExt = getUrlPathExt(urlPathname);
  let ext = options.filename ? extname(options.filename) : '';

  if (!options.type) {
    const isKnownParser = VideoParser.getPlatform(url).platform !== 'unknown';
    const isM3u8 = urlPathname.endsWith('.m3u8');
    // 无扩展名地址仍优先保持原生 m3u8 行为，仅在兜底解析器可用时将其作为网页解析兜底
    const useFallbackParser = !isKnownParser && !isM3u8 && !urlExt && (await VideoParser.hasAvailableFallback(options));
    if (isKnownParser || useFallbackParser) {
      options.type = 'parser';
      if (!opts.filename) {
        // 解析请求需要登录态：账号 Cookie 按目标地址的作用域注入，任务请求头优先级更高
        const headers = resolveRequestHeaders({ url, taskHeaders: options.headers, cookies: options.cookies });
        const info = await VideoParser.parse(url, headers, options);
        VideoParser.prefetch(url, headers, options, info);
        if (info.code === 0 && info.data?.title) {
          options.filename = info.data.title
            .split('\n')[0]
            // 替换全部的非中英文、数字、下划线为下划线
            .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, '_')
            .trim()
            .replace(/_+/g, '_')
            .slice(0, 100);
        }
      }
    } else {
      options.type = 'm3u8';
      if (!isM3u8 && urlExt) {
        options.type = 'file';
        ext = urlExt;
      }
    }
  }

  if (n) {
    if (!options.filename) options.filename = n;
    else options.filename = `${options.filename.replace(/\.(ts|mp4)$/, '')}-${n}${ext}`;
  }

  const urlMd5 = md5(url, false);

  if (!options.filename) {
    // 仅 type=file 用 url 里的文件名；m3u8 等仍用 urlMd5，避免 /index.m3u8 这类同名冲撞
    const pathnameBase = urlExt ? basename(urlPathname.slice(0, -urlExt.length)) : '';
    if (options.type === 'file' && pathnameBase) options.filename = `${pathnameBase}${urlExt}`;
    else options.filename = `${urlMd5}${options.type === 'file' ? urlExt : ''}`;
  }

  // 用视频扩展名白名单判断，避免把 `.导学课` 这类点号后缀误认为扩展名而漏补 `.mp4`
  if (!VIDEO_EXT_RE.test(options.filename)) {
    // type=file 允许任意扩展名：手动填写的文件名可能不带扩展名，按 url 路径中的扩展名补全
    if (options.type !== 'file') options.filename += '.mp4';
    else if (!extname(options.filename) && urlExt) options.filename += urlExt;
  }

  applyMediaLibraryOptions(options);

  // 统一收口：用户输入、URL 推导、媒体库模板三处的产物都在这里做一次边界校验。
  // 必须放在 applyMediaLibraryOptions 之后，否则会破坏 `{series}/Season 01/x.mp4`
  // 这类合法的相对路径；同时它也会拦住模板里的 `..` 与绝对路径。
  options.filename = sanitizeRelativePath(options.filename);
  const normalizedSaveDir = normalizeSaveDir(options.saveDir);
  if (normalizedSaveDir) options.saveDir = normalizedSaveDir;

  if (!options.cacheDir) options.cacheDir = 'cache';
  if (options.headers) options.headers = formatHeaders(options.headers);
  if (!options.threadNum || +options.threadNum <= 0) options.threadNum = Math.min(cpus().length * 2, 8);
  options.maxSpeed = parseSpeedLimit(options.maxSpeed);

  // CLI 传入的是字符串；非法值一律回退为 0（必须全部分片成功才合并）
  const maxFailedRatio = Number(options.maxFailedRatio);
  options.maxFailedRatio = Number.isFinite(maxFailedRatio) && maxFailedRatio > 0 && maxFailedRatio <= 1 ? maxFailedRatio : 0;
  // 自动过滤疑似广告分片：默认开启；服务端全局设置与任务参数均可显式关闭
  // 严格布尔判断：避免 API 传入字符串 "false" 时被误判为开启
  options.filterAds = typeof options.filterAds === 'boolean' ? options.filterAds : true;

  // 非 parser 路径不再需要结构化 Cookie：在返回前剥离，避免被写入缓存 info.json 或投递给 worker
  if (options.type !== 'parser') delete options.cookies;

  if (options.debug) {
    logger.updateOptions({ levelType: 'debug' });
    logger.debug('[m3u8-DL]options', sanitizeOptionsForLog(options), url);
  }
  return { url, options, urlMd5 };
}
