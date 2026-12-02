import { cpus } from 'node:os';
import { basename, extname } from 'node:path';
import { md5 } from '@lzwme/fe-utils';
import type { M3u8DLOptions } from '../types';
import { VideoParser } from '../video-parser';
import { VIDEO_EXT_RE } from './container.js';
import { formatHeaders, logger } from './utils';

const fileSupportExtList = [
  // video
  '.mp4',
  '.mkv',
  '.avi',
  '.mov',
  '.wmv',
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

export async function formatOptions(url: string, opts: M3u8DLOptions) {
  const options: M3u8DLOptions = {
    delCache: !opts.debug,
    saveDir: process.cwd(),
    showProgress: true,
    ...opts,
  };
  let ext = options.filename ? extname(options.filename) : '';

  if (!options.type) {
    if (VideoParser.getPlatform(url).platform !== 'unknown') {
      options.type = 'parser';
      if (!opts.filename) {
        // 透传请求头：部分平台需要 cookie 才能取到视频信息
        const info = await VideoParser.parse(url, formatHeaders(options.headers));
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

      if (!url.includes('.m3u8')) {
        const e = fileSupportExtList.find(d => url.includes(d));
        if (e) {
          options.type = 'file';
          ext = e;
        }
      }
    }
  }

  let [u, n] = url.split(/[|$]+/);
  if (n?.startsWith('http')) [u, n] = [n, u];
  url = u;

  if (n) {
    if (!options.filename) options.filename = n;
    else options.filename = `${options.filename.replace(/\.(ts|mp4)$/, '')}-${n}${ext}`;
  }

  const urlMd5 = md5(url, false);

  if (!options.filename) {
    if (ext && url.includes(ext)) options.filename = basename(url.split(ext)[0]) + ext;
    else options.filename = urlMd5 + ext;
  }

  // 用视频扩展名白名单判断，避免把 `.导学课` 这类点号后缀误认为扩展名而漏补 `.mp4`
  if (!VIDEO_EXT_RE.test(options.filename) && options.type !== 'file') options.filename += '.mp4';

  if (!options.cacheDir) options.cacheDir = 'cache';
  if (options.headers) options.headers = formatHeaders(options.headers);
  if (!options.threadNum || +options.threadNum <= 0) options.threadNum = Math.min(cpus().length * 2, 8);

  // CLI 传入的是字符串；非法值一律回退为 0（必须全部分片成功才合并）
  const maxFailedRatio = Number(options.maxFailedRatio);
  options.maxFailedRatio = Number.isFinite(maxFailedRatio) && maxFailedRatio > 0 && maxFailedRatio <= 1 ? maxFailedRatio : 0;

  if (options.debug) {
    logger.updateOptions({ levelType: 'debug' });
    logger.debug('[m3u8-DL]options', options, url);
  }
  return { url, options, urlMd5 };
}
