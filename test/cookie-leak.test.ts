import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { m3u8Download } from '../src/lib/m3u8-download';

describe('结构化 Cookie 不落盘', () => {
  let server: Server;
  let baseUrl = '';
  let tmpDir = '';

  before(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'm3u8dl-cookie-leak-'));
    server = createServer((req, res) => {
      const pathname = (req.url || '').split('?')[0];
      if (pathname.endsWith('.m3u8')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(['#EXTM3U', '#EXT-X-TARGETDURATION:5', '#EXTINF:5,', 'seg0.ts', '#EXT-X-ENDLIST'].join('\n'));
        return;
      }
      res.writeHead(200, { 'content-type': 'video/mp2t' });
      res.end(Buffer.from('segment-data'));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('缓存 info.json 不写入账号 Cookie 明文', async () => {
    const cacheDir = join(tmpDir, 'cache');
    const result = await m3u8Download(`${baseUrl}/index.m3u8`, {
      cacheDir,
      saveDir: join(tmpDir, 'out'),
      filename: 'out.mp4',
      convert: false,
      cookies: [{ name: 'SESSDATA', value: 'super-secret-cookie', domain: '.bilibili.com' }],
    });
    assert.equal(result.errmsg, '');
    const dirs = await readdir(cacheDir);
    const infoFile = join(cacheDir, dirs[0], 'info.json');
    const info = await readFile(infoFile, 'utf8');
    assert.ok(!info.includes('super-secret-cookie'));
    assert.ok(!info.includes('SESSDATA'));
  });
});
