import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { m3u8DLStop, m3u8Download } from '../src/lib/m3u8-download';

/**
 * 取消链路：暂停/删除任务时，m3u8Download 的 Promise 必须能 settle。
 *
 * 回归背景：`barrier` 只在 `finished === tsCount` 时 open，暂停后既没有
 * 分片完成、也没有任何路径 open，`await barrier.wait()` 会永久悬挂，
 * 服务端 afterDownload 不执行、workPoll 不关闭。
 */
describe('下载取消', () => {
  let server: Server;
  let base: string;
  let url: string;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-cancel-'));
    // 分片正常返回，但每个都延迟，保证下载进行中（不会瞬间全部完成）
    server = createServer((req, res) => {
      if (req.url?.endsWith('.m3u8')) {
        const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:1'];
        for (let i = 0; i < 200; i++) lines.push('#EXTINF:1,', `seg${i}.ts`);
        lines.push('#EXT-X-ENDLIST');
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(lines.join('\n'));
        return;
      }
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'video/mp2t' });
        res.end('TS');
      }, 200);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    url = `http://127.0.0.1:${port}/index.m3u8`;
  });

  after(async () => {
    // closeAllConnections：下载可能被取消时连接仍在 keep-alive，
    // 只调 close() 会等到空闲超时，导致测试进程不退出
    server.closeAllConnections?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(base, { recursive: true, force: true });
  });

  it('onProgress 返回 false 时 Promise 能结束并标记 paused', async () => {
    const started = Date.now();
    let progressCalls = 0;

    const result = await m3u8Download(url, {
      cacheDir: join(base, 'cache'),
      saveDir: join(base, 'out'),
      threadNum: 2,
      // 不转码，避免依赖 ffmpeg
      convert: false,
      // 每收到一次进度就要求停止，模拟服务端把任务置为 pause
      onProgress: () => {
        progressCalls++;
        return false;
      },
    });

    const elapsed = Date.now() - started;
    assert.equal(result.paused, true, '应标记为 paused');
    assert.equal(result.filepath, '', '暂停不应产出成品文件');
    // 关键断言：不能悬挂。给 30s 上限，正常应在数秒内返回
    assert.ok(elapsed < 30_000, `下载应在取消后结束，实际耗时 ${elapsed}ms`);
    assert.ok(progressCalls > 0, '应至少回调一次进度');
  });

  it('m3u8DLStop 能让进行中的下载结束', async () => {
    const downloadPromise = m3u8Download(url, {
      cacheDir: join(base, 'cache2'),
      saveDir: join(base, 'out2'),
      threadNum: 2,
      convert: false,
    });

    // 给下载一点时间进入运行态，再触发停止
    await new Promise(resolve => setTimeout(resolve, 500));
    m3u8DLStop(url);

    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        downloadPromise,
        new Promise<never>((_, reject) => {
          // 必须 clear，否则 node:test 会等这个 30s 定时器走完才退出
          timer = setTimeout(() => reject(new Error('下载未在取消后结束')), 30_000);
        }),
      ]);
      assert.equal(result.paused, true);
    } finally {
      clearTimeout(timer);
    }
  });

  it('同一 URL 并发运行两个实例时，取消注册表互不误删且 m3u8DLStop 能停止全部', async () => {
    const opts = (cacheSub: string) => ({
      cacheDir: join(base, cacheSub),
      saveDir: join(base, `out-${cacheSub}`),
      threadNum: 2,
      convert: false,
      showProgress: false,
    });
    const p1 = m3u8Download(url, opts('conc1'));
    const p2 = m3u8Download(url, opts('conc2'));

    await new Promise(r => setTimeout(r, 500));
    m3u8DLStop(url);

    const [r1, r2] = await Promise.race([
      Promise.all([p1, p2]),
      new Promise<never>((_, reject) => {
        const timer = setTimeout(() => reject(new Error('并发同 URL 下载未全部停止')), 30_000);
        timer.unref?.();
      }),
    ]);
    assert.equal(r1.paused, true);
    assert.equal(r2.paused, true);
  });
});
