import { promises as fsPromises } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { getUrlParams } from '@lzwme/fe-utils';
import { green } from 'console-log-colors';
import type { Express, Request } from 'express';
import type { WebSocketServer } from 'ws';
import { getLang, LANG_CODES, t } from '../lib/i18n.js';
import { checkFileExists, logger } from '../lib/utils.js';
import type { ServerInfo } from '../types/contract.js';
import { allowAttempt, clearAttempts, clientKeyOf, isPublicPath, recordFailedAttempt, verifyToken } from './auth.js';

const rootDir = resolve(__dirname, '../..');

/** 返回其他设备可访问的本机地址；排除回环、链路本地与通配地址。 */
function getLocalAccessUrls(port: number) {
  const privatePattern = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  const addresses = new Set<string>();

  for (const interfaces of Object.values(networkInterfaces())) {
    for (const info of interfaces || []) {
      if (info.internal || info.family !== 'IPv4' || info.address.startsWith('169.254.') || info.address === '0.0.0.0') continue;
      addresses.add(info.address);
    }
  }

  return [...addresses]
    .sort((a, b) => Number(privatePattern.test(b)) - Number(privatePattern.test(a)) || a.localeCompare(b))
    .map(address => `http://${address}:${port}`);
}

export function getLangFromRequest(req: Request): string {
  // Try to get lang from query parameter
  const queryLang = req.query?.lang as string;
  if (queryLang && LANG_CODES.has(queryLang)) {
    return queryLang;
  }

  // Try to get lang from body
  const bodyLang = (req.body as { lang?: string })?.lang;
  if (bodyLang && LANG_CODES.has(bodyLang)) {
    return bodyLang;
  }

  // Try to get lang from Accept-Language header
  const acceptLanguage = req.headers['accept-language'];
  if (acceptLanguage) {
    const langCode = acceptLanguage.toLowerCase().split(',')[0].split('-')[0].trim();
    if (LANG_CODES.has(langCode)) {
      return langCode;
    }
  }

  // Fallback to default
  return getLang();
}

export interface CreateServerAppOptions {
  port: number;
  /** 已哈希的登录 token，空串表示不鉴权 */
  token?: string;
  serverInfo: ServerInfo;
  /** 触发节流的缓存文件存在性校验 */
  checkDLFiles: () => void;
  /** 新 WebSocket 连接时下发的任务快照 */
  getTasks: () => Record<string, unknown>;
}

/**
 * 装配 Express 与 WebSocket 服务。
 *
 * 中间件顺序敏感：SPA 重写 → json → 静态资源 → CORS/鉴权 → 路由（由调用方随后注册）。
 */
export async function createServerApp(options: CreateServerAppOptions): Promise<{ app: Express; wss: WebSocketServer }> {
  const { default: express } = await import('express');
  const { WebSocketServer } = await import('ws');
  const app = express();
  const server = app.listen(options.port, () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : options.port;
    options.serverInfo.accessUrls = getLocalAccessUrls(port);
    logger.info(`Server running on port ${green(port)}`);
  });
  const wss = new WebSocketServer({ server });
  const hasLocalCdnDir = await checkFileExists(resolve(rootDir, 'client/local/cdn'));

  app.use(async (req, res, next) => {
    // 处理 SPA 路由：根路径和 /page/* 路径都返回 index.html
    const isIndexPage = ['/', '/index.html'].includes(req.path) || req.path.startsWith('/page/');
    const isPlayPage = req.path.startsWith('/play.html');
    const isApi = req.path.startsWith('/api/');

    if (!isApi && (isIndexPage || isPlayPage)) {
      let htmlContent = await fsPromises.readFile(resolve(rootDir, `client/${isPlayPage ? 'play' : 'index'}.html`), 'utf-8');

      if (hasLocalCdnDir) {
        // 提取所有 zstatic.net 的 js 和 css 资源地址，若子路径存在于 local/cdn 目录下则替换为本地路径
        const zstaticRegex = /https:\/\/s4\.zstatic\.net\/ajax\/libs\/[^\s"'`<>]+\.(js|css)/g;
        const zstaticMatches = htmlContent.match(zstaticRegex);

        if (zstaticMatches) {
          for (const match of zstaticMatches) {
            const relativePath = match.split('libs/')[1];
            const localPath = resolve(rootDir, `client/local/cdn/${relativePath}`);
            if (await checkFileExists(localPath)) {
              htmlContent = htmlContent.replaceAll(match, `/local/cdn/${relativePath}`);
            }
          }

          htmlContent = htmlContent.replaceAll(/integrity="[^"]+"\n?/g, '');
        }
      }

      res.setHeader('content-type', 'text/html').send(htmlContent);
    } else {
      next();
    }
  });

  app.use(express.json());
  app.use(express.static(resolve(rootDir, 'client')));

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cache-Control', 'no-cache');

    if (req.method === 'OPTIONS') {
      res.status(200).end();
      return;
    }

    if (options.token && !isPublicPath(req.path)) {
      const clientKey = clientKeyOf(req);
      const provided = req.headers.authorization;
      if (!verifyToken(options.token, provided)) {
        // 只记录来源与路径，绝不打印 token 本身
        if (allowAttempt(clientKey)) {
          logger.warn('Unauthorized access:', clientKey, req.method, req.path);
          recordFailedAttempt(clientKey);
        } else {
          logger.warn('Too many unauthorized attempts:', clientKey, req.method, req.path);
          res.status(429).json({ message: t('api.error.tooManyRequests', getLangFromRequest(req)), code: 1008 });
          return;
        }
        res.status(401).json({ message: t('api.error.unauthorized', getLangFromRequest(req)), code: 1008 });
        return;
      }
      clearAttempts(clientKey);
    }

    next();
  });

  wss.on('connection', (ws, req) => {
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    logger.info('Client connected:', clientIp, req.url);

    if (options.token) {
      const token = getUrlParams(req.url).token;
      if (!verifyToken(options.token, token)) {
        logger.error('Unauthorized client:', req.socket.remoteAddress);
        ws.close(1008, 'Unauthorized');
        return;
      }
    }

    options.checkDLFiles();
    ws.send(JSON.stringify({ type: 'serverInfo', data: options.serverInfo }));
    ws.send(JSON.stringify({ type: 'tasks', data: options.getTasks() }));
  });
  wss.on('close', () => logger.info('WebSocket server closed'));
  wss.on('error', err => logger.error('WebSocket server error:', err));
  wss.on('listening', () => logger.info(`WebSocket server listening on port ${green(options.port)}`));

  return { app, wss: wss as never };
}
