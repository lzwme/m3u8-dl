import { execFile } from 'node:child_process';
import { promises as fsPromises } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveYtDlpExecutable } from '../video-parser/parsers/ytdlp-parser.js';
import { type CookieEntry, domainMatches, parseCookieText } from './credentials.js';
import { getLang, t } from './i18n.js';

export interface ReadBrowserCookiesOptions {
  /** yt-dlp 的 `--cookies-from-browser` 参数，如 `chrome`、`edge`、`firefox:default` */
  browser: string;
  /** 用于触发 yt-dlp 加载 Cookie 的站点地址 */
  url: string;
  /** 只保留该域（含子域）的 Cookie */
  domain: string;
  /** yt-dlp 可执行文件路径；缺省按 configured → managed → system 探测 */
  executable?: string;
  /** 超时（毫秒）。macOS 钥匙串授权弹窗会让进程挂住，必须有上限 */
  timeout?: number;
}

const DEFAULT_TIMEOUT = 30_000;

/** 只保留匹配目标域的 Cookie，避免把浏览器里的其它站点登录态带入账号库 */
export function filterCookiesByDomain(cookies: CookieEntry[], domain: string) {
  const target = String(domain || '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  if (!target) return [];
  return cookies.filter(cookie => {
    const cookieDomain = String(cookie.domain || '')
      .trim()
      .toLowerCase()
      .replace(/^\./, '');
    return domainMatches(cookieDomain, target);
  });
}

/**
 * 借助 yt-dlp 读取本机浏览器中的站点 Cookie。
 *
 * yt-dlp 已实现各浏览器的 Cookie 库拷贝与解密（Chromium 系 / Firefox / Safari），
 * 这里只做三件事：调用它导出 Netscape 文件、按站点域过滤、立即删除临时文件。
 *
 * 已知限制：macOS 首次访问会弹出钥匙串授权，Windows 新版 Chrome 需要 App-Bound 解密，
 * 因此必须有超时与可读错误，且只作为显式可选能力（`--from-browser`），不默认开启。
 */
export async function readBrowserCookies(options: ReadBrowserCookiesOptions): Promise<CookieEntry[]> {
  const lang = getLang();
  const executable = resolveYtDlpExecutable(options.executable);
  const dir = await fsPromises.mkdtemp(join(tmpdir(), 'm3u8dl-browser-cookies-'));
  const file = join(dir, 'cookies.txt');

  try {
    // yt-dlp 以写模式打开但不会重设权限：预创建为 0600，避免明文 Cookie 曾以默认权限落盘
    await fsPromises.writeFile(file, '', { mode: 0o600 });
    let exitFailure = '';
    await new Promise<void>((resolve, reject) => {
      execFile(
        executable,
        [
          '--cookies-from-browser',
          options.browser,
          // yt-dlp 退出时会把 Cookie jar 写回该文件
          '--cookies',
          file,
          '--simulate',
          '--skip-download',
          '--no-warnings',
          // 站点解析失败不影响 Cookie 导出
          '--ignore-errors',
          '--',
          options.url,
        ],
        { timeout: options.timeout || DEFAULT_TIMEOUT, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
        (error, _stdout, stderr) => {
          if (!error) resolve();
          // 退出码非 0 可能是站点解析失败，只要文件写出来了就继续
          else if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            reject(new Error(t('ytdlp.notFound', lang, { executable })));
          } else if ((error as { killed?: boolean }).killed) {
            reject(new Error(t('account.error.browserCookiesTimeout', lang)));
          } else {
            // 非超时/非缺失错误（如钥匙串拒绝、App-Bound 解密失败）先记录，
            // 若 yt-dlp 仍成功导出 Cookie 则忽略；文件为空时用于给出可读错误
            const detail = [stderr, (error as Error).message].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
            exitFailure = detail.slice(0, 300) || String((error as { code?: string }).code || 'unknown');
            resolve();
          }
        }
      );
    });

    const content = await fsPromises.readFile(file, 'utf8').catch(() => '');
    if (!content.trim()) {
      throw new Error(
        exitFailure ? t('account.error.browserCookiesFailed', lang, { detail: exitFailure }) : t('account.error.browserCookiesEmpty', lang)
      );
    }

    return filterCookiesByDomain(parseCookieText(content, options.domain), options.domain);
  } finally {
    await fsPromises.rm(dir, { recursive: true, force: true }).catch((): void => undefined);
  }
}
