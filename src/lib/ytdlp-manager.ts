import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, promises as fsPromises, renameSync, statSync } from 'node:fs';
import { arch as osArch, platform as osPlatform } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { mkdirp } from '@lzwme/fe-utils';
import type { YtDlpProgress, YtDlpSource, YtDlpStatus } from '../types/contract.js';
import { getBinDir } from './base-dir.js';
import { GH_PROXY_MIRRORS } from './github-mirror.js';
import { isOkStatus, request } from './utils.js';

/**
 * yt-dlp 的按需安装与可用性探测。
 *
 * 与 ffmpeg 保持同一套模型：可选组件、探测顺序 configured → managed → system、
 * 下载源带国内加速前缀、断点续传、进度广播、可取消。
 *
 * 与 ffmpeg 的差异：
 * - yt-dlp 官方发布多个构建。macOS/Linux 用 PyInstaller 打包的独立可执行文件
 *   （`yt-dlp_macos` / `yt-dlp_linux`），不依赖系统 Python；只有 `yt-dlp` 单文件
 *   需要 Python 解释器，因此不选它。
 * - 官方提供 `SHA2-256SUMS`，下载后必须校验，避免下到被篡改的二进制。
 * - 版本号形如 `2026.12.12`，不是 semver。
 */

/** yt-dlp 的 GitHub 仓库路径，供服务端拼接自定义镜像地址 */
export const YTDLP_REPO_PATH = 'yt-dlp/yt-dlp';
const YTDLP_REPO = YTDLP_REPO_PATH;
const RELEASE_BASE = `https://github.com/${YTDLP_REPO}/releases/download`;
const API_LATEST_PATH = `api.github.com/repos/${YTDLP_REPO}/releases/latest`;
const API_LATEST_URL = `https://${API_LATEST_PATH}`;
const SUMS_ASSET = 'SHA2-256SUMS';

export interface YtDlpPlatformBuild {
  /** 发布资产名 */
  asset: string;
  /** 本地文件名（win32 带 .exe） */
  filename: string;
}

/** 当前平台应下载的资产；undefined 表示该平台需用户自行安装。 */
export function getYtDlpBuild(): YtDlpPlatformBuild | undefined {
  const platform = osPlatform();
  const arch = osArch();
  switch (platform) {
    case 'win32':
      if (arch === 'arm64') return { asset: 'yt-dlp_arm64.exe', filename: 'yt-dlp.exe' };
      if (arch === 'ia32') return { asset: 'yt-dlp_x86.exe', filename: 'yt-dlp.exe' };
      return { asset: 'yt-dlp.exe', filename: 'yt-dlp.exe' };
    case 'darwin':
      return { asset: 'yt-dlp_macos', filename: 'yt-dlp' };
    case 'linux':
      if (arch === 'arm64') return { asset: 'yt-dlp_linux_aarch64', filename: 'yt-dlp' };
      if (arch === 'x64') return { asset: 'yt-dlp_linux', filename: 'yt-dlp' };
      return undefined;
    default:
      return undefined;
  }
}

export interface YtDlpReleaseInfo {
  tag: string;
  /** 该版本对应资产的 SHA-256（小写十六进制），无法获取时为空串 */
  sha256: string;
}

/** 下载源：代理镜像优先，官方兜底。`{release}` / `{asset}` 由调用方替换。 */
export function getYtDlpSources(): YtDlpSource[] {
  return [
    ...GH_PROXY_MIRRORS.map(mirror => ({
      id: mirror.id,
      label: mirror.label,
      url: `${mirror.prefix}${RELEASE_BASE}/{release}/{asset}`,
    })),
    { id: 'github', label: 'GitHub 官方', url: `${RELEASE_BASE}/{release}/{asset}` },
  ];
}

/** 校验和文件的候选地址（同样带镜像）。 */
export function getYtDlpSumsUrls(release: string): string[] {
  return [
    `${RELEASE_BASE}/${release}/${SUMS_ASSET}`,
    ...GH_PROXY_MIRRORS.map(mirror => `${mirror.prefix}${RELEASE_BASE}/${release}/${SUMS_ASSET}`),
  ];
}

export function getYtDlpLatestUrls(): string[] {
  return [API_LATEST_URL, ...GH_PROXY_MIRRORS.map(mirror => `${mirror.prefix}${API_LATEST_PATH}`)];
}

export function getManagedYtDlpDir(cacheDir?: string): string {
  return getBinDir(process.env, cacheDir);
}

export function getManagedYtDlpPath(cacheDir?: string): string {
  return resolve(getManagedYtDlpDir(cacheDir), osPlatform() === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
}

/**
 * yt-dlp 版本探测超时。
 *
 * PyInstaller 打包的独立可执行文件首次启动要解包，macOS 上实测约 7.5–8 秒，
 * 8 秒超时会在「刚好」时失败，表现为刚装完却探测不到版本。这里放宽到 20 秒。
 */
const YTDLP_PROBE_TIMEOUT = 20_000;

/** 执行 `<bin> --version`（同步）。
 *
 * 仅用于一次性校验（如用户手动填入的路径），不要放在请求链路上：
 * yt-dlp 是 PyInstaller 打包，启动约 7–8 秒，且 `execFileSync` 会阻塞事件循环。
 * 需要探测状态请用 `getYtDlpVersionAsync` + `probeYtDlpStatus`。
 */
export function getYtDlpVersion(bin: string): string {
  if (!bin) return '';
  try {
    const output = execFileSync(bin, ['--version'], {
      encoding: 'utf8',
      timeout: YTDLP_PROBE_TIMEOUT,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.trim().split(/\r?\n/)[0] || '';
  } catch {
    return '';
  }
}

/**
 * 单次版本探测的结果。
 *
 * `version` 为空时，`reason` 区分「文件不在/不可执行」与「探测本身失败」：
 * 前者是确定未安装，后者（超时、权限、缓冲区溢出等）不能当成结论。
 */
export interface VersionProbeResult {
  version: string;
  /** ok：拿到版本；missing：文件不存在；failed：探测过程出错 */
  state: 'ok' | 'missing' | 'failed';
  error?: string;
}

/** 异步执行 `<bin> --version`，不阻塞事件循环。 */
export function probeYtDlpVersionAsync(bin: string): Promise<VersionProbeResult> {
  if (!bin) return Promise.resolve({ version: '', state: 'missing' });
  return new Promise(resolvePromise => {
    execFile(
      bin,
      ['--version'],
      { encoding: 'utf8', timeout: YTDLP_PROBE_TIMEOUT, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          const code = (error as NodeJS.ErrnoException).code;
          // ENOENT：文件不存在，等同于未安装
          if (code === 'ENOENT') {
            resolvePromise({ version: '', state: 'missing' });
            return;
          }
          // 错误信息会直接展示给用户：超时单独说明，其余统一为「启动失败 + 退出信息」
          const exitInfo = (error as { code?: string | number }).code;
          const message = error.killed
            ? `探测超时（${YTDLP_PROBE_TIMEOUT / 1000}s）`
            : exitInfo !== undefined
              ? `执行失败（退出码 ${exitInfo}）`
              : '执行失败';
          resolvePromise({ version: '', state: 'failed', error: message });
          return;
        }
        const version = String(stdout).trim().split(/\r?\n/)[0] || '';
        resolvePromise(version ? { version, state: 'ok' } : { version: '', state: 'failed', error: '未输出版本号' });
      },
    );
  });
}

/** 兼容旧调用：只取版本字符串，丢失失败原因（新代码请用 probeYtDlpVersionAsync）。 */
export function getYtDlpVersionAsync(bin: string): Promise<string> {
  return probeYtDlpVersionAsync(bin).then(result => result.version);
}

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

/** 版本探测结果缓存：key 为可执行文件路径 + 文件 mtime。
 *
 * yt-dlp 启动约 7–8 秒，不能每次请求都 fork 一次。
 * 用 mtime 而非固定 TTL：用户更新二进制后能立即感知，期间又不重复探测。
 */
interface ProbeCacheEntry {
  mtimeMs: number;
  version: string;
}

const versionCache = new Map<string, ProbeCacheEntry>();

/** 取文件 mtime；不存在或不可读时返回 -1（与「文件缺失」区分开）。 */
function getFileSizeKey(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return -1;
  }
}

/** 清除版本缓存；不传路径时清除全部（安装、更新、修改配置后调用）。 */
export function clearYtDlpProbeCache(path?: string): void {
  if (path) versionCache.delete(path);
  else versionCache.clear();
}

/**
 * 异步探测并缓存版本。
 *
 * 同一进程内并发请求会共享同一个 Promise，避免重复 fork。
 * 失败结果**不缓存**：探测失败可能是暂时的（超时、瞬时资源不足），
 * 缓存会让 UI 长期显示错误的「未安装」。
 */
const inflight = new Map<string, Promise<VersionProbeResult>>();

export function probeYtDlpVersion(bin: string): Promise<VersionProbeResult> {
  if (!bin) return Promise.resolve({ version: '', state: 'missing' });

  const mtime = getFileSizeKey(bin);
  const cached = versionCache.get(bin);
  if (cached && mtime >= 0 && cached.mtimeMs === mtime) {
    return Promise.resolve({ version: cached.version, state: 'ok' });
  }

  const running = inflight.get(bin);
  if (running) return running;

  const task = probeYtDlpVersionAsync(bin)
    .then(result => {
      // 只有成功结果才落缓存；mtime 以探测结束时的为准，避免探测期间文件被替换
      if (result.state === 'ok') versionCache.set(bin, { mtimeMs: getFileSizeKey(bin), version: result.version });
      return result;
    })
    .finally(() => {
      inflight.delete(bin);
    });

  inflight.set(bin, task);
  return task;
}

interface ProbeCandidate {
  path: string;
  source: YtDlpStatus['source'];
}

/** 按优先级构造候选路径：configured → managed → system。 */
function buildCandidates(configuredPath: string, managedPath: string): ProbeCandidate[] {
  const candidates: ProbeCandidate[] = [];
  if (configuredPath?.trim()) candidates.push({ path: configuredPath.trim(), source: 'configured' });
  if (managedPath !== configuredPath?.trim()) candidates.push({ path: managedPath, source: 'managed' });
  candidates.push({ path: 'yt-dlp', source: 'system' });
  return candidates;
}

/**
 * 检测 yt-dlp：configured → managed → system。
 *
 * managed 这一层是为了让「用户手动把 yt-dlp 放进 `<baseDir>/bin`」开箱即用，
 * 无需改配置或设环境变量。
 *
 * 同步版本会 fork 子进程（yt-dlp 启动需数秒），请优先使用 `probeYtDlpStatus`。
 */
export function getYtDlpStatus(configuredPath: string, cacheDir?: string): YtDlpStatus {
  const managedPath = getManagedYtDlpPath(cacheDir);
  const build = getYtDlpBuild();
  const candidates = buildCandidates(configuredPath, managedPath);

  for (const item of candidates) {
    if (item.source !== 'system' && !existsSync(item.path)) continue;
    const resolvedPath = item.source === 'system' ? resolveCommandPath(item.path) : item.path;
    const version = getYtDlpVersion(resolvedPath);
    if (!version) continue;

    return {
      available: true,
      version,
      path: resolvedPath,
      source: item.source,
      managedPath,
      managedExists: existsSync(managedPath),
      managedUpdatable: Boolean(build),
      platformSupported: Boolean(build),
    };
  }

  return {
    available: false,
    version: '',
    path: '',
    source: 'none',
    managedPath,
    managedExists: existsSync(managedPath),
    managedUpdatable: Boolean(build),
    platformSupported: Boolean(build),
    // 同步版不做细粒度失败区分，但至少标明「探测已结束」
    probeState: 'done',
  };
}

/**
 * 异步版本，不阻塞事件循环，并复用版本缓存。
 *
 * 请求链路上应始终使用这个版本。
 *
 * 只有当「所有候选路径都确定不存在」时，`probeState` 才是 `done`；
 * 只要有一个候选路径探测失败（超时/异常）且没有其他路径成功，
 * 结果就是 `failed`——此时不能断言用户未安装。
 */
export async function probeYtDlpStatus(configuredPath: string, cacheDir?: string): Promise<YtDlpStatus> {
  const managedPath = getManagedYtDlpPath(cacheDir);
  const build = getYtDlpBuild();
  const candidates = buildCandidates(configuredPath, managedPath);

  const base = {
    managedPath,
    managedExists: existsSync(managedPath),
    managedUpdatable: Boolean(build),
    platformSupported: Boolean(build),
  };

  const failures: string[] = [];

  for (const item of candidates) {
    if (item.source !== 'system' && !existsSync(item.path)) continue;
    const resolvedPath = item.source === 'system' ? resolveCommandPath(item.path) : item.path;
    const result = await probeYtDlpVersion(resolvedPath);

    if (result.state === 'ok') {
      return {
        ...base,
        available: true,
        version: result.version,
        path: resolvedPath,
        source: item.source,
        probeState: 'done',
      };
    }
    // 探测失败与「确定不存在」要分开：前者说明结果不可信
    if (result.state === 'failed') failures.push(`${resolvedPath}: ${result.error || '探测失败'}`);
  }

  return {
    ...base,
    available: false,
    version: '',
    path: '',
    source: 'none',
    probeState: failures.length ? 'failed' : 'done',
    probeError: failures.length ? failures.join('; ') : undefined,
  };
}

/** 从 SHA2-256SUMS 内容中取出指定资产的哈希。 */
export function parseSums(content: string, asset: string): string {
  for (const line of content.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line.trim());
    if (match && match[2] === asset) return match[1].toLowerCase();
  }
  return '';
}

async function fetchText(url: string): Promise<string> {
  const result = await request.req(url, null, { method: 'GET' }, true);
  try {
    const status = result.res.statusCode || 0;
    if (!isOkStatus(status)) throw new Error(`HTTP ${status}`);
    const chunks: Buffer[] = [];
    for await (const chunk of result.res) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    result.res.resume();
  }
}

/** 查询最新版本号；全部源失败时返回空串。 */
export function getLatestYtDlpTag(): Promise<string> {
  return Promise.any(
    getYtDlpLatestUrls().map(async url => {
      const text = await fetchText(url);
      const tag = JSON.parse(text)?.tag_name;
      if (typeof tag !== 'string' || !tag.trim()) throw new Error('invalid release response');
      return tag.trim();
    })
  ).catch(() => '');
}

/** 获取某版本的资产哈希；失败返回空串（调用方据此跳过校验）。 */
export async function getYtDlpSha256(release: string, asset: string): Promise<string> {
  try {
    for (const url of getYtDlpSumsUrls(release)) {
      try {
        const sums = await fetchText(url);
        const hash = parseSums(sums, asset);
        if (hash) return hash;
      } catch {
        // 换下一个镜像
      }
    }
  } catch {
    // 忽略：无校验和时不阻塞安装
  }
  return '';
}

export interface DownloadYtDlpOptions {
  url: string;
  targetPath: string;
  signal: AbortSignal;
  /** 期望的 SHA-256；为空时跳过校验 */
  expectedSha256?: string;
  onProgress?: (progress: YtDlpProgress) => void;
}

/**
 * 流式下载 yt-dlp 到目标路径。
 *
 * 与 ffmpeg 相同：GET 流式写盘、`.part` 断点续传、`If-Range` 校验、
 * 完成后原子 rename 并赋予可执行权限。yt-dlp 未压缩，无需解压。
 */
export async function downloadYtDlp(options: DownloadYtDlpOptions): Promise<string> {
  const { url, targetPath, signal, expectedSha256, onProgress } = options;
  const parsedUrl = new URL(url);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('下载地址仅支持 http/https');

  mkdirp(dirname(targetPath));
  const sourceHash = createHash('md5').update(url).digest('hex').slice(0, 10);
  const partPath = resolve(dirname(targetPath), `${basename(targetPath)}.${sourceHash}.part`);

  const report = (status: YtDlpProgress['status'], downloaded: number, size: number, message = '') => {
    onProgress?.({
      status,
      downloaded,
      size,
      percent: size > 0 ? Math.min(100, Math.round((downloaded * 100) / size)) : -1,
      speed: 0,
      message,
    });
  };

  // 下载句柄在拿到响应后才可用，因此只能先声明后赋值
  // biome-ignore lint/style/useConst: 在拿到响应后赋值
  let abortHandler: (() => void) | undefined;
  let existingSize = await fsPromises.stat(partPath).then(
    stat => stat.size,
    () => 0
  );

  let res: Awaited<ReturnType<typeof request.req>>['res'] | undefined;
  let total = 0;
  let downloaded = 0;
  let append = false;

  // 两次尝试：先续传，失败则从头下载
  for (let attempt = 0; attempt < 2; attempt++) {
    const useRange = attempt === 0 && existingSize > 0;
    const headers: Record<string, string> = {
      'user-agent': 'm3u8-dl/ytdlp-installer',
      accept: '*/*',
      'accept-encoding': 'identity',
    };
    if (useRange) headers.range = `bytes=${existingSize}-`;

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
    break;
  }

  if (!res) throw new Error('下载源未返回可下载内容');

  abortHandler = () => res?.destroy();
  if (signal.aborted) abortHandler();
  else signal.addEventListener('abort', abortHandler, { once: true });

  if (append) report('downloading', downloaded, total);
  const hash = createHash('sha256');

  res.on('data', (chunk: Buffer) => {
    downloaded += chunk.byteLength;
    hash.update(chunk);
    report('downloading', downloaded, total);
  });
  res.on('end', () => report('verifying', downloaded, total || downloaded));

  const dest = createWriteStream(partPath, { flags: append ? 'a' : 'w' });
  await pipeline(res, dest, { signal });

  const stat = await fsPromises.stat(partPath);
  // 独立可执行文件最小也有几十 MB；小于 1MB 基本可判定为下到错误页面
  if (stat.size < 1024 * 1024) {
    throw new Error('下载内容异常（文件过小），请更换下载源重试');
  }

  if (expectedSha256) {
    const actual = hash.digest('hex');
    if (actual !== expectedSha256.toLowerCase()) {
      report('error', downloaded, total, '校验和与官方发布不一致');
      throw new Error(`SHA-256 校验失败：期望 ${expectedSha256.slice(0, 12)}…，实际 ${actual.slice(0, 12)}…`);
    }
  }

  report('installing', downloaded, stat.size);
  await fsPromises.chmod(partPath, 0o755).catch((): void => void 0);
  renameSync(partPath, targetPath);

  report('done', downloaded, stat.size);
  return targetPath;
}
