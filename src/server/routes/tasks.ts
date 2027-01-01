import { promises as fsPromises } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { cyan, gray, red } from 'console-log-colors';
import type { Express } from 'express';
import { resolveRequestHeaders } from '../../lib/credentials.js';
import { applyEpisodeNumbering } from '../../lib/episode-numbering.js';
import { t } from '../../lib/i18n.js';
import { m3u8DLStop } from '../../lib/m3u8-download.js';
import { isWithinRoot } from '../../lib/safe-path.js';
import { checkFileExists, logger } from '../../lib/utils.js';
import type { DownloadSubmitResult } from '../../types/contract.js';
import type { M3u8DLOptions } from '../../types/m3u8.js';
import { VideoParser } from '../../video-parser/index.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';
import type { CredentialsManager } from '../credentials-manager.js';
import { type CacheItem, sanitizeTaskItem, type TaskStore } from '../task-store.js';

export interface TaskRouterOptions {
  cfg: ServerRuntimeConfig;
  taskStore: TaskStore;
  credentialsManager: CredentialsManager;
  startDownload: (url: string, options?: M3u8DLOptions) => Promise<void>;
  startNextPending: () => void;
  wsSend: (type?: string, data?: unknown) => void;
}

/** 下载任务与队列：列表、队列状态、清队列、下载、暂停、恢复、删除、重命名 */
export function registerTaskRouters(app: Express, deps: TaskRouterOptions) {
  const { cfg, taskStore, credentialsManager, startDownload, startNextPending, wsSend } = deps;
  const items = taskStore.items;

  // API to get all download progress
  app.get('/api/tasks', (_req, res) => {
    res.json({ code: 0, data: Object.fromEntries(taskStore.cloneForClient()) });
  });

  // API to get queue status
  app.get('/api/queue/status', (_req, res) => {
    const pendingTasks = Array.from(items.entries()).filter(([_, item]) => item.status === 'pending');
    const activeTasks = Array.from(items.entries()).filter(([_, item]) => item.status === 'resume');

    res.json({
      code: 0,
      data: {
        queueLength: pendingTasks.length,
        activeDownloads: activeTasks.map(([url]) => url),
        maxConcurrent: cfg.webOptions.maxDownloads,
      },
    });
  });

  // API to clear queue
  app.post('/api/queue/clear', (req, res) => {
    let count = 0;
    for (const [url, item] of items.entries()) {
      if (item.status === 'pending') {
        items.delete(url);
        count++;
      }
    }

    if (count) {
      taskStore.save(true);
      wsSend('tasks');
    }
    const lang = getLangFromRequest(req);
    res.json({ message: t('api.success.queueCleared', lang, { count }), code: 0 });
  });

  // API to update task priority
  // app.post('/api/priority', (req, res) => {
  //   const { url, priority } = req.body;
  //   const item = items.get(url);
  //   if (!item) {
  //     res.json({ message: '任务不存在', code: 1 });
  //     return;
  //   }
  //
  //   item.options.priority = priority;
  //   taskStore.save();
  //   res.json({ message: '已更新任务优先级', code: 0 });
  // });

  // API to start m3u8 download
  app.post('/api/download', async (req, res) => {
    const { list = [] } = req.body;
    const lang = getLangFromRequest(req);

    try {
      let duplicateCount = 0;
      let startedCount = 0;
      let failedCount = 0;
      let firstError = '';
      /** 逐项结果：让前端能精确知道哪几条失败、为什么失败，从而只重试失败项 */
      const results: DownloadSubmitResult[] = [];
      /** 展开后的待启动任务，保留与提交项的归属关系 */
      const prepared: Array<{ entry: DownloadSubmitResult; tasks: Array<{ url: string; options: M3u8DLOptions }> }> = [];
      // 与 CLI 批量下载（m3u8-batch-download.ts）保持一致：集号在整个提交列表内连续递增
      let episodeOffset = 0;

      for (const item of list) {
        const { url, ...options } = item;
        if (!url) continue;

        const entry: DownloadSubmitResult = { url, ok: false };
        results.push(entry);

        try {
          // 列表展开（分 P / 收藏夹 / 稍后再看）同样需要登录态：按账号或域名解析最终请求头
          const { account, warnings: accountWarnings } = credentialsManager.resolveWithWarnings(options.accountId, url);
          if (accountWarnings.length) entry.warnings = accountWarnings;
          const headers = resolveRequestHeaders({
            url,
            taskHeaders: options.headers,
            defaultHeaders: cfg.dlOptions.headers,
            cookies: account?.cookies,
          });
          const sources = await VideoParser.expand(url, headers, options.bilibiliPages);
          const tasks: Array<{ url: string; options: M3u8DLOptions }> = [];
          for (const source of sources) {
            const taskOptions = applyEpisodeNumbering(options, {
              totalUrls: list.length,
              totalSources: sources.length,
              offset: episodeOffset,
            });
            tasks.push({ url: source.url, options: taskOptions });
            episodeOffset++;
          }
          entry.count = tasks.length;
          prepared.push({ entry, tasks });
        } catch (error) {
          failedCount++;
          entry.error = (error as Error)?.message || String(error);
          firstError ||= entry.error;
        }
      }

      const expandFailedCount = failedCount;

      // 检查并统计重复的 URL，但仍允许下载
      const startTasks = prepared.flatMap(({ entry, tasks }) =>
        tasks.map(task => {
          if (items.has(task.url)) {
            duplicateCount++;
            entry.duplicate = true;
          } else {
            startedCount++;
          }
          // 必须等待任务写入 dlCache 后再广播，否则前端收不到新任务
          return { entry, promise: startDownload(task.url, task.options) };
        })
      );

      // 使用 allSettled：部分失败时仍广播已入库任务，避免整批 500 导致前端回滚/丢状态
      const settled = await Promise.allSettled(startTasks.map(item => item.promise));
      const failedByEntry = new Map<DownloadSubmitResult, string[]>();

      settled.forEach((result, index) => {
        if (result.status !== 'rejected') return;
        const { entry } = startTasks[index];
        const reason = result.reason instanceof Error ? result.reason.message : String(result.reason || '');
        failedCount++;
        firstError ||= reason;
        failedByEntry.set(entry, [...(failedByEntry.get(entry) || []), reason]);
      });

      for (const { entry, tasks } of prepared) {
        const errors = failedByEntry.get(entry);
        if (!errors?.length) {
          entry.ok = true;
          continue;
        }
        // 只有部分任务启动成功时也标记为未完全成功：用户需要知道这一条里有任务没起来
        entry.ok = tasks.length > errors.length;
        entry.error = errors[0];
      }

      const totalCount = startTasks.length + expandFailedCount;
      if (failedCount === totalCount && totalCount > 0) {
        res.status(500).json({
          code: 1,
          message: `${t('api.error.downloadFailed', lang)}: ${firstError}`,
          failedCount,
          results,
        });
        return;
      }

      let message = '';
      if (duplicateCount > 0) {
        message = `${t('api.success.downloadStarted', lang, { count: startTasks.length })}，${t('api.error.duplicateDownload', lang, { count: duplicateCount })}`;
      } else {
        message = t('api.success.downloadStarted', lang, { count: startTasks.length });
      }
      if (failedCount > 0) {
        message = `${message}，${t('api.error.downloadFailed', lang)}: ${failedCount}`;
      }

      res.json({
        message,
        code: 0,
        duplicateCount,
        startedCount,
        failedCount,
        results,
      });
      wsSend('tasks');
    } catch (error) {
      res.status(500).json({
        code: 1,
        message: `${t('api.error.downloadFailed', lang)}: ${(error as Error).message || ''}`,
      });
    }
  });

  // API to pause download
  app.post('/api/pause', (req, res) => {
    const { urls, all = false } = req.body;
    const urlsToPause: string[] = all ? [...items.keys()] : urls;
    const list: CacheItem[] = [];

    for (const url of urlsToPause) {
      const item = items.get(url);
      if (['resume', 'pending'].includes(item?.status)) {
        m3u8DLStop(url, item.workPoll);
        item.status = item.tsSuccess > 0 && item.tsSuccess === item.tsCount ? 'done' : 'pause';
        list.push(sanitizeTaskItem(item, { redact: true }));
      }
    }

    if (list.length) {
      taskStore.save(true);
      wsSend('progress', list);
      startNextPending();
    }
    const lang = getLangFromRequest(req);
    res.json({ message: t('api.success.paused', lang, { count: list.length }), code: 0, count: list.length });
  });

  // API to resume download
  app.post('/api/resume', (req, res) => {
    const { urls, all = false } = req.body;
    const urlsToResume: string[] = all ? [...items.keys()] : urls;
    const list: CacheItem[] = [];

    for (const url of urlsToResume) {
      const item = items.get(url);
      if (['pause', 'error'].includes(item?.status)) {
        startDownload(url, item.options);
        list.push(sanitizeTaskItem(item, { redact: true }));
      } else console.log(item?.status, url);
    }

    if (list.length) {
      taskStore.save(true);
      wsSend('progress', list);
    }
    const lang = getLangFromRequest(req);
    res.json({
      message: list.length ? t('api.success.resumed', lang, { count: list.length }) : t('api.success.noResumableTasks', lang),
      code: 0,
      count: list.length,
    });
  });

  // API to delete download
  app.post('/api/delete', async (req, res) => {
    const { urls, deleteCache = false, deleteVideo = false } = req.body;
    const urlsToDelete = urls as string[];
    const list: string[] = [];
    const errors: string[] = [];

    for (const url of urlsToDelete) {
      const item = items.get(url);
      if (item) {
        logger.info('delete download task:', gray(url), cyan(item.status), cyan(item.localVideo), deleteCache, deleteVideo);
        m3u8DLStop(url, item.workPoll);
        items.delete(url);
        list.push(item.url);

        if (deleteCache) {
          try {
            const cacheDir = item.cacheDir;
            if (cacheDir && (await checkFileExists(cacheDir))) {
              await fsPromises.rm(cacheDir, { recursive: true, force: true });
              logger.info('删除缓存目录：', gray(cacheDir));
            }
          } catch (error) {
            const errorMsg = `删除缓存目录失败: ${(error as Error).message}`;
            logger.error(errorMsg, gray(item.cacheDir));
            errors.push(errorMsg);
          }
        }

        if (deleteVideo) {
          try {
            // 优先使用 item.localVideo（实际文件路径）
            if (item.localVideo) {
              const filepath = item.localVideo;
              if (await checkFileExists(filepath)) {
                try {
                  await fsPromises.rm(filepath, { recursive: true, force: true });
                  logger.info('删除文件：', gray(filepath));
                } catch (error) {
                  const errorMsg = `删除文件失败: ${filepath}, 错误: ${(error as Error).message}`;
                  logger.error(errorMsg);
                  errors.push(errorMsg);
                  // 如果直接删除失败，可能是文件被占用
                }
              }
            } else {
              // 如果 localVideo 不存在，尝试使用 dlOptions 构建路径（格式化后的参数更准确）
              const saveDir = item.dlOptions?.saveDir || item.options?.saveDir;
              const filename = item.dlOptions?.filename || item.options?.filename;

              if (saveDir && filename) {
                // 尝试多种可能的扩展名
                for (const ext of ['', '.ts', '.mp4']) {
                  const filepath = resolve(saveDir, filename + ext);
                  if (await checkFileExists(filepath)) {
                    try {
                      await fsPromises.rm(filepath, { recursive: true, force: true });
                      logger.info('删除文件：', gray(filepath));
                      break; // 找到并删除后退出循环
                    } catch (error) {
                      const errorMsg = `删除文件失败: ${filepath}, 错误: ${(error as Error).message}`;
                      logger.error(errorMsg);
                      errors.push(errorMsg);
                    }
                  }
                }
              } else {
                const errorMsg = `无法确定文件路径: saveDir=${saveDir}, filename=${filename}`;
                logger.warn(errorMsg, gray(url));
                errors.push(errorMsg);
              }
            }
          } catch (error) {
            const errorMsg = `删除视频文件时发生错误: ${(error as Error).message}`;
            logger.error(errorMsg, gray(url));
            errors.push(errorMsg);
          }
        }
      }
    }

    if (list.length) {
      wsSend('delete', list);
      taskStore.save(true);
      startNextPending();
    }
    const lang = getLangFromRequest(req);
    const message = errors.length
      ? `${t('api.success.deleted', lang, { count: list.length })}，但有 ${errors.length} 个错误: ${errors.join('; ')}`
      : t('api.success.deleted', lang, { count: list.length });
    res.json({ message, code: errors.length > 0 ? 1 : 0, count: list.length, errors: errors.length > 0 ? errors : undefined });
  });

  // API to rename download file
  app.post('/api/rename', async (req, res) => {
    const { url, newFilename } = req.body;
    const lang = getLangFromRequest(req);

    if (!url || !newFilename) {
      res.json({ code: 1001, message: t('api.error.invalidParams', lang) });
      return;
    }

    // 检查新文件名是否包含非法字符
    const invalidChars = /[<>:"/\\|?*]/;
    if (invalidChars.test(newFilename)) {
      res.json({ code: 1004, message: t('api.error.invalidFilename', lang) });
      return;
    }

    const item = items.get(url);
    if (!item) {
      res.json({ code: 1002, message: t('api.error.taskNotFound', lang) });
      return;
    }

    await taskStore.checkItemStatus(item);

    // 只允许重命名已完成且状态正常的任务
    if (item.status !== 'done' || item.errmsg) {
      logger.error('rename failed:', item.status, red(item.errmsg), gray(url));
      res.json({ code: 1003, message: t('api.error.onlyRenameCompleted', lang) });
      return;
    }

    try {
      const oldPath = item.localVideo;
      const oldDir = dirname(oldPath);
      // 必须用 extname 取扩展名：文件名可能不带点（如 type=file 且用户未填扩展名），
      // 用 split('.').pop() 会把整条路径当成扩展名，拼出非法的新路径导致 rename 报 ENOENT
      const oldExt = extname(oldPath);
      const newExt = extname(newFilename);
      const newFilenameBase = newExt ? basename(newFilename, newExt) : newFilename;

      if (!newFilenameBase.trim() || newFilenameBase === '.' || newFilenameBase === '..') {
        res.json({ code: 1004, message: t('api.error.invalidFilename', lang) });
        return;
      }

      // 优先保留原文件的实际扩展名；原文件无扩展名时沿用用户输入里的扩展名
      const newPath = resolve(oldDir, `${newFilenameBase}${oldExt || newExt}`);

      // 重命名只能发生在原文件所在目录内：`..`、绝对路径等必须拒绝，
      // 否则可以把任意文件挪到别处（配合 file:// 源即可越权写）
      if (!isWithinRoot(oldDir, newPath)) {
        logger.error('rename denied, target escapes source directory:', newFilename);
        res.json({ code: 1004, message: t('api.error.invalidFilename', lang) });
        return;
      }

      // 新旧文件名一致时无需 rename（否则会被当成“文件已存在”而失败）
      if (newPath !== oldPath) {
        // 检查新文件名是否已存在
        if (await checkFileExists(newPath)) {
          res.json({ code: 1007, message: t('api.error.fileExists', lang) });
          return;
        }

        // 重命名文件
        await fsPromises.rename(oldPath, newPath);
        logger.debug('重命名文件：', gray(oldPath), '->', cyan(newPath));

        // 更新任务信息。dlOptions 是删除/续传时重建文件路径的优先来源，必须同步，
        // 否则 localVideo 失效后会按旧文件名去找文件
        item.localVideo = newPath;
        item.options.filename = item.filename = basename(newPath);
        if (item.dlOptions) item.dlOptions.filename = item.filename;

        items.set(url, item);
        taskStore.save(true);
        wsSend('progress', url);
      }

      res.json({ message: t('api.success.renamed', lang), code: 0 });
    } catch (error) {
      logger.error('重命名失败:', error);
      res.json({ code: 1006, message: t('api.error.renameFailed', lang, { error: (error as Error).message }) });
    }
  });
}
