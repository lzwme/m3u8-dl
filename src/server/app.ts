import { promises as fsPromises } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { getUrlParams } from '@lzwme/fe-utils';
import { green } from 'console-log-colors';
import type { Express, NextFunction, Request, Response } from 'express';
import type { WebSocket, WebSocketServer } from 'ws';
import { getLang, normalizeLang, t } from '../lib/i18n.js';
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
  const queryLang = normalizeLang(req.query?.lang as string);
  if (queryLang) return queryLang;

  // Try to get lang from body
  const bodyLang = normalizeLang((req.body as { lang?: string })?.lang);
  if (bodyLang) return bodyLang;

  // Try to get lang from Accept-Language header (q-weighted order as sent by the client)
  const acceptLanguage = req.headers['accept-language'];
  if (acceptLanguage) {
    for (const candidate of acceptLanguage.split(',')) {
      const lang = normalizeLang(candidate.split(';')[0]);
      if (lang) return lang;
    }
  }

  // Fallback to default
  return getLang();
}

export interface CreateServerAppOptions {
  port: number;
  /**
   * 监听地址。
   *
   * 默认 `127.0.0.1`：未设置 token 时服务不鉴权，绑定所有网卡等于把下载器和
   * 文件系统暴露给同网段。需要局域网访问时显式设置 DS_HOST=0.0.0.0。
   */
  host?: string;
  /** 已哈希的登录 token，空串表示不鉴权 */
  token?: string;
  serverInfo: ServerInfo;
  /** 触发节流的缓存文件存在性校验 */
  checkDLFiles: () => void;
  /** 新 WebSocket 连接时下发的任务快照 */
  getTasks: () => Record<string, unknown>;
}

export interface ServerHandle {
  app: Express;
  /** 当前 WebSocketServer；rebind 后指向新实例 */
  getWss(): WebSocketServer;
  /** 当前实际监听端口（传入端口 0 时为系统分配值） */
  getPort(): number;
  /**
   * 重新绑定监听地址/端口（WebUI 切换「局域网访问」后调用）。
   *
   * Express app 与全部路由保持不变，只替换底层 HTTP server 与 WS 挂载点，
   * 因此重启期间不会丢失路由或中间件状态。
   */
  rebind(host: string, port: number): Promise<number>;
  /** 关闭当前 WSS 客户端与底层 HTTP 监听（用于优雅停机与测试清理） */
  close(): Promise<void>;
}

/** 启动 HTTP 监听。rebind 复用同一份逻辑。 */
function listen(
  app: Express,
  host: string,
  port: number,
  onBound: (port: number) => void
): Promise<{ server: import('node:http').Server; port: number }> {
  return new Promise((resolvePromise, reject) => {
    const onError = (error: Error) => {
      try {
        server.close();
      } catch {
        // 未成功 listen 时 close 可能抛 ERR_SERVER_NOT_RUNNING，忽略
      }
      reject(error);
    };
    // Express app.listen 会把该回调注册成 'error' 监听器：出错时会带着 error 调用它，
    // 因此必须检查回调参数，否则 EADDRINUSE 会被当成绑定成功。
    const server = app.listen(port, host, (listenError?: Error) => {
      server.off('error', onError);
      if (listenError) {
        onError(listenError);
        return;
      }
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      onBound(actualPort);
      resolvePromise({ server, port: actualPort });
    });
    server.once('error', onError);
  });
}

/**
 * 装配 Express 与 WebSocket 服务。
 *
 * 中间件顺序敏感：SPA 重写 → json → 静态资源 → CORS/鉴权 → 路由（由调用方随后注册）。
 */
export async function createServerApp(options: CreateServerAppOptions): Promise<ServerHandle> {
  const { default: express } = await import('express');
  const { WebSocketServer } = await import('ws');
  const app = express();
  let host = options.host || '127.0.0.1';

  const onBoundFor = (bindHost: string) => (port: number) => {
    options.serverInfo.accessUrls = bindHost === '127.0.0.1' || bindHost === 'localhost' ? [] : getLocalAccessUrls(port);
    logger.info(`Server running on http://${bindHost}:${green(port)}`);
    if (!options.token && bindHost !== '127.0.0.1' && bindHost !== 'localhost') {
      logger.warn('[安全提示] 服务已监听所有网卡且未设置 token，任何能访问该端口的人都可以下载与读写文件。建议设置 DS_SECRET。');
    }
  };

  const initial = await listen(app, host, options.port, onBoundFor(host));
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

  // 批量提交大量 URL（含自定义 headers）时默认 100kb 会触发 PayloadTooLargeError
  app.use(express.json({ limit: '20mb' }));
  // body-parser 超限默认输出 HTML 错误页，前端 request.ts 直接 response.json() 会解析失败
  app.use((err: Error & { type?: string }, req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ code: 1, message: t('api.error.payloadTooLarge', getLangFromRequest(req)) });
      return;
    }
    next(err);
  });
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

  const onConnection = (ws: WebSocket, req: import('node:http').IncomingMessage) => {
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
  };

  const attachWss = (server: import('node:http').Server): WebSocketServer => {
    // 显式标注类型：动态 import('ws') 推导出的泛型参数可能与顶层 import type 的 @types/ws 实例不同
    const instance = new WebSocketServer({ server }) as unknown as WebSocketServer;
    instance.on('connection', onConnection);
    instance.on('close', () => logger.info('WebSocket server closed'));
    instance.on('error', err => logger.error('WebSocket server error:', err));
    return instance;
  };

  let currentServer = initial.server;
  let currentPort = initial.port;
  let wss: WebSocketServer = attachWss(currentServer);
  let rebindChain: Promise<void> = Promise.resolve();

  const closeWss = (instance: WebSocketServer) => {
    try {
      for (const client of instance.clients) client.terminate();
      instance.close();
    } catch (error) {
      logger.warn('WebSocket close failed:', (error as Error)?.message || error);
    }
  };

  const closeServer = (serverToClose: import('node:http').Server) => {
    try {
      // close() 立即停止监听并释放端口，不必等所有活跃 HTTP 流结束才绑定新监听
      serverToClose.close(() => {});
      serverToClose.closeIdleConnections?.();
    } catch {
      // 已关闭时忽略
    }
  };

  const doRebind = async (nextHost: string, nextPort: number): Promise<number> => {
    if (nextHost === host && nextPort === currentPort) return currentPort;

    const previousHost = host;
    const previousPort = currentPort;
    const oldServer = currentServer;
    const oldWss = wss;

    closeWss(oldWss);
    closeServer(oldServer);

    try {
      host = nextHost;
      const bound = await listen(app, nextHost, nextPort, onBoundFor(nextHost));
      currentServer = bound.server;
      currentPort = bound.port;
      wss = attachWss(currentServer);
    } catch (error) {
      // 新地址绑定失败时恢复旧监听，避免服务彻底离线
      logger.error(`绑定监听地址失败，回滚到 ${previousHost}:${previousPort}:`, (error as Error)?.message || error);
      const restored = await listen(app, previousHost, previousPort, onBoundFor(previousHost));
      host = previousHost;
      currentServer = restored.server;
      currentPort = restored.port;
      wss = attachWss(currentServer);
      throw error;
    }

    // 旧监听器上残留的连接只挂在 oldServer 上，不影响新 server，最后统一清掉
    try {
      oldServer.closeAllConnections?.();
    } catch {
      // 忽略清理失败
    }

    logger.info(`监听地址已从 ${previousHost}:${previousPort} 切换为 ${host}:${currentPort}`);
    return currentPort;
  };

  const rebind = (nextHost: string, nextPort: number): Promise<number> => {
    const result = rebindChain.then(
      () => doRebind(nextHost, nextPort),
      () => doRebind(nextHost, nextPort)
    );
    rebindChain = result.then(
      () => {},
      () => {}
    );
    return result;
  };

  const close = async (): Promise<void> => {
    const closingServer = currentServer;
    closeWss(wss);
    await new Promise<void>(resolvePromise => {
      try {
        closingServer.close(() => resolvePromise());
        closingServer.closeAllConnections?.();
      } catch {
        resolvePromise();
      }
    });
  };

  return { app, getWss: () => wss, getPort: () => currentPort, rebind, close };
}
