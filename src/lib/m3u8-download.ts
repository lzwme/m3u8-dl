import { randomUUID } from 'node:crypto';
import { existsSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { dirname, resolve, sep } from 'node:path';
import { Barrier, formatTimeCost, md5, rmrfAsync } from '@lzwme/fe-utils';
import { formatByteSize } from '@lzwme/fe-utils/cjs/common/helper';
import { blueBright, cyan, cyanBright, green, greenBright, magenta, magentaBright, yellowBright } from 'console-log-colors';
import type { AdFilterStats } from '../types/contract.js';
import type { M3u8DLOptions, M3u8DLProgressStats, M3u8DLResult, M3u8WorkerPool, TsItemInfo } from '../types/m3u8.js';
import { AD_MAX_REMOVE_RATIO, buildAdFilterStats, buildManualAdFilterStats, emptyAdFilterStats, filterAdSegments } from './ad-filter.js';
import { VIDEO_EXT_RE } from './container.js';
import { formatOptions } from './format-options.js';
import { getLang, t } from './i18n.js';
import { liveDownload, stopLiveDownload } from './live-download.js';
import { localPlay, toLocalM3u8 } from './local-play.js';
import { m3u8Convert, muxExternalAudio } from './m3u8-convert.js';
import { processMediaLibrary } from './media-library.js';
import { parseM3U8 } from './parseM3u8.js';
import { resolveWithin } from './safe-path.js';
import { processSubtitle } from './subtitle.js';
import { addWarning, getHttpStatusCode, isSupportFfmpeg, logger } from './utils.js';
import { WorkerPool } from './worker_pool.js';

/** 下载队列管理 */
export class DownloadQueue {
  private queue: Array<{ url: string; options: M3u8DLOptions; priority: number }> = [];
  private activeDownloads = new Set<string>();
  private _maxConcurrent: number;

  constructor(maxConcurrent = 3) {
    this._maxConcurrent = maxConcurrent;
  }

  get maxConcurrent() {
    return this._maxConcurrent;
  }

  set maxConcurrent(value: number) {
    this._maxConcurrent = value;
  }

  add(url: string, options: M3u8DLOptions, priority = 0) {
    this.queue.push({ url, options, priority });
    this.queue.sort((a, b) => b.priority - a.priority);
    this.processQueue();
  }

  private async processQueue() {
    if (this.activeDownloads.size >= this._maxConcurrent) return;

    const next = this.queue.shift();
    if (!next) return;

    this.activeDownloads.add(next.url);
    try {
      const { maxDownloads, ...options } = next.options;
      const result = await m3u8Download(next.url, options);
      next.options.onComplete?.(result);
    } catch (error) {
      next.options.onComplete?.({
        errmsg: error instanceof Error ? error.message : error ? JSON.stringify(error) : 'Unknown error',
        options: next.options,
      });
    } finally {
      this.activeDownloads.delete(next.url);
      this.processQueue();
    }
  }

  pause(url: string) {
    const index = this.queue.findIndex(item => item.url === url);
    if (index > -1) {
      this.queue.splice(index, 1);
    }
  }

  resume(url: string, options: M3u8DLOptions, priority = 0) {
    this.add(url, options, priority);
  }

  clear() {
    this.queue = [];
  }

  getStatus() {
    return {
      queueLength: this.queue.length,
      activeDownloads: Array.from(this.activeDownloads),
      maxConcurrent: this._maxConcurrent,
    };
  }
}

/** 创建全局下载队列实例 */
export const downloadQueue = new DownloadQueue();

const cache = {
  m3u8Info: {} as Record<string, unknown>,
  downloading: new Set<string>(),
};
/**
 * worker 入口。
 *
 * 生产构建产物在 `cjs/`，`__dirname` 下就是 `ts-download.js`。但直接跑
 * TypeScript 源码时（`tsx` / 单元测试）同目录下只有 `.ts`，worker 无法加载，
 * 因此回退到编译产物。这样测试才能覆盖真实的分片调度路径。
 */
const tsDlFile = (() => {
  const localJs = resolve(__dirname, './ts-download.js');
  if (existsSync(localJs)) return localJs;
  const localTs = resolve(__dirname, './ts-download.ts');
  // 直接以 tsx 跑源码且尚无 cjs 产物（如干净 CI 检出）时，直接加载同目录 TS worker，
  // WorkerPool 会对 .ts 入口附加 `--import tsx`，无需预先 build:cjs。
  if (existsSync(localTs)) return localTs;
  return resolve(__dirname, '../../cjs/lib/ts-download.js');
})();
export const workPollPublic: M3u8WorkerPool = new WorkerPool(tsDlFile);

async function m3u8InfoParse(u: string, o: M3u8DLOptions = {}) {
  const ffmpegSupport = isSupportFfmpeg(o.ffmpegPath || 'ffmpeg');

  const { url, options, urlMd5 } = await formatOptions(u, o);

  /**
   * 最终合并转换后的文件路径。
   * 仅在未指定视频类扩展名时补充默认扩展名，实际扩展名由合并阶段依据容器类型确定
   */
  // formatOptions 已清洗过 filename，这里再校验一次：调用方可能直接传 M3u8DLOptions
  // 绕过 formatOptions（如服务端复用已缓存的 dlOptions），不能只依赖上游。
  let filepath = resolveWithin(options.saveDir, options.filename);
  if (!VIDEO_EXT_RE.test(filepath)) filepath += ffmpegSupport ? '.mp4' : '.ts';

  const result = {
    options,
    m3u8Info: null as Awaited<ReturnType<typeof parseM3U8>>,
    filepath,
    errmsg: '',
    statusCode: undefined as number | undefined,
    warnings: undefined as string[] | undefined,
    adFilter: undefined as AdFilterStats | undefined,
  };

  if (cache.m3u8Info[url]) {
    Object.assign(result, cache.m3u8Info[url]);
    return result;
  }

  if (!options.force && existsSync(filepath)) return result;

  const lang = getLang(o.lang);
  const m3u8Info = await parseM3U8(url, resolve(options.cacheDir, urlMd5), options.headers as IncomingHttpHeaders, options).catch(e => {
    logger.error(t('download.status.parseFailed', lang), e?.message);
    if (e) console.log(e);
    // 透传具体失败原因，避免上层只显示「未知错误」
    result.errmsg = `${t('download.status.parseFailed', lang)}${e?.message ? `: ${e.message}` : ''}`;
    result.statusCode = getHttpStatusCode(e);
  });

  // 解析成功但无可用分片（如空列表、全部被过滤）时同样需要给出明确原因
  if (m3u8Info && !(m3u8Info.tsCount > 0)) result.errmsg = t('download.status.noSegments', lang);

  if (m3u8Info && m3u8Info?.tsCount > 0) {
    result.m3u8Info = m3u8Info;

    if (options.filterAds && !options.live) {
      const isVod = m3u8Info.manifest?.endList === true;
      // 外挂音轨/字幕默认不随视频轨同步删减，过滤视频广告会导致音画与字幕错位，此时保守跳过
      const hasExternalTracks = Boolean(m3u8Info.audioTrack || m3u8Info.subtitle);
      if (!isVod) {
        logger.debug('[filterAds] skipped: playlist has no EXT-X-ENDLIST (not VOD)');
        result.adFilter = emptyAdFilterStats(m3u8Info.data, 'skipped-not-vod');
      } else if (hasExternalTracks) {
        logger.info(t('download.status.adsFilterSkippedTracks', lang));
        addWarning(result, t('download.status.adsFilterSkippedTracks', lang));
        result.adFilter = emptyAdFilterStats(m3u8Info.data, 'skipped-external-tracks');
      } else {
        const adResult = filterAdSegments(m3u8Info.data);
        result.adFilter = buildAdFilterStats(m3u8Info.data, adResult);
        if (adResult.removed.length) {
          // 重排保留分片的 index 与秒级 timeline，保证后续 ignoreSegments（含 END-x）基于最终时间轴匹配
          let timeline = 0;
          const nextData = adResult.data.map((item, index) => {
            const nextItem = { ...item, index, timeline: +timeline.toFixed(3) };
            timeline += Number(item.duration) || 0;
            return nextItem;
          });
          m3u8Info.data = nextData;
          m3u8Info.tsCount = nextData.length;
          m3u8Info.duration = +timeline.toFixed(2);
          logger.debug('[filterAds] removed segments:', adResult.removed.length, 'reasons:', adResult.reasons);
          logger.info(
            t('download.status.adsFiltered', lang, {
              count: cyanBright(adResult.removed.length),
              duration: adResult.removedDuration,
            })
          );
        } else if (adResult.aborted && adResult.abortedReason === 'ratio-exceeded') {
          const message = t('download.status.adsFilterAborted', lang, { ratio: Math.round(AD_MAX_REMOVE_RATIO * 100) });
          logger.warn(message);
          addWarning(result, message);
        }
      }
    } else {
      result.adFilter = emptyAdFilterStats(m3u8Info.data, 'disabled');
    }

    if (options.ignoreSegments) {
      const totalDuration = m3u8Info.duration;
      const originalData = m3u8Info.data;
      const ignoredItems: TsItemInfo[] = [];
      const timeSegments = options.ignoreSegments
        .split(',')
        .map(d => {
          const trimmed = d.trim();
          // 支持 END-60 格式，表示末尾N秒
          const parts = trimmed.split(/[- ]+/).map(d => d.trim());
          if (parts.length === 2 && parts[0].toUpperCase() === 'END') {
            const seconds = +parts[1];
            if (!Number.isNaN(seconds) && seconds > 0) {
              const start = Math.max(0, totalDuration - seconds);
              return [start, totalDuration];
            }
          }
          // 原有的 start-end 格式
          return parts.map(d => +d);
        })
        .filter(d => d[0] !== undefined && d[1] !== undefined && !Number.isNaN(d[0]) && !Number.isNaN(d[1]) && d[0] !== d[1]);

      if (timeSegments.length) {
        const total = m3u8Info.data.length;
        m3u8Info.data = m3u8Info.data.filter(item => {
          for (let [start, end] of timeSegments) {
            if (start > end) [start, end] = [end, start];
            if (item.timeline + item.duration / 2 >= start && item.timeline + item.duration / 2 <= end) {
              ignoredItems.push(item);
              m3u8Info.duration -= item.duration;
              return false;
            }
          }

          return true;
        });

        const ignoredCount = total - m3u8Info.data.length;
        if (ignoredCount) {
          m3u8Info.tsCount = m3u8Info.data.length;
          logger.info(t('download.status.segmentsIgnored', lang, { count: cyanBright(ignoredCount) }));
          m3u8Info.duration = +Number(m3u8Info.duration).toFixed(2);
          if (!options.filterAds && !options.live) {
            const detected = filterAdSegments(originalData);
            result.adFilter = buildManualAdFilterStats(originalData, ignoredItems, detected.removedReasons);
          }
        }
      }
    }
  }

  return result;
}

/**
 * 滑动窗口速度统计。
 *
 * 原实现每完成一个分片就反向扫描整个分片数组（`calcSpeed`），分片数为 N 时
 * 最坏 O(N²)：1 万分片约 2×10⁸ 次操作，会明显拖慢事件循环。
 *
 * 这里改为固定长度的时间桶：只保留最近 windowMs 内的完成记录，
 * 每次更新是 O(1)（均摊），内存有上界。
 */
class SpeedWindow {
  /** `[完成时间, 字节数]`，按时间递增 */
  private readonly samples: Array<[number, number]> = [];
  private totalBytes = 0;
  private readonly windowMs: number;

  constructor(windowMs = 60_000) {
    this.windowMs = windowMs;
  }

  add(bytes: number, at = Date.now()): void {
    if (!bytes) return;
    this.samples.push([at, bytes]);
    this.totalBytes += bytes;
    this.evict(at);
  }

  /** 丢弃窗口外的记录；同时清理窗口内被跳过的分片造成的空洞 */
  private evict(now: number): void {
    const cutoff = now - this.windowMs;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop][0] < cutoff) {
      this.totalBytes -= this.samples[drop][1];
      drop++;
    }
    if (drop) this.samples.splice(0, drop);
  }

  /** 窗口内的平均速度（字节/秒） */
  speed(now = Date.now()): number {
    this.evict(now);
    if (!this.samples.length || this.totalBytes <= 0) return 0;
    const first = this.samples[0][0];
    const span = now - first;
    // 窗口刚起步时用 1s 兜底，避免除零导致瞬时速度虚高
    return (this.totalBytes / Math.max(span, 1000)) * 1000;
  }
}

/**
 * 预下载指定 url 的分片（用于批量下载时预取下一集）。
 * @param maxTasks 最多提交的任务数，0 表示不限制（受 wp 空闲线程数约束）
 * @returns 所有已提交任务完成（无论成功失败）后 resolve
 */
export async function preDownLoad(url: string, options: M3u8DLOptions, wp = workPollPublic, maxTasks = 0) {
  const result = await m3u8InfoParse(url, options);

  if (!result.m3u8Info) return;

  const pending: Promise<void>[] = [];
  let submitted = 0;

  for (const info of result.m3u8Info.data) {
    if (!wp.freeNum) break;
    if (maxTasks && submitted >= maxTasks) break;

    if (!cache.downloading.has(info.uri)) {
      cache.downloading.add(info.uri);
      submitted++;

      pending.push(
        new Promise<void>(resolve => {
          wp.runTask(
            { url, info, options: JSON.parse(JSON.stringify(result.options)), crypto: result.m3u8Info.crypto[info.keyUri] },
            () => {
              cache.downloading.delete(info.uri);
              resolve();
            }
          );
        })
      );
    }
  }

  await Promise.all(pending);
}

/**
 * 合并外挂音轨。
 *
 * ffmpeg 是可选组件，外挂音轨合并失败只影响音轨，不影响已经下载完成的视频，
 * 因此这里只记录非致命告警，不把任务标记为失败。
 * 合并策略由 `m3u8-convert.ts` 提供，下载器只负责编排。
 */
async function mergeSelectedAudio(result: M3u8DLResult, options: M3u8DLOptions, lang: string) {
  const track = result.m3u8Info?.audioTrack;
  if (!track?.uri || !result.filepath || !existsSync(result.filepath)) return;

  const ffmpegBin = options.ffmpegPath || 'ffmpeg';
  if (!isSupportFfmpeg(ffmpegBin)) {
    addWarning(result, t('download.status.audioFfmpegRequired', lang));
    return;
  }

  const audioDir = resolve(options.cacheDir, md5(track.uri));
  const audioResult = await m3u8Download(track.uri, {
    ...options,
    type: 'm3u8',
    filename: `${md5(track.uri)}.audio.mp4`,
    saveDir: audioDir,
    cacheDir: audioDir,
    quality: undefined,
    audioTrack: undefined,
    subtitle: undefined,
    library: undefined,
    embedSubtitle: false,
    maxDownloads: undefined,
    showProgress: options.debug,
    play: false,
    convert: true,
    delCache: true,
    onInited: undefined,
    onProgress: undefined,
    onComplete: undefined,
  });
  if (audioResult.errmsg || !audioResult.filepath || !existsSync(audioResult.filepath)) {
    addWarning(result, audioResult.errmsg || t('download.status.audioDownloadFailed', lang));
    return;
  }

  const merged = await muxExternalAudio(result.filepath, audioResult.filepath, ffmpegBin);
  if (!merged) {
    addWarning(result, t('download.status.audioMergeFailed', lang));
    return;
  }

  result.filepath = merged;
  if (result.stats) result.stats.size = statSync(merged).size;
  unlinkSync(audioResult.filepath);
}

export async function m3u8Download(url: string, options: M3u8DLOptions = {}) {
  // 如果设置了最大并发数，则使用队列管理
  if (options.maxDownloads) {
    downloadQueue.maxConcurrent = options.maxDownloads;
    return new Promise<M3u8DLResult>(resolve => {
      const newOptions: M3u8DLOptions = {
        ...options,
        onComplete: r => {
          if (options.onComplete) options.onComplete(r);
          resolve(r);
        },
      };
      downloadQueue.add(url, newOptions, options.priority || 0);
    });
  }

  if (options.live) return liveDownload(url, options);

  // 原有的下载逻辑
  const lang = getLang(options.lang);
  logger.info(t('download.status.starting', lang), cyanBright(url));
  const result: M3u8DLResult = await m3u8InfoParse(url, options);
  options = result.options;

  if (!options.force && existsSync(result.filepath) && !result.m3u8Info) {
    logger.info(t('download.status.fileExists', lang), result.filepath);
    result.isExist = true;
    return processMediaLibrary(result, options);
  }

  if (result.m3u8Info?.tsCount > 0) {
    const workPoll: M3u8WorkerPool = new WorkerPool(tsDlFile, options.threadNum);
    const { m3u8Info } = result;
    const startTime = Date.now();
    const barrier = new Barrier();
    /** 本地开始播放最少需要下载的 ts 文件数量 */
    const playStart = Math.min(options.threadNum + 2, m3u8Info.tsCount);
    const taskCacheDir = dirname(m3u8Info.data[0].tsOut);
    options.onCacheDir?.(taskCacheDir);
    const stats: M3u8DLProgressStats = {
      url,
      cacheDir: taskCacheDir,
      startTime,
      progress: 0,
      tsCount: m3u8Info.tsCount,
      tsSuccess: 0,
      tsFailed: 0,
      duration: m3u8Info.duration,
      durationDownloaded: 0,
      downloadedSize: 0,
      avgSpeed: 0,
      avgSpeedDesc: '',
      speed: 0,
      speedDesc: '',
      remainingTime: 0,
      localM3u8: toLocalM3u8(m3u8Info).replace(options.cacheDir, '').replaceAll(sep, '/').slice(1),
      filename: options.filename,
      threadNum: options.threadNum,
    };
    // 取消标记：onProgress 返回 false（服务端暂停/删除）或 stopRequested 时置位。
    // 没有它时，暂停后 barrier 永远等不到 open，m3u8Download 的 Promise 悬挂，
    // 服务端 afterDownload 不会执行，workPoll 也不会关闭。
    let aborted = false;
    // 增量累加器：替代每次全量 reduce，避免 O(N²)
    const speedWindow = new SpeedWindow();
    let downloadedSize = 0;
    const unregisterCancel = () => {
      const cancels = activeCancels.get(url);
      if (!cancels) return;
      cancels.delete(abort);
      if (cancels.size === 0) activeCancels.delete(url);
    };
    const abort = () => {
      if (aborted) return;
      aborted = true;
      unregisterCancel();
      barrier.open();
    };
    let cancels = activeCancels.get(url);
    if (!cancels) {
      cancels = new Set();
      activeCancels.set(url, cancels);
    }
    cancels.add(abort);

    const runTask = (data: TsItemInfo[]) => {
      for (const info of data) {
        // 已取消就不再提交新分片（包括重试）
        if (aborted) return;
        // 结构化 Cookie 只保留在内存主线程：worker 只负责下载分片，不需要登录态
        const { cookies: _cookies, ...workerOptions } = options;
        const o = JSON.parse(JSON.stringify(workerOptions));
        workPoll.runTask({ url, info, options: o, crypto: m3u8Info.crypto[info.keyUri] }, (err, res, taskStartTime) => {
          // 取消后到达的回调不再推进状态，避免把已暂停的任务写回「下载中」
          if (aborted) return;
          stats.errmsg = err ? (err.cause as string) || err.message || err.toString() : '';

          // tsDownload 失败时不会抛错，而是返回 { success: false }，因此必须把这种结果也纳入失败分支，
          // 否则下面的重试逻辑永远不会执行（一次网络抖动就会直接判定整集下载失败）
          if (!res?.success || err) {
            if (res?.info.statusCode) result.statusCode = res.info.statusCode;
            if (err) {
              console.log('\n');
              logger.error(t('download.status.tsDownloadError', lang), info.index, err, res || '');
            }

            if (typeof info.success !== 'number') info.success = 0;
            else info.success--;

            if (info.success >= -3) {
              logger.warn(t('download.status.retryTimes', lang, { times: info.success }), info.index, info.uri);
              setTimeout(() => runTask([info]), 1000);
              return;
            }
          }

          if (!err && res?.success) {
            info.tsSize = res.info.tsSize;
            info.startTime = taskStartTime; // res.timeCost;
            info.timeCost = Date.now() - taskStartTime;
            info.success = 1;
            stats.tsSuccess++;
            stats.durationDownloaded += info.duration;
            // 增量累加，不再每次扫描全部分片
            downloadedSize += res.info.tsSize || 0;
            speedWindow.add(res.info.tsSize || 0);
            stats.speed = speedWindow.speed();
          } else {
            stats.tsFailed++;
          }

          const finished = stats.tsFailed + stats.tsSuccess;
          const timeCost = Date.now() - startTime;

          stats.downloadedSize = downloadedSize;
          stats.avgSpeed = (stats.downloadedSize / timeCost) * 1000;
          stats.avgSpeedDesc = `${formatByteSize(stats.avgSpeed)}/s`;
          // 如果当前速度小于平均速度，则更新为平均速度
          if (stats.speed < stats.avgSpeed) stats.speed = stats.avgSpeed;
          stats.speedDesc = `${formatByteSize(stats.speed)}/s`;
          stats.progress = Math.floor((finished / m3u8Info.tsCount) * 100);

          if (stats.durationDownloaded) {
            stats.remainingTime = (timeCost / stats.durationDownloaded) * (m3u8Info.duration - stats.durationDownloaded);
            if (stats.speed > stats.avgSpeed) stats.remainingTime = stats.remainingTime * (stats.avgSpeed / stats.speed);
            stats.remainingTime = Math.ceil(stats.remainingTime);
            stats.size = Math.round(stats.downloadedSize * (stats.duration / stats.durationDownloaded));
          }

          if (options.showProgress) {
            const processBar = '='.repeat(Math.floor(stats.progress * 0.2)).padEnd(20, '-');
            logger.logInline(
              `${stats.progress}% [${greenBright(processBar)}] ${cyan(finished)} ${green(`${stats.durationDownloaded.toFixed(2)}sec`)} ${blueBright(formatByteSize(stats.downloadedSize))} ${yellowBright(formatTimeCost(startTime))} ${magentaBright(stats.speedDesc)} ${
                finished === m3u8Info.tsCount
                  ? '\n'
                  : stats.remainingTime
                    ? `${cyan(formatTimeCost(Date.now() - stats.remainingTime))}`
                    : ''
              }`
            );
          }

          // onProgress 返回 false 表示上层要求停止（服务端暂停/删除任务）
          const keepGoing = options.onProgress ? options.onProgress(finished, m3u8Info.tsCount, info, stats) : true;
          if (keepGoing === false) {
            abort();
            return;
          }

          if (finished === m3u8Info.tsCount) {
            // pool.close();
            barrier.open();
          }

          if (options.play && finished === playStart) localPlay(m3u8Info);
        });
      }
    };
    if (options.showProgress) {
      console.info(
        `\n${t('download.status.totalSegments', lang, { count: cyan(m3u8Info.tsCount), duration: green(`${m3u8Info.duration}sec`) })}.`,
        t('download.status.parallelJobs', lang, { count: magenta(options.threadNum) })
      );
    }

    result.stats = stats;
    // 记录视频基本信息到缓存目录 info.json 文件中
    const infoPath = resolve(dirname(m3u8Info.data[0].tsOut), 'info.json');
    if (!existsSync(infoPath)) {
      // info.json 用于排障，禁止落盘结构化 Cookie 明文
      const { cookies: _cookies, ...persistedOptions } = options;
      writeFileSync(infoPath, JSON.stringify(Object.assign({ url }, persistedOptions), null, 2));
    }

    if (options.onInited) options.onInited(stats, m3u8Info, workPoll);
    runTask(m3u8Info.data);

    await barrier.wait();
    workPoll.close();
    unregisterCancel();

    // 用户暂停/删除：保留已下载分片供续传，不做合并，结果标记 paused
    // 让服务端能区分「暂停」与「失败」
    if (aborted) {
      result.paused = true;
      result.filepath = '';
      result.stats = stats;
      return processMediaLibrary(result, options);
    }

    const partial = stats.tsFailed > 0;
    const failedRatio = stats.tsFailed / (stats.tsCount || 1);
    // 默认必须全部分片成功；仅显式设置阈值且失败率未超阈值时才合并已有分片
    const allowPartial = partial && failedRatio <= (options.maxFailedRatio ?? 0);
    if (partial) {
      result.filepath = '';
      result.errmsg = t('download.status.segmentsFailed', lang, { count: stats.tsFailed });
      logger.warn(result.errmsg);
    }

    if (options.convert !== false && stats.tsSuccess > 0 && (!partial || allowPartial)) {
      stats.errmsg = t('download.status.mergingVideo', lang);
      if (options.onProgress) options.onProgress(stats.tsCount, m3u8Info.tsCount, null, stats);
      let mergeOptions = options;
      if (partial) {
        let filename = options.filename.replace(VIDEO_EXT_RE, '.partial$&');
        const partialPath = resolveWithin(options.saveDir, filename);
        const possibleOutputs = [partialPath, partialPath.replace(VIDEO_EXT_RE, '.ts'), partialPath.replace(VIDEO_EXT_RE, '.mp4')];
        if (possibleOutputs.some(existsSync)) {
          filename = options.filename.replace(VIDEO_EXT_RE, `.${randomUUID()}.partial$&`);
        }
        mergeOptions = { ...options, filename };
      }
      const mergeInfo = partial
        ? { ...m3u8Info, data: m3u8Info.data.filter(info => info.success === 1), tsCount: stats.tsSuccess }
        : m3u8Info;
      result.filepath = await m3u8Convert(mergeOptions, mergeInfo);

      if (result.filepath && existsSync(result.filepath)) {
        stats.size = statSync(result.filepath).size;
        if (partial) {
          result.errmsg = t('download.status.partialVideoSaved', lang, { count: stats.tsFailed });
          logger.warn(result.errmsg);
        }
        // 部分合并时保留缓存，重试只补下失败分片
        if (options.delCache && !partial) rmrfAsync(dirname(m3u8Info.data[0].tsOut));
      } else {
        const mergeError = t('download.status.mergeFailed', lang);
        result.errmsg = partial ? `${result.errmsg} ${mergeError}` : mergeError;
      }
    }

    await mergeSelectedAudio(result, options, lang);
    if (!result.errmsg) await processSubtitle(result, options);

    stats.errmsg = result.errmsg;
    stats.warnings = result.warnings;
    if (options.onProgress) options.onProgress(stats.tsCount, m3u8Info.tsCount, null, stats);
  }

  logger.debug('Done!', url, result.m3u8Info);
  return processMediaLibrary(result, options);
}

/**
 * 当前正在运行的 m3u8 下载的取消器集合，按 url 索引。
 *
 * 同一 URL 可能并发存在多个实例（如 SDK 并发调用或暂停后立即恢复），
 * 用 Set 保存并各自注销，避免旧实例结束时误删新实例的取消器。
 */
const activeCancels = new Map<string, Set<() => void>>();

export function m3u8DLStop(url: string, wp = workPollPublic) {
  const liveCount = stopLiveDownload(url);
  // 先触发取消，让 barrier 立刻释放、后续分片不再提交
  const cancels = activeCancels.get(url);
  if (cancels) {
    for (const cancel of [...cancels]) cancel();
  }
  if (!wp?.removeTask) return liveCount;
  const count = wp.removeTask(task => task.url === url);
  // 进行中的任务，最多允许继续下载 10s。
  // unref：这个定时器只用于清理，不该阻止进程退出（SDK 作为库被引入时尤其重要）
  if (count === 0 && wp !== workPollPublic) setTimeout(() => wp.close(), 10_000).unref();
  return count + liveCount;
}
