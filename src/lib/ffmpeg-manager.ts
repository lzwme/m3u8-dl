import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, promises as fsPromises, renameSync } from 'node:fs';
import { arch as osArch, platform as osPlatform } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { mkdirp } from '@lzwme/fe-utils';
import type { FfmpegLatestRelease, FfmpegProgress, FfmpegSource, FfmpegStatus } from '../types/contract.js';
import { getBinDir } from './base-dir.js';
import { isOkStatus, logger, request } from './utils.js';

/** ffmpeg-static 的发布版本。与官方 release tag 保持一致。 */
export const FFMPEG_RELEASE = 'b6.1.1';

const FFMPEG_REPO_PATH = 'eugeneware/ffmpeg-static';
const RELEASE_BASE = `https://github.com/${FFMPEG_REPO_PATH}/releases/download`;
const API_LATEST_PATH = `api.github.com/repos/${FFMPEG_REPO_PATH}/releases/latest`;
const API_LATEST_URL = `https://${API_LATEST_PATH}`;

export interface GhProxyMirror {
  id: string;
  label: string;
  /** 代理前缀，后接完整的 GitHub 地址（下载）或 `api.github.com/...`（API 查询） */
  prefix: string;
}

/**
 * GitHub 代理镜像前缀（统一维护）。
 * ffmpeg 下载源与版本查询共用这一份列表，新增或调整镜像只需改这里。
 */
export const GH_PROXY_MIRRORS: GhProxyMirror[] = [
  { id: 'gh-proxy', label: 'GH Proxy（国内加速，推荐）', prefix: 'https://gh-proxy.org/' },
  { id: 'gh-proxy-com', label: 'GH Proxy（备用域名）', prefix: 'https://gh-proxy.com/' },
  { id: 'ghfast', label: 'GhFast（备用加速）', prefix: 'https://ghfast.top/' },
];

/**
 * 下载源。国内网络下 GitHub 直连常不可用，因此把可用的代理镜像排在官方源前面。
 * `{release}`、`{filename}` 由 buildSourceUrl 替换。
 */
export const FFMPEG_SOURCES: FfmpegSource[] = [
  ...GH_PROXY_MIRRORS.map(mirror => ({
    id: mirror.id,
    label: mirror.label,
    url: `${mirror.prefix}${RELEASE_BASE}/{release}/{filename}`,
  })),
  {
    id: 'github',
    label: 'GitHub 官方',
    url: `${RELEASE_BASE}/{release}/{filename}`,
  },
];

/** ffmpeg 最新版本查询地址：官方 API 与各代理镜像并发请求，取最先成功返回者 */
export function getLatestFfmpegReleaseUrls(): string[] {
  return [API_LATEST_URL, ...GH_PROXY_MIRRORS.map(mirror => `${mirror.prefix}${API_LATEST_PATH}`)];
}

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

/**
 * 托管 ffmpeg 的默认安装目录。
 *
 * 优先 `DS_FFMPEG_DIR`，其次 `DS_BASE_DIR/bin`，最后退回「cacheDir 同级 bin」
 * 以兼容旧部署（此前约定 cacheDir 在 baseDir/cache 下，两者等价）。
 */
export function getManagedFfmpegDir(cacheDir: string): string {
  const configured = process.env.DS_FFMPEG_DIR?.trim();
  if (configured) return resolve(configured);
  if (process.env.DS_BASE_DIR?.trim()) return getBinDir();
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

interface FfmpegPartMeta {
  etag?: string;
  lastModified?: string;
}

async function readPartMeta(metaPath: string): Promise<FfmpegPartMeta> {
  try {
    const data = JSON.parse(await fsPromises.readFile(metaPath, 'utf8')) as FfmpegPartMeta;
    return { etag: data.etag, lastModified: data.lastModified };
  } catch {
    return {};
  }
}

/**
 * 流式下载并解压 ffmpeg 到目标路径。
 *
 * 不使用 fe-utils 的 download()：它会先发 HEAD 请求，而 gh-proxy 等镜像对 HEAD 返回 404，
 * 但 GET 正常。这里直接用 GET 流式写盘，内存占用低且兼容镜像。
 *
 * 原始字节先写入按源地址命名的 `.part` 文件，失败或取消时保留；再次下载同一源时通过
 * `Range` 续传，并用 `If-Range` 校验资源未变化。源不支持 Range 时自动降级为整文件重下。
 * `.gz` 在下载完成后再解压，避免续传破坏 gzip 流。
 */
export async function downloadFfmpeg(options: DownloadFfmpegOptions): Promise<string> {
  const { url, targetPath, signal, onProgress } = options;
  const parsedUrl = new URL(url);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('下载地址仅支持 http/https');
  const needGunzip = /\.gz$/i.test(parsedUrl.pathname);

  mkdirp(dirname(targetPath));
  const sourceHash = createHash('md5').update(url).digest('hex').slice(0, 10);
  const partPath = resolve(dirname(targetPath), `${basename(targetPath)}.${sourceHash}.part`);
  const metaPath = `${partPath}.meta`;
  const tmpOut = resolve(dirname(targetPath), `${basename(targetPath)}.${sourceHash}.tmp`);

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

  let partInvalid = false;
  let abortHandler: (() => void) | undefined;

  try {
    let existingSize = await fsPromises.stat(partPath).then(
      stat => stat.size,
      () => 0
    );
    const meta = await readPartMeta(metaPath);
    let res: Awaited<ReturnType<typeof request.req>>['res'] | undefined;
    let total = 0;
    let downloaded = 0;
    let append = false;

    for (let attempt = 0; attempt < 2; attempt++) {
      const useRange = attempt === 0 && existingSize > 0;
      const headers: Record<string, string> = {
        'user-agent': 'm3u8-dl/ffmpeg-installer',
        accept: '*/*',
        'accept-encoding': 'identity',
      };
      if (useRange) {
        headers.range = `bytes=${existingSize}-`;
        const ifRange = meta.etag && !/^W\//i.test(meta.etag) ? meta.etag : meta.lastModified;
        if (ifRange) headers['if-range'] = ifRange;
      }

      const current = await request.req(url, null, { method: 'GET', headers, signal }, true);
      const statusCode = current.res.statusCode || 0;

      if (useRange && statusCode === 206) {
        const contentRange = String(current.res.headers['content-range'] || '').trim();
        const start = Number(/bytes\s+(\d+)-/i.exec(contentRange)?.[1] ?? -1);
        const rangeTotal = Number(/\/(\d+|\*)$/.exec(contentRange)?.[1] || 0);
        if (start === existingSize && (!rangeTotal || existingSize <= rangeTotal)) {
          res = current.res;
          downloaded = existingSize;
          total = rangeTotal || Number(current.res.headers['content-length'] || 0) + existingSize;
          append = true;
          break;
        }
        current.res.resume();
        existingSize = 0;
        continue;
      }

      if (useRange && (statusCode === 416 || isOkStatus(statusCode))) {
        // 源忽略了 Range，或续传位置已失效，丢弃旧数据从头重下
        current.res.resume();
        existingSize = 0;
        continue;
      }

      if (!isOkStatus(statusCode)) {
        current.res.resume();
        throw new Error(`下载源返回 HTTP ${statusCode}`);
      }

      res = current.res;
      total = Number(res.headers['content-length']) || 0;
      await fsPromises
        .writeFile(metaPath, JSON.stringify({ etag: res.headers.etag, lastModified: res.headers['last-modified'] }), 'utf8')
        .catch((): void => void 0);
      break;
    }

    if (!res) throw new Error('下载源未返回可下载内容');

    abortHandler = () => res?.destroy();
    if (signal.aborted) abortHandler();
    else signal.addEventListener('abort', abortHandler, { once: true });

    if (append) report('downloading', downloaded, total);
    res.on('data', (chunk: Buffer) => {
      downloaded += chunk.byteLength;
      report('downloading', downloaded, total);
    });
    res.on('end', () => report('decompressing', downloaded, total || downloaded));

    const dest = createWriteStream(partPath, { flags: append ? 'a' : 'w' });
    await pipeline(res, dest, { signal });

    const candidatePath = needGunzip ? tmpOut : partPath;
    if (needGunzip) {
      try {
        await pipeline(createReadStream(partPath), createGunzip(), createWriteStream(tmpOut), { signal });
      } catch (error) {
        partInvalid = true;
        throw error;
      }
    }

    const stat = await fsPromises.stat(candidatePath);
    if (stat.size < 100_000) {
      partInvalid = true;
      throw new Error('下载内容异常（文件过小），请更换下载源重试');
    }

    await fsPromises.chmod(candidatePath, 0o755).catch((): void => void 0);

    const version = getFfmpegVersion(candidatePath);
    if (!version) {
      partInvalid = true;
      throw new Error('下载的文件无法执行，请更换下载源重试');
    }

    if (existsSync(targetPath)) await fsPromises.unlink(targetPath);
    renameSync(candidatePath, targetPath);
    await fsPromises.rm(partPath, { force: true }).catch((): void => void 0);
    await fsPromises.rm(metaPath, { force: true }).catch((): void => void 0);
    await fsPromises.rm(tmpOut, { force: true }).catch((): void => void 0);

    report('done', downloaded, total || downloaded);
    logger.info(`[ffmpeg] 已安装 ${version}: ${targetPath}`);
    return version;
  } catch (error) {
    await fsPromises.rm(tmpOut, { force: true }).catch((): void => void 0);
    if (partInvalid) {
      await fsPromises.rm(partPath, { force: true }).catch((): void => void 0);
      await fsPromises.rm(metaPath, { force: true }).catch((): void => void 0);
    }
    const message = (error as Error).message || String(error);
    // 取消由服务端统一广播本地化提示，避免先闪一条英文 "The operation was aborted"
    if (!signal.aborted) report('error', 0, 0, message);
    throw error;
  } finally {
    if (abortHandler) signal.removeEventListener('abort', abortHandler);
  }
}

function parseLatestReleaseTag(data: unknown): string {
  const tag = typeof data === 'object' && data ? (data as { tag_name?: unknown }).tag_name : '';
  return typeof tag === 'string' && /^b?[\d.]+$/.test(tag) ? tag : '';
}

async function fetchLatestFfmpegRelease(url: string, signal: AbortSignal): Promise<FfmpegLatestRelease> {
  const r = await request.request<{ tag_name?: string }>(
    'GET',
    url,
    null,
    {
      headers: {
        'user-agent': 'm3u8-dl',
        accept: 'application/vnd.github+json',
      },
      timeout: 10_000,
      signal,
    },
    true
  );
  if (!isOkStatus(r.response?.statusCode)) {
    throw new Error(`HTTP ${r.response?.statusCode || 0}`);
  }
  const tag = parseLatestReleaseTag(r.data);
  if (!tag) throw new Error('响应缺少有效的 release tag');
  return { release: tag, online: true };
}

/**
 * 查询 ffmpeg-static 最新 release tag。
 *
 * GitHub 官方 API 在部分网络下超时概率高，因此与各代理镜像并发查询，取最先成功返回的结果；
 * 全部失败时回退到内置版本并标记 online=false。
 */
export async function getLatestFfmpegRelease(): Promise<FfmpegLatestRelease> {
  const controller = new AbortController();
  try {
    return await Promise.any(getLatestFfmpegReleaseUrls().map(url => fetchLatestFfmpegRelease(url, controller.signal)));
  } catch (error) {
    const details =
      error instanceof AggregateError
        ? error.errors.map(item => (item as Error).message || String(item)).join('; ')
        : (error as Error).message || String(error);
    logger.debug('[ffmpeg] 查询最新版本失败，使用内置版本:', details);
    return { release: FFMPEG_RELEASE, online: false };
  } finally {
    controller.abort();
  }
}
