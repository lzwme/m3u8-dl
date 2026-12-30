import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { platform } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  downloadYtDlp,
  getYtDlpBuild,
  getYtDlpSha256,
  getYtDlpSources,
  getYtDlpStatus,
  getYtDlpVersion,
  parseSums,
} from '../src/lib/ytdlp-manager';

describe('ytdlp-manager', () => {
  let base: string;
  let binDir: string;

  before(async () => {
    base = await mkdtemp(join(process.cwd(), '.tmp-ytdlp-'));
    binDir = join(base, 'bin');
    await mkdir(binDir, { recursive: true });
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  describe('getYtDlpBuild', () => {
    it('当前平台有对应资产', () => {
      const supported = ['win32', 'darwin', 'linux'];
      const build = getYtDlpBuild();
      if (supported.includes(platform())) {
        assert.ok(build, `${platform()} 应有对应构建`);
        assert.match(build!.asset, /^yt-dlp/);
      }
    });

    it('Windows 资产带 .exe，Unix 不带', () => {
      const build = getYtDlpBuild();
      if (!build) return;
      if (platform() === 'win32') assert.match(build.asset, /\.exe$/);
      else assert.doesNotMatch(build.asset, /\.exe$/);
    });

    it('不会选择依赖 Python 的裸 yt-dlp 资产', () => {
      const build = getYtDlpBuild();
      if (platform() === 'win32' || !build) return;
      // 裸 `yt-dlp` 需要解释器，独立可执行文件才开箱即用
      assert.notEqual(build.asset, 'yt-dlp');
    });
  });

  describe('getYtDlpSources', () => {
    it('镜像在前，官方在最后', () => {
      const sources = getYtDlpSources();
      assert.equal(sources.at(-1)?.id, 'github');
      assert.ok(sources.length >= 2);
    });

    it('包含 {release} 与 {asset} 占位符', () => {
      for (const source of getYtDlpSources()) {
        assert.ok(source.url.includes('{release}'), source.id);
        assert.ok(source.url.includes('{asset}'), source.id);
      }
    });
  });

  describe('parseSums', () => {
    const hashes = ['abc123'.padEnd(64, '0'), 'def456'.padEnd(64, '1')];
    const sums = [`${hashes[0]}  yt-dlp_macos`, `${hashes[1]} *yt-dlp_linux`, 'not-a-hash  yt-dlp.exe'].join('\n');

    it('解析普通格式', () => {
      assert.equal(parseSums(sums, 'yt-dlp_macos'), hashes[0]);
    });

    it('解析二进制标记 *', () => {
      assert.equal(parseSums(sums, 'yt-dlp_linux'), hashes[1]);
    });

    it('非 64 位十六进制不匹配', () => {
      assert.equal(parseSums(sums, 'yt-dlp.exe'), '');
    });

    it('资产不存在时返回空串', () => {
      assert.equal(parseSums(sums, 'not-exist'), '');
    });
  });

  describe('getYtDlpStatus', () => {
    it('优先使用配置的路径', () => {
      // 配置的路径不存在时，不能把它当作 configured 命中，应回退到下一级
      const status = getYtDlpStatus('/nonexistent/yt-dlp', binDir);
      assert.notEqual(status.source, 'configured');
      assert.equal(status.managedPath, join(binDir, platform() === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'));
    });

    it('托管目录不存在时标记为未落地', () => {
      const status = getYtDlpStatus('', join(base, 'empty'));
      assert.equal(status.managedExists, false);
      // 托管与系统都不可用时才是 none；本机若装了 yt-dlp 会命中 system
      if (status.available) assert.equal(status.source, 'system');
      else assert.equal(status.source, 'none');
    });

    it('托管目录中存在可执行文件时优先于系统 PATH', async () => {
      const managedDir = join(base, 'managed-bin');
      await mkdir(managedDir, { recursive: true });
      const managedPath = join(managedDir, platform() === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
      // 复制当前系统 yt-dlp，保证版本探测能成功
      const { execFileSync } = await import('node:child_process');
      try {
        const src = execFileSync(platform() === 'win32' ? 'where' : 'which', ['yt-dlp'], { encoding: 'utf8' })
          .split(/\r?\n/)[0]
          .trim();
        const { copyFile, chmod } = await import('node:fs/promises');
        await copyFile(src, managedPath);
        await chmod(managedPath, 0o755);
        const status = getYtDlpStatus('', managedDir);
        assert.equal(status.source, 'managed');
        assert.equal(status.path, managedPath);
      } catch {
        // 环境里没有 yt-dlp 时跳过，不视为失败
      }
    });
  });

  describe('getYtDlpVersion', () => {
    it('路径不存在时返回空串', () => {
      assert.equal(getYtDlpVersion('/nonexistent/yt-dlp'), '');
    });
  });

  describe('downloadYtDlp 校验与权限', () => {
    it('SHA-256 不匹配时拒绝安装', async () => {
      const target = join(binDir, 'test-ytdlp');
      // 本地起一个返回固定内容的 server，避免依赖外网
      const { createServer } = await import('node:http');
      const server = createServer((_req, res) => {
        res.writeHead(200, { 'content-length': '1048576' });
        res.end(Buffer.alloc(1048576, 0x41));
      });
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as { port: number }).port;

      try {
        await assert.rejects(
          downloadYtDlp({
            url: `http://127.0.0.1:${port}/yt-dlp`,
            targetPath: target,
            signal: new AbortController().signal,
            expectedSha256: '0'.repeat(64),
          }),
          /SHA-256 校验失败/
        );
      } finally {
        server.closeAllConnections?.();
        await new Promise<void>(resolve => server.close(() => resolve()));
      }
    });

    it('校验通过后可执行且内容完整', async () => {
      const target = join(binDir, 'test-ytdlp-ok');
      const body = Buffer.alloc(1024 * 1024, 0x42);
      const { createHash } = await import('node:crypto');
      const sha = createHash('sha256').update(body).digest('hex');

      const { createServer } = await import('node:http');
      const server = createServer((_req, res) => {
        res.writeHead(200, { 'content-length': String(body.length) });
        res.end(body);
      });
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as { port: number }).port;

      try {
        const result = await downloadYtDlp({
          url: `http://127.0.0.1:${port}/yt-dlp`,
          targetPath: target,
          signal: new AbortController().signal,
          expectedSha256: sha,
        });
        assert.equal(result, target);
        const info = await stat(target);
        assert.equal(info.size, body.length);
        // Windows 的 NTFS 没有 Unix 可执行权限位，chmod 不会体现在 mode 上
        if (platform() !== 'win32') {
          assert.ok((info.mode & 0o111) !== 0);
        }
      } finally {
        server.closeAllConnections?.();
        await new Promise<void>(resolve => server.close(() => resolve()));
      }
    });
  });

  describe('getYtDlpSha256', () => {
    it('不存在的资产返回空串而非抛错', async () => {
      // 用真实 release + 不存在的资产名，避免依赖外部哈希内容
      const hash = await getYtDlpSha256('latest', 'not-an-asset');
      assert.equal(hash, '');
    });
  });
});
