import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { resolveFileWithinRoots } from '../src/lib/safe-serve';
import { CredentialsManager } from '../src/server/credentials-manager';
import { registerLocalRouters } from '../src/server/routes/local';

describe('resolveFileWithinRoots', () => {
  let base: string;
  /** 传入的词法根目录（在 macOS 上可能是软链路径） */
  let root: string;
  /** 期望返回的 canonical 路径；tmpdir 在 macOS 上是软链（/var → /private/var） */
  let realRoot: string;
  let sibling: string;
  let outside: string;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-serve-'));
    root = join(base, 'downloads');
    // 与 root 同前缀的兄弟目录，用于验证 startsWith 会误判的场景
    sibling = join(base, 'downloads2');
    outside = join(base, 'secret');

    await mkdir(join(root, 'cache', 'abc'), { recursive: true });
    await mkdir(sibling, { recursive: true });
    await mkdir(outside, { recursive: true });

    await writeFile(join(root, 'cache', 'abc', 'index.m3u8'), '#EXTM3U\n');
    await writeFile(join(root, 'cache', 'abc', '0.ts'), 'TS');
    await writeFile(join(root, 'video.mp4'), 'MP4');
    await writeFile(join(sibling, 'leak.mp4'), 'LEAK');
    await writeFile(join(outside, 'passwd'), 'SECRET');

    realRoot = await realpath(root);
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  describe('正常访问', () => {
    it('返回根内的相对路径', async () => {
      const result = await resolveFileWithinRoots('video.mp4', [root]);
      assert.equal(result?.filepath, resolve(realRoot, 'video.mp4'));
      assert.equal(result?.ext, 'mp4');
    });

    it('支持多层子目录', async () => {
      const result = await resolveFileWithinRoots('cache/abc/index.m3u8', [root]);
      assert.equal(result?.filepath, resolve(realRoot, 'cache/abc/index.m3u8'));
      assert.equal(result?.ext, 'm3u8');
    });

    it('无扩展名时按 m3u8 补全', async () => {
      const result = await resolveFileWithinRoots('cache/abc/index', [root]);
      assert.equal(result?.filepath, resolve(realRoot, 'cache/abc/index.m3u8'));
      assert.equal(result?.ext, 'm3u8');
    });

    it('第二个根目录也能命中', async () => {
      const result = await resolveFileWithinRoots('video.mp4', [join(base, 'none'), root]);
      assert.equal(result?.filepath, resolve(realRoot, 'video.mp4'));
    });

    it('扩展名大写时归一为小写', async () => {
      await writeFile(join(root, 'UP.MP4'), 'x');
      const result = await resolveFileWithinRoots('UP.MP4', [root]);
      assert.equal(result?.ext, 'mp4');
    });
  });

  describe('绝对路径与盘符', () => {
    it('允许位于根目录内的绝对路径（localVideo 场景）', async () => {
      const absPath = join(root, 'video.mp4');
      const result = await resolveFileWithinRoots(absPath, [root]);
      assert.equal(result?.filepath, join(realRoot, 'video.mp4'));
    });

    it('拒绝位于根目录之外的绝对路径', async () => {
      assert.equal(await resolveFileWithinRoots(join(outside, 'passwd'), [root]), undefined);
      assert.equal(await resolveFileWithinRoots('/etc/passwd', [root]), undefined);
    });

    it('拒绝盘符路径与反斜杠根路径', async () => {
      assert.equal(await resolveFileWithinRoots('C:\\Windows\\win.ini', [root]), undefined);
      assert.equal(await resolveFileWithinRoots('C:foo.mp4', [root]), undefined);
      assert.equal(await resolveFileWithinRoots('\\\\server\\share\\x.mp4', [root]), undefined);
      assert.equal(await resolveFileWithinRoots('\\Windows\\win.ini', [root]), undefined);
    });
  });

  describe('路径穿越', () => {
    it('拒绝 ../', async () => {
      assert.equal(await resolveFileWithinRoots('../secret/passwd', [root]), undefined);
    });

    it('拒绝多层 ../', async () => {
      assert.equal(await resolveFileWithinRoots('../../etc/passwd', [root]), undefined);
    });

    it('拒绝反斜杠形式的 ..', async () => {
      assert.equal(await resolveFileWithinRoots('..\\secret\\passwd', [root]), undefined);
    });

    it('NUL 与空值一律拒绝', async () => {
      assert.equal(await resolveFileWithinRoots('video.mp4\u0000.txt', [root]), undefined);
      assert.equal(await resolveFileWithinRoots('', [root]), undefined);
    });
  });

  describe('前缀误判', () => {
    it('同前缀兄弟目录不能命中', async () => {
      // 旧实现 `filepath.startsWith(resolve(dir))` 会让 downloads2 命中 downloads
      assert.equal(await resolveFileWithinRoots('../downloads2/leak.mp4', [root]), undefined);
    });
  });

  describe('符号链接', () => {
    it('指向根目录之外的软链被拒绝', async () => {
      const link = join(root, 'escape.mp4');
      await symlink(join(outside, 'passwd'), link).catch(() => {});
      assert.equal(await resolveFileWithinRoots('escape.mp4', [root]), undefined);
      await rm(link, { force: true });
    });

    it('指向根目录内的软链可以通过', async () => {
      const link = join(root, 'inside.mp4');
      await symlink(join(root, 'video.mp4'), link).catch(() => {});
      const result = await resolveFileWithinRoots('inside.mp4', [root]);
      assert.equal(result?.filepath, resolve(realRoot, 'video.mp4'));
      await rm(link, { force: true });
    });
  });

  describe('不存在的文件', () => {
    it('返回 undefined', async () => {
      assert.equal(await resolveFileWithinRoots('not-exist.mp4', [root]), undefined);
    });

    it('目录本身不算文件', async () => {
      assert.equal(await resolveFileWithinRoots('cache', [root]), undefined);
    });
  });
});

/**
 * 路由层集成测试：Express 5 已对 req.params 做过一次 URI 解码，
 * 验证编码穿越、百分号文件名与绝对路径在完整请求链路上的真实行为。
 */
describe('/localplay 路由集成', () => {
  let base: string;
  let server: import('node:http').Server;
  let origin: string;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-local-route-'));
    const root = join(base, 'downloads');
    await mkdir(root, { recursive: true });
    await writeFile(join(root, '50% off.mp4'), 'PERCENT');
    await writeFile(join(root, 'a.mp4'), 'ABS');

    const app = express();
    registerLocalRouters(app, {
      cfg: { dlOptions: { saveDir: root } } as never,
      credentialsManager: new CredentialsManager(join(base, 'accounts.json')),
      options: { cacheDir: root },
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    origin = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(base, { recursive: true, force: true });
  });

  it('单次编码的百分号文件名正常返回', async () => {
    const res = await fetch(`${origin}/localplay/${encodeURIComponent('50% off.mp4')}`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'PERCENT');
  });

  it('根目录内的绝对路径经编码后可访问，编码的 ../ 被拒', async () => {
    const absInside = join(base, 'downloads', 'a.mp4');
    const ok = await fetch(`${origin}/localplay/${encodeURIComponent(absInside)}`);
    assert.equal(ok.status, 200);

    for (const bad of ['%2e%2e%2fsecret%2fpasswd', '%252e%252e%252fsecret%252fpasswd', encodeURIComponent(join(base, 'other'))]) {
      const res = await fetch(`${origin}/localplay/${bad}`);
      assert.notEqual(res.status, 200, bad);
    }
  });
});
