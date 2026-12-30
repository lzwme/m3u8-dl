import { homedir } from 'node:os';
import { dirname, isAbsolute, resolve } from 'node:path';

/**
 * 统一的基础目录。
 *
 * 此前 `~/.m3u8-dl` 在多处硬编码（cacheDir、ffmpeg 托管目录、Electron 的
 * configPath），改一处就要改多处，且无法整体迁移。这里收敛为单一来源：
 *
 *   DS_BASE_DIR（默认 ~/.m3u8-dl）
 *     ├── cache/          # 分片缓存、config.json、cache.json、conversions.json
 *     ├── bin/            # 按需下载的 ffmpeg 等工具
 *     └── log/            # 运行日志
 *
 * 派生项都允许用各自的环境变量单独覆盖（DS_CACHE_DIR / DS_FFMPEG_DIR / DS_LOG_DIR / DS_CONFIG_PATH），
 * 覆盖优先级：专用环境变量 > DS_BASE_DIR 派生 > 默认值。
 */

export const DEFAULT_BASE_DIR_NAME = '.m3u8-dl';

/** 基础目录。空串或非法值回退到默认值。 */
export function getBaseDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DS_BASE_DIR?.trim();
  if (!configured) return resolve(homedir(), DEFAULT_BASE_DIR_NAME);
  // 相对路径按当前工作目录解析，避免不同启动方式下指向不同位置
  return isAbsolute(configured) ? configured : resolve(configured);
}

/** 缓存目录：DS_CACHE_DIR > baseDir/cache */
export function getCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DS_CACHE_DIR?.trim();
  if (configured) return resolve(configured);
  return resolve(getBaseDir(env), 'cache');
}

/**
 * 工具托管目录（ffmpeg 等）。
 *
 * 与 `getManagedFfmpegDir` 保持同一规则：DS_FFMPEG_DIR > DS_BASE_DIR/bin >
 * `<cacheDir>/../bin`（未设 DS_BASE_DIR 但单独设置了 DS_CACHE_DIR 时的兼容回退）。
 */
export function getBinDir(env: NodeJS.ProcessEnv = process.env, cacheDir: string = getCacheDir(env)): string {
  const configured = env.DS_FFMPEG_DIR?.trim();
  if (configured) return resolve(configured);
  if (env.DS_BASE_DIR?.trim()) return resolve(getBaseDir(env), 'bin');
  return resolve(dirname(resolve(cacheDir)), 'bin');
}

/** 日志目录：DS_LOG_DIR > baseDir/log */
export function getLogDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DS_LOG_DIR?.trim();
  if (configured) return resolve(configured);
  return resolve(getBaseDir(env), 'log');
}

/** 配置文件路径：DS_CONFIG_PATH > baseDir/cache/config.json */
export function getConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DS_CONFIG_PATH?.trim();
  if (configured) return resolve(configured);
  return resolve(getCacheDir(env), 'config.json');
}

/** 日志保留天数：DS_LOG_RETENTION_DAYS，默认 7；0 表示不清理 */
export function getLogRetentionDays(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.DS_LOG_RETENTION_DAYS);
  if (!Number.isFinite(raw) || raw < 0) return 7;
  return Math.floor(raw);
}

/** 服务端 config.json 路径：显式 configPath > DS_CONFIG_PATH > `<cacheDir>/config.json` */
export function resolveServerConfigPath(cacheDir: string, configPath?: string, env: NodeJS.ProcessEnv = process.env): string {
  if (configPath) return configPath;
  return env.DS_CONFIG_PATH?.trim() ? getConfigPath(env) : resolve(cacheDir, 'config.json');
}

/**
 * 当前生效的目录汇总，用于启动日志与 `/api/env` 展示。
 */
export function getDirSummary(env: NodeJS.ProcessEnv = process.env) {
  return {
    baseDir: getBaseDir(env),
    cacheDir: getCacheDir(env),
    binDir: getBinDir(env),
    logDir: getLogDir(env),
    configPath: getConfigPath(env),
  };
}
