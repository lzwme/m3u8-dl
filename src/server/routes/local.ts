import { randomUUID } from 'node:crypto';
import { promises as fsPromises } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { md5, rmrfAsync } from '@lzwme/fe-utils';
import { gray } from 'console-log-colors';
import type { Express } from 'express';
import { buildAdFilterStats, emptyAdFilterStats, filterAdSegments } from '../../lib/ad-filter.js';
import { type CookieEntry, resolveRequestHeaders } from '../../lib/credentials.js';
import { getM3u8Urls } from '../../lib/getM3u8Urls.js';
import { getLang, t } from '../../lib/i18n.js';
import { parseM3U8 } from '../../lib/parseM3u8.js';
import { resolveFileWithinRoots } from '../../lib/safe-serve.js';
import { logger } from '../../lib/utils.js';
import type { AdFilterStats } from '../../types/contract.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';
import type { CredentialsManager } from '../credentials-manager.js';
import { createTtlCache } from './search.js';

/** 预检结果短时缓存（m3u8 直链可能过期，缓存 2 分钟） */
const previewCache = createTtlCache<AdFilterStats>(2 * 60 * 1000, 100);

/** 预检缓存键：Cookie 内容参与指纹，账号 Cookie 刷新后不会命中旧结果 */
export function buildAdPreviewCacheKey(
  targetUrl: string,
  quality: string | number,
  accountRef: string,
  headersText: string,
  cookies?: CookieEntry[]
): string {
  return JSON.stringify([targetUrl, quality, accountRef, headersText, md5(JSON.stringify(cookies || []))]);
}

export interface LocalRouterOptions {
  cfg: ServerRuntimeConfig;
  credentialsManager: CredentialsManager;
  options: {
    cacheDir: string;
    /**
     * @deprecated 文件访问始终受限，此字段已不参与判定，仅为兼容调用方而保留。
     */
    limitFileAccess?: boolean;
  };
}

/** 边下边播的本地文件服务与网页嗅探 */
export function registerLocalRouters(app: Express, deps: LocalRouterOptions) {
  const { cfg, credentialsManager, options } = deps;

  app.get(/^\/localplay\/(.*)$/, async (req, res) => {
    // Express 已对路由参数做过一次 decodeURIComponent，直接传入，切勿重复解码
    const rawPath = req.params[0];
    const allowedDirs = [options.cacheDir, cfg.dlOptions.saveDir].filter(Boolean) as string[];

    // 默认即限制在 cacheDir / saveDir 内。原先 `limitFileAccess` 默认关闭，
    // 导致任意路径都能读，这里不再提供「全开」的隐式回退。
    const located = await resolveFileWithinRoots(rawPath, allowedDirs);

    if (!located) {
      logger.error('[Localplay] Access denied:', rawPath);
      const lang = getLangFromRequest(req);
      res.status(403).send({ message: t('api.error.accessDenied', lang), code: 403 });
      return;
    }

    const { filepath, ext } = located;

    // 能走到这里说明文件已在允许根目录内且 realpath 校验通过
    const stats = await fsPromises.stat(filepath);
    const headers = new Headers({
      'Last-Modified': stats.mtime.toUTCString(),
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Credentials': 'true',
      'Content-Length': String(stats.size),
      'Content-Type':
        ext === 'ts' ? 'video/mp2t' : ext === 'm3u8' ? 'application/vnd.apple.mpegurl' : ext === 'mp4' ? 'video/mp4' : 'text/plain',
    });
    res.setHeaders(headers);

    if (ext === 'm3u8' || ('ts' === ext && stats.size < 1024 * 1024 * 3)) {
      const data = await fsPromises.readFile(filepath);
      res.send(data);
      logger.debug('[Localplay]file sent:', gray(filepath), 'Size:', stats.size, 'bytes');
    } else {
      res.sendFile(filepath);
    }
    return;
  });

  app.post('/api/getM3u8Urls', (req, res) => {
    const { url, headers, subUrlRegex, accountId } = req.body;
    const lang = getLangFromRequest(req);

    if (!url) {
      res.json({ code: 1001, message: t('api.error.invalidUrl', lang) });
    } else {
      // 账号 Cookie < 默认请求头 < 任务请求头；任务显式提供（含空串）时以任务为准
      const { account, warnings } = credentialsManager.resolveWithWarnings(accountId, url);
      const mergedHeaders = resolveRequestHeaders({
        url,
        taskHeaders: headers,
        defaultHeaders: cfg.dlOptions.headers,
        cookies: account?.cookies,
      });
      getM3u8Urls({ url, headers: mergedHeaders, subUrlRegex })
        .then(d => res.json({ code: 0, data: Array.from(d), ...(warnings.length ? { warnings } : {}) }))
        .catch(err => res.json({ code: 401, message: (err as Error).message, ...(warnings.length ? { warnings } : {}) }));
    }
  });

  /**
   * 下载前广告预检：只解析播放列表并做静态识别，不下载任何分片。
   * 账号 Cookie 仅用于解析与页面抓取，不注入媒体直链。
   */
  app.post('/api/ads/preview', async (req, res) => {
    const lang = getLangFromRequest(req);
    const { url, headers: taskHeaders, accountId, quality } = req.body || {};
    if (!url || !/^https?:\/\//i.test(String(url))) {
      res.json({ code: 1001, message: t('api.error.invalidUrl', lang) });
      return;
    }

    const targetUrl = String(url);
    const accountRef = accountId ? String(accountId) : undefined;
    const headersText = typeof taskHeaders === 'string' ? taskHeaders : undefined;
    const qualityOption = typeof quality === 'string' || typeof quality === 'number' ? quality : 'best';
    const { account, warnings } = credentialsManager.resolveWithWarnings(accountRef, targetUrl);
    const mergedHeaders = resolveRequestHeaders({
      url: targetUrl,
      taskHeaders: headersText,
      defaultHeaders: cfg.dlOptions.headers,
      cookies: account?.cookies,
    });
    // 临时目录仅用于 parseM3U8 生成 tsOut 路径及 fMP4 初始化段暂存，结束后清理
    const tempDir = join(tmpdir(), 'm3u8-dl-ad-preview', randomUUID());
    const cacheKey = buildAdPreviewCacheKey(targetUrl, qualityOption, accountRef || '', headersText || '', account?.cookies);

    try {
      const data = await previewCache(cacheKey, async () => {
        const info = await parseM3U8(targetUrl, tempDir, mergedHeaders, {
          quality: qualityOption,
          lang: getLang(lang),
        });
        if (info.manifest?.endList !== true) return emptyAdFilterStats(info.data, 'skipped-not-vod');
        if (info.audioTrack || info.subtitle) return emptyAdFilterStats(info.data, 'skipped-external-tracks');
        return buildAdFilterStats(info.data, filterAdSegments(info.data));
      });
      res.json({ code: 0, data, ...(warnings.length ? { warnings } : {}) });
    } catch (error) {
      logger.warn('[ads:preview]', targetUrl, (error as Error)?.message);
      res.status(400).json({
        code: 1,
        message: (error as Error)?.message || t('download.status.parseFailed', lang),
        ...(warnings.length ? { warnings } : {}),
      });
    } finally {
      await rmrfAsync(tempDir).catch((): void => void 0);
    }
  });
}
