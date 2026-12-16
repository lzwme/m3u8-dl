import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { sendNotification } from '../src/lib/notifier.js';

interface CapturedRequest {
  method: string;
  url: string;
  body: string;
}

describe('sendNotification', () => {
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;
  const requests: CapturedRequest[] = [];
  let responseBody = '{}';
  let statusCode = 200;

  before(async () => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk;
      });
      req.on('end', () => {
        requests.push({ method: req.method || '', url: req.url || '', body });
        res.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
        res.end(responseBody);
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('failed to start test server');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it('sends Feishu interactive markdown card payload', async () => {
    requests.length = 0;
    responseBody = JSON.stringify({ code: 0, msg: 'success' });
    statusCode = 200;

    await sendNotification(
      {
        notifyType: 'feishu',
        notifyEvents: 'all',
        notifyWebhookUrl: '',
        notifyBarkUrl: '',
        notifyTelegramToken: '',
        notifyTelegramChatId: '',
        notifyFeishuUrl: `${baseUrl}/feishu-hook`,
        notifyWecomUrl: '',
      },
      { event: 'success', title: '[m3u8-dl] 下载完成', message: 'demo.mp4' }
    );

    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].url, '/feishu-hook');
    const payload = JSON.parse(requests[0].body);
    assert.equal(payload.msg_type, 'interactive');
    assert.equal(payload.card.header.template, 'green');
    assert.equal(payload.card.header.title.content, '[m3u8-dl] 下载完成');
    assert.equal(payload.card.elements[0].text.tag, 'lark_md');
    assert.equal(payload.card.elements[0].text.content, 'demo.mp4');
  });

  it('sends WeCom markdown message payload', async () => {
    requests.length = 0;
    responseBody = JSON.stringify({ errcode: 0, errmsg: 'ok' });
    statusCode = 200;

    await sendNotification(
      {
        notifyType: 'wecom',
        notifyEvents: 'all',
        notifyWebhookUrl: '',
        notifyBarkUrl: '',
        notifyTelegramToken: '',
        notifyTelegramChatId: '',
        notifyFeishuUrl: '',
        notifyWecomUrl: `${baseUrl}/wecom-hook`,
      },
      { event: 'error', title: '[m3u8-dl] 下载失败', message: 'demo.m3u8\nboom' }
    );

    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].url, '/wecom-hook');
    const payload = JSON.parse(requests[0].body);
    assert.equal(payload.msgtype, 'markdown');
    assert.equal(payload.markdown.content, '### <font color="warning">[m3u8-dl] 下载失败</font>\ndemo.m3u8\nboom');
  });

  it('rejects Feishu business error returned with HTTP 200', async () => {
    requests.length = 0;
    responseBody = JSON.stringify({ code: 19001, msg: 'param invalid' });
    statusCode = 200;

    await assert.rejects(
      sendNotification(
        {
          notifyType: 'feishu',
          notifyEvents: 'all',
          notifyWebhookUrl: '',
          notifyBarkUrl: '',
          notifyTelegramToken: '',
          notifyTelegramChatId: '',
          notifyFeishuUrl: `${baseUrl}/feishu-hook`,
          notifyWecomUrl: '',
        },
        { event: 'test', title: 'test', message: 'test' }
      ),
      /param invalid/
    );
  });

  it('rejects WeCom business error returned with HTTP 200', async () => {
    requests.length = 0;
    responseBody = JSON.stringify({ errcode: 93000, errmsg: 'invalid webhook url' });
    statusCode = 200;

    await assert.rejects(
      sendNotification(
        {
          notifyType: 'wecom',
          notifyEvents: 'all',
          notifyWebhookUrl: '',
          notifyBarkUrl: '',
          notifyTelegramToken: '',
          notifyTelegramChatId: '',
          notifyFeishuUrl: '',
          notifyWecomUrl: `${baseUrl}/wecom-hook`,
        },
        { event: 'test', title: 'test', message: 'test' }
      ),
      /invalid webhook url/
    );
  });

  it('requires webhook URL for Feishu and WeCom', async () => {
    await assert.rejects(
      sendNotification(
        {
          notifyType: 'feishu',
          notifyEvents: 'all',
          notifyWebhookUrl: '',
          notifyBarkUrl: '',
          notifyTelegramToken: '',
          notifyTelegramChatId: '',
          notifyFeishuUrl: '  ',
          notifyWecomUrl: '',
        },
        { event: 'test', title: 'test', message: 'test' }
      ),
      /Feishu|飞书/
    );

    await assert.rejects(
      sendNotification(
        {
          notifyType: 'wecom',
          notifyEvents: 'all',
          notifyWebhookUrl: '',
          notifyBarkUrl: '',
          notifyTelegramToken: '',
          notifyTelegramChatId: '',
          notifyFeishuUrl: '',
          notifyWecomUrl: '',
        },
        { event: 'test', title: 'test', message: 'test' }
      ),
      /WeCom|企业微信/
    );
  });
});
