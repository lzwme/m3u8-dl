import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { formatByteSize, mkdirp } from '@lzwme/fe-utils';
import type { M3u8DLOptions, M3u8DLProgressStats, M3u8DLResult } from '../types/m3u8.js';
import { VIDEO_EXT_RE } from './container.js';
import { formatOptions } from './format-options.js';
import { getLang, t } from './i18n.js';
import { processMediaLibrary } from './media-library.js';
import { resolveWithin } from './safe-path.js';
import { formatHeaders, isSupportFfmpeg, logger } from './utils.js';

interface LiveProcess {
  child: ChildProcess;
  stopping: boolean;
}

const activeLiveProcesses = new Map<string, LiveProcess>();

/** 主动停止直播录制。ffmpeg 会先正常收尾，超时后再强制终止。 */
export function stopLiveDownload(url: string) {
  const active = activeLiveProcesses.get(url);
  if (!active) return 0;
  active.stopping = true;
  if (active.child.stdin?.writable) active.child.stdin.write('q\n');
  active.child.kill('SIGINT');
  const terminateTimer = setTimeout(() => active.child.kill('SIGTERM'), 2_000);
  const killTimer = setTimeout(() => active.child.kill('SIGKILL'), 10_000);
  terminateTimer.unref();
  killTimer.unref();
  return 1;
}

export async function liveDownload(url: string, opts: M3u8DLOptions): Promise<M3u8DLResult> {
  const { url: inputUrl, options } = await formatOptions(url, { ...opts, type: 'm3u8' });
  const lang = getLang(options.lang);
  options.filename = options.filename.replace(VIDEO_EXT_RE, '.mp4');
  const filepath = resolveWithin(options.saveDir, options.filename);
  const result: M3u8DLResult = { filepath, options };
  if (existsSync(filepath) && !options.force) {
    result.isExist = true;
    return processMediaLibrary(result, options);
  }

  const ffmpegBin = options.ffmpegPath || 'ffmpeg';
  if (!isSupportFfmpeg(ffmpegBin)) {
    result.errmsg = t('download.status.liveFfmpegRequired', lang);
    return result;
  }

  mkdirp(dirname(filepath));
  const startTime = Date.now();
  const durationLimit = Math.max(0, Number(options.liveDuration) || 0);
  const stats: M3u8DLProgressStats = {
    url: inputUrl,
    startTime,
    progress: 0,
    tsCount: 0,
    tsSuccess: 0,
    tsFailed: 0,
    duration: durationLimit,
    durationDownloaded: 0,
    downloadedSize: 0,
    avgSpeed: 0,
    avgSpeedDesc: '0B/s',
    speed: 0,
    speedDesc: '0B/s',
    remainingTime: 0,
    localVideo: filepath,
    filename: options.filename,
    threadNum: 1,
  };
  result.stats = stats;
  options.onInited?.(stats, null, null);

  const headers = Object.entries(formatHeaders(options.headers))
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(',') : value}`)
    .join('\r\n');
  const args = [
    '-hide_banner',
    '-loglevel',
    'info',
    '-stats',
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '5',
    ...(headers ? ['-headers', `${headers}\r\n`] : []),
    '-i',
    inputUrl,
    '-map',
    '0:v:0?',
    '-map',
    '0:a?',
    '-c',
    'copy',
    '-bsf:a',
    'aac_adtstoasc',
    '-movflags',
    'frag_keyframe+empty_moov+default_base_moof',
    ...(durationLimit ? ['-t', String(durationLimit)] : []),
    '-y',
    filepath,
  ];

  return new Promise<M3u8DLResult>(resolveResult => {
    const child = spawn(ffmpegBin, args, { windowsHide: true });
    const active: LiveProcess = { child, stopping: false };
    activeLiveProcesses.set(url, active);
    let stderr = '';
    let lastReportedSize = 0;
    let lastReportedAt = startTime;

    const report = (recordedSeconds?: number) => {
      if (recordedSeconds != null) stats.durationDownloaded = Math.max(stats.durationDownloaded, recordedSeconds);
      const now = Date.now();
      if (existsSync(filepath)) stats.downloadedSize = statSync(filepath).size;
      const elapsed = Math.max(1, now - lastReportedAt);
      stats.speed = Math.max(0, ((stats.downloadedSize - lastReportedSize) / elapsed) * 1000);
      stats.speedDesc = `${formatByteSize(stats.speed)}/s`;
      stats.avgSpeed = (stats.downloadedSize / Math.max(1, now - startTime)) * 1000;
      stats.avgSpeedDesc = `${formatByteSize(stats.avgSpeed)}/s`;
      stats.progress = durationLimit ? Math.min(99, Math.floor((stats.durationDownloaded / durationLimit) * 100)) : 0;
      stats.remainingTime = durationLimit ? Math.max(0, Math.ceil(durationLimit - stats.durationDownloaded)) : 0;
      lastReportedSize = stats.downloadedSize;
      lastReportedAt = now;
      if (options.onProgress?.(0, 0, null, stats) === false) stopLiveDownload(url);
    };

    child.stderr.on('data', chunk => {
      const text = String(chunk);
      stderr = `${stderr}${text}`.slice(-6000);
      const matches = [...text.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      const match = matches.at(-1);
      if (match) report(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]));
    });
    const timer = setInterval(() => report(), 1000);

    child.on('error', error => {
      stderr = `${stderr}\n${error.message}`;
    });
    child.on('close', code => {
      clearInterval(timer);
      activeLiveProcesses.delete(url);
      report();
      const hasOutput = existsSync(filepath) && statSync(filepath).size > 0;
      const hasRecordedData = hasOutput && stats.durationDownloaded > 0;
      if (hasRecordedData && (code === 0 || active.stopping)) {
        stats.progress = 100;
        stats.remainingTime = 0;
        result.filepath = filepath;
      } else {
        result.filepath = hasOutput ? filepath : '';
        result.errmsg = hasRecordedData
          ? `${t('download.status.liveInterrupted', lang)}: ${stderr.slice(-1000)}`
          : `${t('download.status.liveNoData', lang)}: ${stderr.slice(-1000)}`;
        logger.error('[live]', result.errmsg);
      }
      stats.errmsg = result.errmsg || '';
      options.onProgress?.(0, 0, null, stats);
      resolveResult(processMediaLibrary(result, options));
    });
  });
}
