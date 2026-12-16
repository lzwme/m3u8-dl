import { promises as fsPromises } from 'node:fs';
import { extname, resolve } from 'node:path';
import { gray, red } from 'console-log-colors';
import type { Express } from 'express';
import { getM3u8Urls } from '../../lib/getM3u8Urls.js';
import { t } from '../../lib/i18n.js';
import { checkFileExists, logger, resolveHeaders } from '../../lib/utils.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';

export interface LocalRouterOptions {
  cfg: ServerRuntimeConfig;
  options: {
    cacheDir: string;
    limitFileAccess?: boolean;
  };
}

/** 边下边播的本地文件服务与网页嗅探 */
export function registerLocalRouters(app: Express, deps: LocalRouterOptions) {
  const { cfg, options } = deps;

  app.get(/^\/localplay\/(.*)$/, async (req, res) => {
    let filepath = decodeURIComponent(req.params[0]);

    if (filepath) {
      // 无扩展名时默认按 .m3u8 处理（原来用 split('.').pop()，无点时会把文件名本身当成扩展名，兜底分支永远不会命中）
      let ext = extname(filepath).slice(1).toLowerCase();
      if (!ext) {
        ext = 'm3u8';
        if (!(await checkFileExists(filepath))) filepath += '.m3u8';
      }

      const allowedDirs = [options.cacheDir, cfg.dlOptions.saveDir];

      if (!(await checkFileExists(filepath))) {
        for (const dir of allowedDirs) {
          const tpath = resolve(dir, filepath);
          if (await checkFileExists(tpath)) {
            filepath = tpath;
            break;
          }
        }
      } else {
        filepath = resolve(filepath);
        const isAllow = !options.limitFileAccess || allowedDirs.some(d => filepath.startsWith(resolve(d)));

        if (!isAllow) {
          logger.error('[Localplay] Access denied:', filepath);
          const lang = getLangFromRequest(req);
          res.send({ message: t('api.error.accessDenied', lang), code: 403 });
          return;
        }
      }

      if (await checkFileExists(filepath)) {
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
      }
    }

    logger.error('[Localplay]file not found:', red(filepath));
    const lang = getLangFromRequest(req);
    res.status(404).send({ message: t('api.error.notFound', lang), code: 404 });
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
