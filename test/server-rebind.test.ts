import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import WebSocket from 'ws';
import { createServerApp } from '../src/server/app';
import { registerBaseRouters } from '../src/server/routes/base';

/**
 * rebind 回归测试：
 * 1. `/api/host` 不能在请求内 await 旧监听关闭而死锁，必须先返回响应再后台切换；
 * 2. Express app.listen 在 EADDRINUSE 时会以回调传 error，不能误判为成功；
 * 3. 新地址绑定失败必须回滚恢复旧监听，不能留下一个完全离线的服务。
 */
describe('server rebind', () => {
  it('存在 WS 客户端时 POST /api/host 仍能立即返回并完成后台切换', async () => {
    const h = await createServerApp({
      port: 0,
      host: '127.0.0.1',
      token: '',
      serverInfo: { version: '1', ariang: false, accessUrls: [] },
      checkDLFiles: () => {},
      getTasks: () => ({}),
    });
    try {
      h.app.get('/healthcheck', (_req, res) => res.json({ code: 0 }));

      const initialPort = await h.rebind('127.0.0.1', 0);
      let currentPort = initialPort;
      registerBaseRouters(h.app, {
        cfg: { dlOptions: {}, webOptions: {} } as never,
        saveConfig: async () => {},
        getHost: () => '127.0.0.1',
        getPort: () => currentPort,
        rebindHost: async host => {
          currentPort = await h.rebind(host, 0);
          return currentPort;
        },
      });

      const ws = new WebSocket(`ws://127.0.0.1:${initialPort}`);
      await new Promise<void>(resolve => ws.once('open', () => resolve()));

      const res = await fetch(`http://127.0.0.1:${initialPort}/api/host`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ host: '0.0.0.0' }),
        signal: AbortSignal.timeout(3000),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).code, 0);
      ws.terminate();

      // 等待后台 rebind 完成（轮询新端口上的健康检查）
      const start = Date.now();
      let switched = false;
      while (Date.now() - start < 3000) {
        if (currentPort !== initialPort) {
          try {
            const r = await fetch(`http://127.0.0.1:${currentPort}/healthcheck`);
            if (r.ok) {
              switched = true;
              break;
            }
          } catch {
            // 监听尚未就绪，稍后重试
          }
        }
        await new Promise(r => setTimeout(r, 30));
      }
      assert.equal(switched, true, '后台 rebind 未在预期时间内完成');
    } finally {
      await h.close();
    }
  });

  it('目标端口被占用时 rebind 拒绝并回滚恢复旧监听', async () => {
    const h = await createServerApp({
      port: 0,
      host: '127.0.0.1',
      token: '',
      serverInfo: { version: '1', ariang: false, accessUrls: [] },
      checkDLFiles: () => {},
      getTasks: () => ({}),
    });
    const blocker = http.createServer().listen(0, '127.0.0.1');
    await new Promise<void>(resolve => blocker.once('listening', () => resolve()));
    try {
      h.app.get('/ping', (_req, res) => res.json({ ok: true }));
      const blockerPort = (blocker.address() as { port: number }).port;
      const oldPort = await h.rebind('127.0.0.1', 0);

      await assert.rejects(h.rebind('127.0.0.1', blockerPort), (err: NodeJS.ErrnoException) => err.code === 'EADDRINUSE');

      const r = await fetch(`http://127.0.0.1:${oldPort}/ping`);
      assert.equal(r.status, 200);
    } finally {
      blocker.closeAllConnections?.();
      await new Promise<void>(resolve => blocker.close(() => resolve()));
      await h.close();
    }
  });
});
