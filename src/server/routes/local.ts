import { promises as fsPromises } from 'node:fs';
import { gray } from 'console-log-colors';
import type { Express } from 'express';
import { resolveRequestHeaders } from '../../lib/credentials.js';
import { getM3u8Urls } from '../../lib/getM3u8Urls.js';
import { t } from '../../lib/i18n.js';
import { resolveFileWithinRoots } from '../../lib/safe-serve.js';
import { logger } from '../../lib/utils.js';
import { getLangFromRequest } from '../app.js';
import type { ServerRuntimeConfig } from '../context.js';
import type { CredentialsManager } from '../credentials-manager.js';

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
}
