import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { resolveFileWithinRoots } from '../src/lib/safe-serve';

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

  describe('路径穿越', () => {
    it('拒绝 ../', async () => {
      assert.equal(await resolveFileWithinRoots('../secret/passwd', [root]), undefined);
    });

    it('拒绝多层 ../', async () => {
      assert.equal(await resolveFileWithinRoots('../../etc/passwd', [root]), undefined);
    });

    it('拒绝编码后的 ../', async () => {
      assert.equal(await resolveFileWithinRoots('%2e%2e/secret/passwd', [root]), undefined);
      assert.equal(await resolveFileWithinRoots('%2E%2E%2Fsecret%2Fpasswd', [root]), undefined);
    });

    it('拒绝二次编码', async () => {
      assert.equal(await resolveFileWithinRoots('%252e%252e/secret/passwd', [root]), undefined);
    });

    it('拒绝反斜杠形式的 ..', async () => {
      assert.equal(await resolveFileWithinRoots('..\\secret\\passwd', [root]), undefined);
    });

    it('拒绝绝对路径', async () => {
      assert.equal(await resolveFileWithinRoots('/etc/passwd', [root]), undefined);
    });

    it('拒绝盘符路径', async () => {
      assert.equal(await resolveFileWithinRoots('C:\\Windows\\win.ini', [root]), undefined);
    });

    it('拒绝 NUL', async () => {
      assert.equal(await resolveFileWithinRoots('video.mp4\u0000.txt', [root]), undefined);
    });

    it('拒绝空值与非法解码', async () => {
      assert.equal(await resolveFileWithinRoots('', [root]), undefined);
      assert.equal(await resolveFileWithinRoots('%zz', [root]), undefined);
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
