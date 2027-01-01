import { createWriteStream, existsSync, statSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { download, formatByteSize, formatTimeCost, mkdirp } from '@lzwme/fe-utils';
import { blueBright, cyan, gray, greenBright, magentaBright, yellowBright } from 'console-log-colors';
import type { M3u8DLOptions, M3u8DLProgressStats, M3u8DLResult } from '../types';
import { aria2Download } from './aria2-download.js';
import { sanitizeOptionsForLog } from './credentials.js';
import { formatOptions } from './format-options.js';
import { getLang, t } from './i18n.js';
import { processMediaLibrary } from './media-library.js';
import { resolveWithin } from './safe-path.js';
import { createSpeedLimitStream, parseSpeedLimit, SpeedLimiter } from './speed-limiter.js';
import { formatHeaders, getHttpStatusCode, isOkStatus, logger, request } from './utils.js';

export async function fileDownload(u: string, opts: M3u8DLOptions): Promise<M3u8DLResult> {
  logger.debug('fileDownload', u, sanitizeOptionsForLog(opts));
  const { url, options } = await formatOptions(u, opts);
  const lang = getLang(options.lang);
  const startTime = Date.now();
  const stats: M3u8DLProgressStats = {
    url,
    startTime,
    progress: 0,
    tsSuccess: 0,
    tsFailed: 0,
    tsCount: 0,
    duration: 0,
    durationDownloaded: 0,
    downloadedSize: 0,
    avgSpeed: 0,
    avgSpeedDesc: '0B/s',
    speed: 0,
    speedDesc: '0B/s',
    remainingTime: 0,
    filename: options.filename,
    localVideo: resolveWithin(options.saveDir, options.filename),
  };
  logger.debug(t('download.status.starting', lang), gray(url), cyan(stats.localVideo));
  if (options.onInited) options.onInited(stats, null, null);

  const reportProgress = (info: { size: number; downloaded: number; percent: number; speed: number }) => {
    stats.progress = +info.percent.toFixed(2);
    stats.size = info.size;
    stats.downloadedSize = info.downloaded;
    stats.speed = info.speed;
    stats.speedDesc = `${formatByteSize(stats.speed)}/s`;
    // speed 为 0 时（如服务端未返回进度）避免算出 Infinity/NaN 污染进度显示
    stats.remainingTime = stats.speed > 0 ? Math.round((info.size - info.downloaded) / stats.speed) : 0;

    if (options.showProgress) {
      const processBar = info.percent === -1 ? '' : '='.repeat(Math.floor(stats.progress * 0.2)).padEnd(20, '-');
      logger.logInline(
        [
          `${stats.progress}% [${greenBright(processBar)}] `,
          `${blueBright(formatByteSize(stats.downloadedSize))} ${yellowBright(formatTimeCost(startTime))} ${magentaBright(stats.speedDesc)} `,
          stats.progress === 100 ? '\n' : stats.remainingTime ? `${cyan(formatTimeCost(Date.now() - stats.remainingTime))}` : '',
        ].join('')
      );
    }

    if (options.onProgress) return options.onProgress(info.downloaded, info.size, null, stats);
  };
  const headers = { referer: new URL(url).origin, ...formatHeaders(options.headers) };

  /** 目标文件已存在且未开启强制下载时，直接视为已完成 */
  const resolveExistingFile = () => {
    const filepath = stats.localVideo;
    if (!existsSync(filepath) || options.force) return undefined;
    const size = statSync(filepath).size;
    reportProgress({ size, downloaded: size, percent: 100, speed: 0 });
    return { filepath, size, isExist: true };
  };

  const downloadLimited = async () => {
    const existing = resolveExistingFile();
    if (existing) return existing;

    const filepath = stats.localVideo;
    const { res } = await request.req(url, null, { headers, rejectUnauthorized: false }, false);
    if (!isOkStatus(res.statusCode)) {
      res.resume();
      return { filepath: '', size: 0, isExist: false, errmsg: `下载失败: HTTP ${res.statusCode || 0}` };
    }

    const size = Number(res.headers['content-length']) || 0;
    const limiter = new SpeedLimiter(parseSpeedLimit(options.maxSpeed));
    const startedAt = Date.now();
    let downloaded = 0;
    mkdirp(dirname(filepath));

    try {
      await pipeline(
        res,
        createSpeedLimitStream(limiter, bytes => {
          downloaded += bytes;
          reportProgress({
            size,
            downloaded,
            percent: size ? (downloaded / size) * 100 : -1,
            speed: (downloaded / Math.max(1, Date.now() - startedAt)) * 1000,
          });
        }),
        createWriteStream(filepath)
      );
    } catch (error) {
      if (existsSync(filepath)) unlinkSync(filepath);
      throw error;
    }

    const actualSize = statSync(filepath).size;
    reportProgress({ size: actualSize, downloaded: actualSize, percent: 100, speed: stats.speed });
    return { filepath, size: actualSize, isExist: false };
  };

  try {
    const r: M3u8DLResult =
      options.downloadBackend === 'aria2'
        ? await aria2Download(url, stats.localVideo, headers, options, reportProgress)
        : parseSpeedLimit(options.maxSpeed)
          ? await downloadLimited()
          : await download({
              url,
              filepath: stats.localVideo,
              paralelism: options.threadNum,
              force: options.force,
              requestOptions: { headers, rejectUnauthorized: false },
              onProgress: reportProgress,
            });

    if (r.paused) return { ...r, stats, options };
    stats.endTime = Date.now();

    const result: M3u8DLResult = {
      errmsg: r.errmsg || (r.filepath ? '' : t('download.status.failed', lang)),
      ...r,
      statusCode: getHttpStatusCode(r.errmsg),
      stats,
      options,
    };
    return processMediaLibrary(result, options);
  } catch (error) {
    const errorMessage = (error as Error).message;
    logger.error(t('download.status.failed', lang), errorMessage, gray(url));
    stats.errmsg = errorMessage;

    return {
      isExist: false,
      errmsg: t('download.status.downloadFailedWithMessage', lang, { message: errorMessage }),
      stats,
    };
  }
}
