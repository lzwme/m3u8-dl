import { promises as fsPromises } from 'node:fs';
import { extname, resolve } from 'node:path';
import { isWithinRoot } from './safe-path.js';

export interface LocatedFile {
  /** realpath 后的绝对路径，可直接读取 */
  filepath: string;
  /** 小写扩展名（不含点），无扩展名时为 m3u8 */
  ext: string;
}

/**
 * 在允许的根目录内定位要提供的文件。
 *
 * 注意：`requestPath` 必须是**已完成一次 URI 解码**的路径（如 Express 的 `req.params[0]`）。
 * 这里不再做 `decodeURIComponent`，否则文件名中的字面 `%`（如 `50% off.mp4`）会被二次解码而报错。
 * 因此双重编码在边界解码一次后仍是字面 `%2e%2e` 目录名，不会被当成 `..`。
 *
 * 允许根目录内的绝对路径（前端 localVideo 是绝对路径）与相对路径；四个必须防住的点：
 * 1. 路径穿越：`..` 片段与反斜杠变体
 * 2. 前缀误判：`/data/downloads2` 不能命中 `/data/downloads`
 * 3. 符号链接逃逸：目标 realpath 后仍需在根目录 realpath 内
 * 4. 根外的绝对路径与盘符路径：一律拒绝
 *
 * 只有真实存在的文件才会返回；返回的路径一定是 realpath 后的规范路径。
 */
export async function resolveFileWithinRoots(requestPath: string, allowedRoots: string[]): Promise<LocatedFile | undefined> {
  if (typeof requestPath !== 'string' || !requestPath) return undefined;

  const decoded = requestPath;
  if (decoded.includes('\0')) return undefined;
  // 任何一段是 `..` 都拒绝（兼容反斜杠分隔符）
  if (decoded.split(/[\\/]/).some(segment => segment === '..')) return undefined;
  // 拒绝盘符相对路径（C:foo）与反斜杠根路径（\foo、\\server\share）等歧义写法；
  // 带分隔符的盘符绝对路径（C:\...）允许，随后仍需通过根目录包含校验
  if (/^[a-zA-Z]:(?![\\/])/.test(decoded) || decoded.startsWith('\\')) return undefined;

  const isAbsoluteInput = decoded.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(decoded);

  // 无扩展名时按 m3u8 处理
  let ext = extname(decoded).slice(1).toLowerCase();
  if (!ext) ext = 'm3u8';

  for (const root of allowedRoots) {
    if (!root) continue;

    // 根目录自身可能是软链（macOS 的 /var → /private/var、用户目录软链等），必须先取 realpath
    let realRoot: string;
    try {
      realRoot = await fsPromises.realpath(root);
    } catch {
      realRoot = resolve(root);
    }
    const lexicalRoot = resolve(root);

    // 绝对路径可能仍带未解析的软链前缀（如 /var/...），这里先用词法根或 realRoot 做预筛，
    // 最终安全边界统一由下方 realpath 后的 isWithinRoot(realRoot, real) 保证。
    const candidate = isAbsoluteInput ? resolve(decoded) : resolve(realRoot, decoded);
    if (!isWithinRoot(realRoot, candidate) && !isWithinRoot(lexicalRoot, candidate)) continue;

    let target = candidate;
    if (!(await isFile(target))) {
      const withExt = `${candidate}.${ext}`;
      if (!(await isFile(withExt))) continue;
      target = withExt;
    }

    // 符号链接可能指向根目录之外
    let real: string;
    try {
      real = await fsPromises.realpath(target);
    } catch {
      continue;
    }
    if (!isWithinRoot(realRoot, real)) continue;
    if (!(await isFile(real))) continue;

    return { filepath: real, ext };
  }

  return undefined;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await fsPromises.stat(path)).isFile();
  } catch {
    return false;
  }
}
