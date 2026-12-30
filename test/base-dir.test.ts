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
      assert.equal(getBaseDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8');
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
      assert.equal(getCacheDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/cache');
    });

    it('DS_CACHE_DIR 优先', () => {
      assert.equal(getCacheDir(env({ DS_BASE_DIR: '/data/m3u8', DS_CACHE_DIR: '/var/cache' })), '/var/cache');
    });
  });

  describe('getBinDir', () => {
    it('是 baseDir/bin', () => {
      assert.equal(getBinDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/bin');
    });

    it('DS_FFMPEG_DIR 优先，且与 getManagedFfmpegDir 保持一致', () => {
      const e = env({ DS_BASE_DIR: '/data/m3u8', DS_FFMPEG_DIR: '/opt/ff' });
      assert.equal(getBinDir(e), '/opt/ff');
      assert.equal(getDirSummary(e).binDir, '/opt/ff');
    });

    it('只设自定义 DS_CACHE_DIR 而未设 DS_BASE_DIR 时回退到 cacheDir 同级 bin', () => {
      const e = env({ DS_CACHE_DIR: '/mnt/data/cache' });
      assert.equal(getBinDir(e), resolve('/mnt/data/bin'));
      assert.equal(getDirSummary(e).binDir, '/mnt/data/bin');
    });
  });

  describe('resolveServerConfigPath', () => {
    it('默认跟随传入的 cacheDir，而不是全局环境变量 cacheDir', () => {
      assert.equal(resolveServerConfigPath('/custom/cache', undefined, env()), resolve('/custom/cache/config.json'));
      assert.equal(
        resolveServerConfigPath('/custom/cache', undefined, env({ DS_CACHE_DIR: '/env/cache' })),
        resolve('/custom/cache/config.json')
      );
    });

    it('显式 configPath 与 DS_CONFIG_PATH 优先', () => {
      assert.equal(resolveServerConfigPath('/c', '/explicit.json', env()), '/explicit.json');
      assert.equal(resolveServerConfigPath('/c', undefined, env({ DS_CONFIG_PATH: '/env.json', DS_CACHE_DIR: '/env/cache' })), '/env.json');
    });
  });

  describe('getLogDir', () => {
    it('默认是 baseDir/log', () => {
      assert.equal(getLogDir(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/log');
    });

    it('DS_LOG_DIR 优先', () => {
      assert.equal(getLogDir(env({ DS_BASE_DIR: '/data/m3u8', DS_LOG_DIR: '/var/log/m3u8' })), '/var/log/m3u8');
    });
  });

  describe('getConfigPath', () => {
    it('默认在 cacheDir 下', () => {
      assert.equal(getConfigPath(env({ DS_BASE_DIR: '/data/m3u8' })), '/data/m3u8/cache/config.json');
    });

    it('DS_CONFIG_PATH 优先', () => {
      assert.equal(getConfigPath(env({ DS_BASE_DIR: '/data/m3u8', DS_CONFIG_PATH: '/etc/m3u8.json' })), '/etc/m3u8.json');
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
      assert.equal(summary.baseDir, '/data/m3u8');
      assert.equal(summary.cacheDir, '/data/m3u8/cache');
      assert.equal(summary.binDir, '/data/m3u8/bin');
      assert.equal(summary.logDir, '/data/m3u8/log');
      assert.equal(summary.configPath, join('/data/m3u8', 'cache/config.json'));
    });
  });

  it('getManagedFfmpegDir 与 getBinDir 同源', () => {
    const prevDir = process.env.DS_FFMPEG_DIR;
    const prevBase = process.env.DS_BASE_DIR;
    try {
      delete process.env.DS_FFMPEG_DIR;
      process.env.DS_BASE_DIR = '/data/m3u8';
      assert.equal(getManagedFfmpegDir('/tmp/x/cache'), '/data/m3u8/bin');

      delete process.env.DS_BASE_DIR;
      assert.equal(getManagedFfmpegDir('/tmp/x/cache'), '/tmp/x/bin');
    } finally {
      if (prevDir === undefined) delete process.env.DS_FFMPEG_DIR;
      else process.env.DS_FFMPEG_DIR = prevDir;
      if (prevBase === undefined) delete process.env.DS_BASE_DIR;
      else process.env.DS_BASE_DIR = prevBase;
    }
  });
});
