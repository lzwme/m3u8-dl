import { isAbsolute, parse, relative, resolve, sep } from 'node:path';

/**
 * 文件名与保存目录的边界校验。
 *
 * 背景：`filename` 可以来自用户输入（WebUI / CLI / `url|filename` 语法），
 * `saveDir` 可由 `/api/config` 修改。直接 `resolve(saveDir, filename)` 时，
 * 形如 `../../etc/x`、`/abs/path`、带控制字符的名字都能逃出保存目录。
 *
 * 这里提供两个原语：
 * - `sanitizeFilename`：把用户给的「文件名」规整成单层安全名字
 * - `resolveWithin`：在给定根目录内解析出最终路径，越界即抛错
 */

/** Windows 与 POSIX 都不允许出现在文件名中的字符（不含控制字符，另行处理） */
const ILLEGAL_CHARS = /[<>:"/\\|?*]/g;
/** 连续空白 */
const MULTI_SPACE = /\s+/g;

export interface SanitizeFilenameOptions {
  /** 允许的最大字符数（按码点计），默认 120 */
  maxLength?: number;
  /** 全部非法时的兜底名 */
  fallback?: string;
}

/**
 * 规整用户提供的文件名。
 *
 * 只做「单层文件名」的清理，不处理路径分隔——路径分隔一律被替换，
 * 因此调用方无需再判断 `../`。保留中文、扩展名与点号（但去掉末尾点空格，
 * Windows 会静默裁掉它们，导致实际文件名与预期不一致）。
 */
export function sanitizeFilename(input: string | undefined, options: SanitizeFilenameOptions = {}): string {
  const { maxLength = 120, fallback = 'download' } = options;
  if (!input || typeof input !== 'string') return fallback;

  let name = Array.from(input)
    // 控制字符一律丢弃：NUL 会截断 C 侧路径，其余控制字符在终端与日志里会乱码
    .filter(char => char.charCodeAt(0) >= 0x20)
    .join('')
    // 路径分隔符与盘符等一律替换，确保结果是单层名字
    .replace(ILLEGAL_CHARS, '_')
    .replace(MULTI_SPACE, ' ')
    .trim()
    // Windows 会静默去掉末尾的点与空格
    .replace(/[.\s]+$/, '');

  // 纯点号名字（`.`、`..`）在文件系统里有特殊含义
  if (!name || /^\.+$/.test(name)) return fallback;
  // 全是替换符号（如 `???` → `___`）时同样视为无效，否则用户会看到无意义文件名
  if (!/[^\s_]/.test(name)) return fallback;

  // 按码点截断，避免把代理对切断
  const chars = Array.from(name);
  if (chars.length > maxLength) {
    // 优先保留扩展名：`verylongname...mp4` 截成 `verylongn....mp4`
    const ext = getExtension(name);
    // 扩展名本身可能已超预算，此时只能截断整体，避免产出超长文件名
    const headBudget = Math.max(1, maxLength - ext.length);
    const head = chars
      .slice(0, headBudget)
      .join('')
      .replace(/[.\s]+$/, '');
    name = Array.from(`${head}${ext}`).slice(0, maxLength).join('');
  }

  return name || fallback;
}

/** 取扩展名（含点），与 node:path 的 extname 行为一致但只认最后一个点 */
function getExtension(name: string): string {
  const index = name.lastIndexOf('.');
  if (index <= 0) return '';
  const ext = name.slice(index);
  return ext.length <= 16 ? ext : '';
}

/**
 * 判断解析后的路径是否仍在根目录内。
 *
 * 用 `relative` 而不是 `startsWith`：后者会被 `/data/downloads2` 命中
 * `/data/downloads` 的前缀。
 */
export function isWithinRoot(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  if (!rel) return true;
  return !rel.startsWith('..') && !isAbsolute(rel);
}

/**
 * 在根目录内解析相对路径。
 *
 * 允许相对子目录（如媒体库模板产生的 `剧集/Season 01/xxx.mp4`），
 * 但拒绝绝对路径与任何逃出根目录的片段。
 */
export function resolveWithin(root: string, relativePath: string): string {
  const target = resolve(root, relativePath);
  if (!isWithinRoot(root, target)) {
    throw new Error(`路径超出允许的目录：${relativePath}`);
  }
  return target;
}

/**
 * 清洗「可能带子目录」的相对文件名。
 *
 * 媒体库模板会产生 `剧集/Season 01/xxx.mp4` 这样的相对路径，因此这里按 `/`
 * 分段清洗：每段单独走 `sanitizeFilename`，拒绝 `..`、绝对路径与盘符。
 * 返回值始终是相对路径，可直接交给 `resolveWithin`。
 */
export function sanitizeRelativePath(input: string | undefined, options: SanitizeFilenameOptions = {}): string {
  if (!input || typeof input !== 'string') return sanitizeFilename(undefined, options);

  // 统一分隔符，Windows 下用户可能输入反斜杠
  const normalized = input.replace(/\\/g, '/').trim();
  if (!normalized) return sanitizeFilename(undefined, options);

  // 绝对路径、盘符、UNC 一律拒绝
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`文件名不能是绝对路径：${input}`);
  }

  const parts = normalized.split('/').filter(part => part && part !== '.');
  if (!parts.length) return sanitizeFilename(undefined, options);
  if (parts.some(part => part === '..')) {
    throw new Error(`文件名不能包含上级目录：${input}`);
  }

  return parts.map(part => sanitizeFilename(part, options)).join('/');
}

/**
 * 校验并规范化保存目录。
 *
 * 空值返回 undefined，由调用方回退到默认目录。绝对路径与 `~` 均原样接受，
 * 因为保存目录本身就是用户要写入的根。
 */
export function normalizeSaveDir(saveDir: string | undefined): string | undefined {
  if (!saveDir || typeof saveDir !== 'string') return undefined;
  const trimmed = saveDir.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('\0')) throw new Error('保存目录包含非法字符');
  return trimmed;
}

export { parse as parsePath, sep as pathSep };
