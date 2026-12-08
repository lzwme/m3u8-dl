import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, promises as fsPromises, renameSync } from 'node:fs';
import { arch as osArch, platform as osPlatform } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { mkdirp } from '@lzwme/fe-utils';
import type { FfmpegProgress, FfmpegSource, FfmpegStatus } from '../types/contract.js';
import { isOkStatus, logger, request } from './utils.js';

/** ffmpeg-static 的发布版本。与官方 release tag 保持一致。 */
export const FFMPEG_RELEASE = 'b6.1.1';

const RELEASE_BASE = 'https://github.com/eugeneware/ffmpeg-static/releases/download';

/**
 * 下载源。国内网络下 GitHub 直连常不可用，因此把可用的代理镜像排在官方源前面。
 * `{release}`、`{filename}` 由 buildSourceUrl 替换。
 */
export const FFMPEG_SOURCES: FfmpegSource[] = [
  {
    id: 'gh-proxy',
    label: 'GH Proxy（国内加速，推荐）',
    url: `https://gh-proxy.org/${RELEASE_BASE}/{release}/{filename}`,
  },
  {
    id: 'ghfast',
    label: 'GhFast（备用加速）',
    url: `https://ghfast.top/${RELEASE_BASE}/{release}/{filename}`,
  },
  {
    id: 'github',
    label: 'GitHub 官方',
    url: `${RELEASE_BASE}/{release}/{filename}`,
  },
];

const SUPPORTED_PLATFORMS: Record<string, string[]> = {
  win32: ['x64', 'ia32'],
  darwin: ['x64', 'arm64'],
  linux: ['x64', 'ia32', 'arm64', 'arm'],
  freebsd: ['x64'],
};

/** 当前平台对应的 ffmpeg-static 二进制文件名（含 .gz 后缀） */
export function getFfmpegBinaryFilename(): string {
  const platform = osPlatform();
  const arch = osArch();
  if (!SUPPORTED_PLATFORMS[platform]?.includes(arch)) {
    throw new Error(`当前平台不支持自动下载 ffmpeg: ${platform}-${arch}`);
  }
  return `ffmpeg-${platform}-${arch}.gz`;
}

/** 将下载源模板展开为实际地址 */
export function buildSourceUrl(source: FfmpegSource, release = FFMPEG_RELEASE): string {
  return source.url.replace('{release}', release).replace('{filename}', getFfmpegBinaryFilename());
}

/**
 * 归一化自定义加速前缀。
 *
 * 支持三种写法：
 * - `https://gh-proxy.org/`：作为代理前缀，后面拼完整 GitHub 地址
 * - `https://gh-proxy.org/https://github.com`：已含 GitHub 根，后面拼仓库路径
 * - `https://github.com/eugeneware/ffmpeg-static/releases/download`：完整发布目录，后面拼版本与文件名
 */
export function normalizeMirrorPrefix(input: string): string {
  let value = input.trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  value = value.replace(/\/+$/, '');
  try {
    new URL(value);
    return value;
  } catch {
    return '';
  }
}

/** 依据自定义前缀生成下载源模板 */
export function getCustomMirrorSource(input: string): FfmpegSource | null {
  const prefix = normalizeMirrorPrefix(input);
  if (!prefix) return null;

  const parsed = new URL(prefix);
  const pathname = parsed.pathname.replace(/\/+$/, '');
  const filename = '{filename}';
  const release = '{release}';

  if (/\/eugeneware\/ffmpeg-static\/releases\/download$/i.test(pathname)) {
    return { id: 'custom-prefix', label: '自定义加速前缀', url: `${prefix}/${release}/${filename}` };
  }
  if (/\/github\.com$/i.test(pathname) || (parsed.hostname === 'github.com' && !pathname)) {
    return {
      id: 'custom-prefix',
      label: '自定义加速前缀',
      url: `${prefix}/eugeneware/ffmpeg-static/releases/download/${release}/${filename}`,
    };
  }
  return { id: 'custom-prefix', label: '自定义加速前缀', url: `${prefix}/${RELEASE_BASE}/${release}/${filename}` };
}

/** 托管 ffmpeg 的默认安装目录（与 cacheDir 同级，便于用户查找） */
export function getManagedFfmpegDir(cacheDir: string): string {
  return resolve(dirname(resolve(cacheDir)), 'bin');
}

export function getManagedFfmpegPath(cacheDir: string): string {
  return resolve(getManagedFfmpegDir(cacheDir), osPlatform() === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
}

/** 执行 `<bin> -version` 并解析版本号；不可用时返回空串 */
export function getFfmpegVersion(bin: string): string {
  if (!bin) return '';
  try {
    const output = execFileSync(bin, ['-version'], {
      encoding: 'utf8',
      timeout: 8000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return output.match(/ffmpeg version\s+([^\s]+)/i)?.[1] || '';
  } catch {
    return '';
  }
}

/** 将系统命令名解析为可执行文件的绝对路径，便于作为手动路径 placeholder */
function resolveCommandPath(bin: string): string {
  try {
    const command = osPlatform() === 'win32' ? 'where' : 'which';
    const output = execFileSync(command, [bin], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
    return (
      output
        .split(/\r?\n/)
        .map(line => line.trim())
        .find(Boolean) || bin
    );
  } catch {
    return bin;
  }
}

/** 检测配置路径、托管路径、系统 PATH 中是否存在可用的 ffmpeg */
export function getFfmpegStatus(configuredPath: string, cacheDir: string): FfmpegStatus {
  const managedPath = getManagedFfmpegPath(cacheDir);
  const candidates: Array<{ path: string; source: FfmpegStatus['source'] }> = [];

  if (configuredPath?.trim()) candidates.push({ path: configuredPath.trim(), source: 'configured' });
  if (managedPath !== configuredPath?.trim()) candidates.push({ path: managedPath, source: 'managed' });
  candidates.push({ path: 'ffmpeg', source: 'system' });

  for (const item of candidates) {
    if (item.source !== 'system' && !existsSync(item.path)) continue;
    const resolvedPath = item.source === 'system' ? resolveCommandPath(item.path) : item.path;
    const version = getFfmpegVersion(resolvedPath);
    if (!version) continue;

    return {
      available: true,
      version,
      path: resolvedPath,
      source: item.source,
      managedPath,
      managedExists: existsSync(managedPath),
      targetVersion: FFMPEG_RELEASE,
    };
  }

  return {
    available: false,
    version: '',
    path: '',
    source: 'none',
    managedPath,
    managedExists: existsSync(managedPath),
    targetVersion: FFMPEG_RELEASE,
  };
}

export interface DownloadFfmpegOptions {
  url: string;
  targetPath: string;
  signal: AbortSignal;
  onProgress?: (progress: FfmpegProgress) => void;
}

/**
 * 流式下载并解压 ffmpeg 到目标路径。
 *
 * 不使用 fe-utils 的 download()：它会先发 HEAD 请求，而 gh-proxy 等镜像对 HEAD 返回 404，
 * 但 GET 正常。这里直接用 GET 流式写盘，内存占用低且兼容镜像。
 */
export async function downloadFfmpeg(options: DownloadFfmpegOptions): Promise<string> {
  const { url, targetPath, signal, onProgress } = options;
  const parsedUrl = new URL(url);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('下载地址仅支持 http/https');
  const needGunzip = /\.gz$/i.test(parsedUrl.pathname);

  mkdirp(dirname(targetPath));
  const tmpOut = resolve(dirname(targetPath), `${basename(targetPath)}.tmp`);

  const report = (status: FfmpegProgress['status'], downloaded: number, size: number, message = '') => {
    onProgress?.({
      status,
      downloaded,
      size,
      percent: size > 0 ? Math.min(100, Math.round((downloaded * 100) / size)) : -1,
      speed: 0,
      message,
    });
  };

  try {
    const { res } = await request.req(
      url,
      null,
      { method: 'GET', headers: { 'user-agent': 'm3u8-dl/ffmpeg-installer', accept: '*/*' } },
      true
    );
    const statusCode = res.statusCode || 0;
    if (!isOkStatus(statusCode)) {
      res.resume();
      throw new Error(`下载源返回 HTTP ${statusCode}`);
    }

    const total = Number(res.headers['content-length']) || 0;
    let downloaded = 0;
    res.on('data', (chunk: Buffer) => {
      downloaded += chunk.byteLength;
      report('downloading', downloaded, total);
    });
    res.on('end', () => report('decompressing', downloaded, total || downloaded));

    const dest = createWriteStream(tmpOut);
    if (needGunzip) await pipeline(res, createGunzip(), dest, { signal });
    else await pipeline(res, dest, { signal });

    const stat = await fsPromises.stat(tmpOut);
    if (stat.size < 100_000) throw new Error('下载内容异常（文件过小），请更换下载源重试');

    await fsPromises.chmod(tmpOut, 0o755).catch((): void => void 0);
    if (existsSync(targetPath)) await fsPromises.unlink(targetPath);
    renameSync(tmpOut, targetPath);

    const version = getFfmpegVersion(targetPath);
    if (!version) throw new Error('下载的文件无法执行，请更换下载源重试');

    report('done', downloaded, total || downloaded);
    logger.info(`[ffmpeg] 已安装 ${version}: ${targetPath}`);
    return version;
  } catch (error) {
    await fsPromises.rm(tmpOut, { force: true }).catch((): void => void 0);
    const message = (error as Error).message || String(error);
    // 取消由服务端统一广播本地化提示，避免先闪一条英文 "The operation was aborted"
    if (!signal.aborted) report('error', 0, 0, message);
    throw error;
  }
}

/** 查询 ffmpeg-static 最新 release tag；失败时回退到内置版本 */
export async function getLatestFfmpegRelease(): Promise<string> {
  try {
    const r = await request.request<{ tag_name?: string }>(
      'GET',
      'https://api.github.com/repos/eugeneware/ffmpeg-static/releases/latest',
      null,
      {
        headers: {
          'user-agent': 'm3u8-dl',
          accept: 'application/vnd.github+json',
        },
        timeout: 10_000,
      },
      false
    );
    const tag = typeof r.data === 'object' && r.data ? r.data.tag_name : '';
    return tag && /^b?[\d.]+$/.test(tag) ? tag : FFMPEG_RELEASE;
  } catch (error) {
    logger.debug('[ffmpeg] 查询最新版本失败，使用内置版本:', (error as Error).message);
    return FFMPEG_RELEASE;
  }
}
