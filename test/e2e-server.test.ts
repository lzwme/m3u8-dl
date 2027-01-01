import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import WebSocket from 'ws';
import { hashToken } from '../src/server/auth';
import { DLServer } from '../src/server/download-server';

const TOKEN = 'e2e-secret-token';
const AUTH_TOKEN = hashToken(TOKEN);
const ACCOUNT_COOKIE_VALUE = 'weibo-leak-cookie-value';
const CONFIG_SECRET = 'e2e-webhook-secret-value';
const TASK_COOKIE_VALUE = 'task-header-leak-value';

interface WsMessage {
  type: string;
  data?: unknown;
}

/** 等待 WS 收到满足条件的消息 */
function waitForWsMessage(ws: WebSocket, queue: WsMessage[], predicate: (msg: WsMessage) => boolean, timeout = 4000) {
  return new Promise<WsMessage>((resolvePromise, rejectPromise) => {
    const found = queue.find(predicate);
    if (found) {
      resolvePromise(found);
      return;
    }
    const timer = setTimeout(() => {
      ws.off('message', handler);
      rejectPromise(new Error('等待 WS 消息超时'));
    }, timeout);
    const handler = (raw: WebSocket.RawData) => {
      const msg = JSON.parse(raw.toString()) as WsMessage;
      queue.push(msg);
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolvePromise(msg);
      }
    };
    ws.on('message', handler);
  });
}

describe('服务端端到端回归', () => {
  let server: DLServer;
  let baseUrl: string;
  let tmpDir: string;
  let ws: WebSocket | null = null;
  const wsMessages: WsMessage[] = [];
  const savedEnv = {
    proxyMode: process.env.DS_PROXY_MODE,
    siteRulesUrl: process.env.DS_SITE_RULES_URL,
  };

  const authHeaders = () => ({ authorization: AUTH_TOKEN, 'content-type': 'application/json' });

  async function api(path: string, init: RequestInit = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...authHeaders(), ...(init.headers || {}) },
    });
    return res;
  }

  before(async () => {
    process.env.DS_PROXY_MODE = 'disabled';
    process.env.DS_SITE_RULES_URL = 'off';
    tmpDir = await mkdtemp(join(tmpdir(), 'm3u8dl-e2e-'));
    server = new DLServer({ port: 0, host: '127.0.0.1', cacheDir: tmpDir, token: TOKEN });
    await server.ready;
    baseUrl = `http://127.0.0.1:${server.options.port}`;
  });

  after(async () => {
    ws?.terminate();
    await server?.close();
    if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
    if (savedEnv.proxyMode === undefined) delete process.env.DS_PROXY_MODE;
    else process.env.DS_PROXY_MODE = savedEnv.proxyMode;
    if (savedEnv.siteRulesUrl === undefined) delete process.env.DS_SITE_RULES_URL;
    else process.env.DS_SITE_RULES_URL = savedEnv.siteRulesUrl;
  });

  it('健康检查公开访问，受保护接口缺少 token 返回 401', async () => {
    const health = await fetch(`${baseUrl}/healthcheck`);
    assert.equal(health.status, 200);

    const unauthorized = await fetch(`${baseUrl}/api/tasks`);
    assert.equal(unauthorized.status, 401);

    const tasks = await api('/api/tasks');
    assert.equal(tasks.status, 200);
    assert.equal((await tasks.json()).code, 0);
  });

  it('WebSocket 鉴权：无 token 被 1008 拒绝，合法连接收到初始数据', async () => {
    const badWs = new WebSocket(`ws://127.0.0.1:${server.options.port}`);
    const closeCode = await new Promise<number>((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => rejectPromise(new Error('等待 WS 关闭超时')), 3000);
      badWs.once('close', code => {
        clearTimeout(timer);
        resolvePromise(code);
      });
    });
    assert.equal(closeCode, 1008);

    ws = new WebSocket(`ws://127.0.0.1:${server.options.port}/?token=${AUTH_TOKEN}`);
    ws.on('message', raw => wsMessages.push(JSON.parse(raw.toString()) as WsMessage));
    await new Promise<void>((resolvePromise, rejectPromise) => {
      ws!.once('open', () => resolvePromise());
      ws!.once('error', rejectPromise);
    });
    await waitForWsMessage(ws, wsMessages, msg => msg.type === 'serverInfo');
    await waitForWsMessage(ws, wsMessages, msg => msg.type === 'tasks');
  });

  it('保存账号：响应与 WS 广播都不含 Cookie 明文，账号库文件保存 Cookie（POSIX 下权限 0600）', async () => {
    const res = await api('/api/accounts', {
      method: 'POST',
      body: JSON.stringify({
        site: 'weibo',
        label: 'e2e-account',
        cookie: `Cookie: SUB=${ACCOUNT_COOKIE_VALUE}; SUBP=another-secret`,
      }),
    });
    const text = await res.text();
    assert.equal(res.status, 200);
    const payload = JSON.parse(text);
    assert.equal(payload.code, 0);
    assert.ok(payload.data.cookieNames.includes('SUB'));
    assert.ok(!text.includes(ACCOUNT_COOKIE_VALUE), '响应不能包含 Cookie 明文');

    const broadcast = await waitForWsMessage(ws!, wsMessages, msg => msg.type === 'accounts');
    assert.ok(!JSON.stringify(broadcast).includes(ACCOUNT_COOKIE_VALUE), 'WS 广播不能包含 Cookie 明文');

    const list = await api('/api/accounts');
    const listText = await list.text();
    assert.ok(listText.includes('e2e-account'));
    assert.ok(!listText.includes(ACCOUNT_COOKIE_VALUE));

    if (process.platform !== 'win32') {
      const fileStat = await stat(join(tmpDir, 'accounts.json'));
      assert.equal(fileStat.mode & 0o777, 0o600);
    }
  });

  it('提交任务：返回逐项结果，任务列表与 WS 推送都脱敏请求头', async () => {
    const url = 'http://127.0.0.1:1/e2e-regression.m3u8';
    const res = await api('/api/download', {
      method: 'POST',
      body: JSON.stringify({
        list: [
          {
            url,
            filename: 'e2e-regression',
            headers: `Cookie: SESSDATA=${TASK_COOKIE_VALUE}\nUser-Agent: E2E-Agent`,
          },
        ],
      }),
    });
    const payload = await res.json();
    assert.equal(res.status, 200);
    assert.equal(payload.code, 0);
    assert.equal(payload.startedCount, 1);
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].ok, true);

    const tasksRes = await api('/api/tasks');
    const tasksText = await tasksRes.text();
    const tasksPayload = JSON.parse(tasksText);
    assert.ok(tasksPayload.data[url], '新任务应出现在任务列表中');
    assert.ok(!tasksText.includes(TASK_COOKIE_VALUE), '任务列表不能包含任务 Cookie 明文');
    assert.ok(tasksText.includes('E2E-Agent'), '安全白名单请求头应保留');

    const progressMsg = await waitForWsMessage(
      ws!,
      wsMessages,
      msg => msg.type === 'progress' && JSON.stringify(msg.data).includes('e2e-regression.m3u8')
    );
    assert.ok(!JSON.stringify(progressMsg).includes(TASK_COOKIE_VALUE), 'WS 进度推送不能包含任务 Cookie 明文');
  });

  it('配置读写：敏感字段与默认请求头脱敏', async () => {
    const save = await api('/api/config', {
      method: 'POST',
      body: JSON.stringify({
        notifyType: 'webhook',
        notifyWebhookUrl: `https://hooks.example.com/${CONFIG_SECRET}`,
        headers: 'Cookie: CONFIGLEAK=1\nUser-Agent: E2E-UA',
      }),
    });
    assert.equal(save.status, 200);
    assert.equal((await save.json()).code, 0);

    const res = await api('/api/config');
    const text = await res.text();
    assert.ok(!text.includes(CONFIG_SECRET));
    assert.ok(!text.includes('CONFIGLEAK'));
    const data = JSON.parse(text).data;
    assert.equal(data.sensitiveHasValue.notifyWebhookUrl, true);
    assert.equal(data.tokenConfigured, true);
    assert.ok(String(data.headers).includes('E2E-UA'));
  });

  it('诊断包导出脱敏且包含环境、任务与账号概要', async () => {
    const res = await api('/api/diagnostics');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition') || '', /attachment; filename="m3u8-dl-diagnostics-/);
    const text = await res.text();
    const bundle = JSON.parse(text);
    assert.equal(bundle.app.node, process.version);
    assert.ok(bundle.tools.ffmpeg);
    assert.ok(Array.isArray(bundle.tasks));
    assert.equal(bundle.tasks.length, 1);
    assert.equal(bundle.accounts.length, 1);
    assert.equal(bundle.env.tokenConfigured, true);
    for (const secret of [ACCOUNT_COOKIE_VALUE, CONFIG_SECRET, TASK_COOKIE_VALUE, 'CONFIGLEAK']) {
      assert.ok(!text.includes(secret), `诊断包不能包含敏感值 ${secret}`);
    }
  });

  it('站点规则接口返回内置规则包', async () => {
    const res = await api('/api/site-rules');
    assert.equal(res.status, 200);
    const payload = await res.json();
    assert.equal(payload.code, 0);
    assert.ok(payload.data.ruleset.rules.length > 0);
    assert.ok(payload.data.ruleset.rules.some((rule: { host: string }) => rule.host.includes('bilibili')));
  });
});
