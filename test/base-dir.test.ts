import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  getBaseDir,
  getBinDir,
  getCacheDir,
  getConfigPath,
  getDirSummary,
  getLogDir,
  getLogRetentionDays,
  resolveServerConfigPath,
} from '../src/lib/base-dir';
import { getManagedFfmpegDir } from '../src/lib/ffmpeg-manager';

/** 断言两个路径指向同一位置：归一化为绝对路径后比较，避免 Windows 盘符/分隔符差异 */
function assertPathEqual(actual: string, expected: string): void {
  assert.equal(resolve(actual), resolve(expected));
}

/** 构造只含指定键的环境变量，避免宿主环境干扰 */
function env(values: Record<string, string> = {}): NodeJS.ProcessEnv {
  return values as NodeJS.ProcessEnv;
}

describe('base-dir', () => {
  describe('getBaseDir', () => {
    it('未设置时用 ~/.m3u8-dl', () => {
      assert.equal(getBaseDir(env()), resolve(homedir(), '.m3u8-dl'));
    });

    it('支持绝对路径', () => {
      assertPathEqual(getBaseDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8');
    });

    it('相对路径按 cwd 解析', () => {
      assert.equal(getBaseDir(env({ DS_BASE_DIR: './data' })), resolve('./data'));
    });

    it('空串回退默认值', () => {
      assert.equal(getBaseDir(env({ DS_BASE_DIR: '   ' })), resolve(homedir(), '.m3u8-dl'));
    });
  });

  describe('getCacheDir', () => {
    it('默认是 baseDir/cache', () => {
      assertPathEqual(getCacheDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/cache');
    });

    it('DS_CACHE_DIR 优先', () => {
      assertPathEqual(getCacheDir(env({ DS_BASE_DIR: '/data/m3u8', DS_CACHE_DIR: '/var/cache' })), '/var/cache');
    });
  });

  describe('getBinDir', () => {
    it('是 baseDir/bin', () => {
      assertPathEqual(getBinDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/bin');
    });

    it('DS_FFMPEG_DIR 优先，且与 getManagedFfmpegDir 保持一致', () => {
      const e = env({ DS_BASE_DIR: '/data/m3u8', DS_FFMPEG_DIR: '/opt/ff' });
      assertPathEqual(getBinDir(e), '/opt/ff');
      assertPathEqual(getDirSummary(e).binDir, '/opt/ff');
    });

    it('只设自定义 DS_CACHE_DIR 而未设 DS_BASE_DIR 时回退到 cacheDir 同级 bin', () => {
      const e = env({ DS_CACHE_DIR: '/mnt/data/cache' });
      assertPathEqual(getBinDir(e), resolve('/mnt/data/bin'));
      assertPathEqual(getDirSummary(e).binDir, '/mnt/data/bin');
    });
  });

  describe('resolveServerConfigPath', () => {
    it('默认跟随传入的 cacheDir，而不是全局环境变量 cacheDir', () => {
      assertPathEqual(resolveServerConfigPath('/custom/cache', undefined, env()), resolve('/custom/cache/config.json'));
      assertPathEqual(
        resolveServerConfigPath('/custom/cache', undefined, env({ DS_CACHE_DIR: '/env/cache' })),
        resolve('/custom/cache/config.json')
      );
    });

    it('显式 configPath 与 DS_CONFIG_PATH 优先', () => {
      assertPathEqual(resolveServerConfigPath('/c', '/explicit.json', env()), '/explicit.json');
      assertPathEqual(
        resolveServerConfigPath('/c', undefined, env({ DS_CONFIG_PATH: '/env.json', DS_CACHE_DIR: '/env/cache' })),
        '/env.json'
      );
    });
  });

  describe('getLogDir', () => {
    it('默认是 baseDir/log', () => {
      assertPathEqual(getLogDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/log');
    });

    it('DS_LOG_DIR 优先', () => {
      assertPathEqual(getLogDir(env({ DS_BASE_DIR: '/data/m3u8', DS_LOG_DIR: '/var/log/m3u8' })), '/var/log/m3u8');
    });
  });

  describe('getConfigPath', () => {
    it('默认在 cacheDir 下', () => {
      assertPathEqual(getConfigPath(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/cache/config.json');
    });

    it('DS_CONFIG_PATH 优先', () => {
      assertPathEqual(getConfigPath(env({ DS_BASE_DIR: '/data/m3u8', DS_CONFIG_PATH: '/etc/m3u8.json' })), '/etc/m3u8.json');
    });
  });

  describe('getLogRetentionDays', () => {
    it('默认 7 天', () => {
      assert.equal(getLogRetentionDays(env()), 7);
    });

    it('支持自定义', () => {
      assert.equal(getLogRetentionDays(env({ DS_LOG_RETENTION_DAYS: '30' })), 30);
    });

    it('0 表示不清理', () => {
      assert.equal(getLogRetentionDays(env({ DS_LOG_RETENTION_DAYS: '0' })), 0);
    });

    it('非法值回退默认', () => {
      assert.equal(getLogRetentionDays(env({ DS_LOG_RETENTION_DAYS: '-1' })), 7);
      assert.equal(getLogRetentionDays(env({ DS_LOG_RETENTION_DAYS: 'abc' })), 7);
    });
  });

  describe('getDirSummary', () => {
    it('各项都从 baseDir 派生', () => {
      const summary = getDirSummary(env({ DS_BASE_DIR: '/data/m3u8' }));
      assertPathEqual(summary.baseDir, '/data/m3u8');
      assertPathEqual(summary.cacheDir, '/data/m3u8/cache');
      assertPathEqual(summary.binDir, '/data/m3u8/bin');
      assertPathEqual(summary.logDir, '/data/m3u8/log');
      assertPathEqual(summary.configPath, join('/data/m3u8', 'cache/config.json'));
    });
  });

  it('getManagedFfmpegDir 与 getBinDir 同源', () => {
    const prevDir = process.env.DS_FFMPEG_DIR;
    const prevBase = process.env.DS_BASE_DIR;
    try {
      delete process.env.DS_FFMPEG_DIR;
      process.env.DS_BASE_DIR = '/data/m3u8';
      assertPathEqual(getManagedFfmpegDir('/tmp/x/cache'), '/data/m3u8/bin');

      delete process.env.DS_BASE_DIR;
      assertPathEqual(getManagedFfmpegDir('/tmp/x/cache'), '/tmp/x/bin');
    } finally {
      if (prevDir === undefined) delete process.env.DS_FFMPEG_DIR;
      else process.env.DS_FFMPEG_DIR = prevDir;
      if (prevBase === undefined) delete process.env.DS_BASE_DIR;
      else process.env.DS_BASE_DIR = prevBase;
    }
  });
});
