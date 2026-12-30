import { promises as fsPromises } from 'node:fs';
import { gray } from 'console-log-colors';
import type { Express } from 'express';
import { getM3u8Urls } from '../../lib/getM3u8Urls.js';
import { t } from '../../lib/i18n.js';
import { resolveFileWithinRoots } from '../../lib/safe-serve.js';
import { logger, resolveHeaders } from '../../lib/utils.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';

export interface LocalRouterOptions {
  cfg: ServerRuntimeConfig;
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
  const { cfg, options } = deps;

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
    const { url, headers, subUrlRegex } = req.body;
    const lang = getLangFromRequest(req);

    if (!url) {
      res.json({ code: 1001, message: t('api.error.invalidUrl', lang) });
    } else {
      // 任务显式提供的请求头（含空串）优先；未提供时回退到全局默认请求头
      const mergedHeaders = resolveHeaders(headers, cfg.dlOptions.headers);
      getM3u8Urls({ url, headers: mergedHeaders, subUrlRegex })
        .then(d => res.json({ code: 0, data: Array.from(d) }))
        .catch(err => res.json({ code: 401, message: (err as Error).message }));
    }
  });
}
