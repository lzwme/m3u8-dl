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
 * 四个必须防住的点：
 * 1. 编码穿越：`%2e%2e%2f` 解码后是 `../`
 * 2. 前缀误判：`/data/downloads2` 不能命中 `/data/downloads` 的前缀
 * 3. 符号链接逃逸：根目录内的软链可以指向根目录之外，realpath 后需重新判定
 * 4. 绝对路径与盘符：直接拒绝，不依赖根目录拼接
 *
 * 只有真实存在的文件才会返回；返回的路径一定是 realpath 后的规范路径。
 */
export async function resolveFileWithinRoots(requestPath: string, allowedRoots: string[]): Promise<LocatedFile | undefined> {
  if (typeof requestPath !== 'string' || !requestPath) return undefined;

  // 二次编码（%252e）需要再解一次；解码失败说明输入本身非法
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return undefined;
  }

  // NUL 会截断 C 侧路径
  if (decoded.includes('\0')) return undefined;
  // 绝对路径与盘符：不依赖「拼到根目录上」来保证安全
  if (decoded.startsWith('/') || /^[a-zA-Z]:/.test(decoded)) return undefined;
  // 任何一段是 `..` 都拒绝，包括编码后的
  if (decoded.split(/[\\/]/).some(segment => segment === '..')) return undefined;

  // 无扩展名时按 m3u8 处理；必须在路径校验之后，避免用扩展名掩盖越界
  let ext = extname(decoded).slice(1).toLowerCase();
  if (!ext) ext = 'm3u8';

  for (const root of allowedRoots) {
    if (!root) continue;

    // 根目录自身可能是软链（macOS 的 /var → /private/var、用户目录软链等），
    // 必须先取 realpath，否则 realpath 后的目标路径永远「不在」词法根目录内。
    let realRoot: string;
    try {
      realRoot = await fsPromises.realpath(root);
    } catch {
      // 根目录不存在时退化为词法路径，后续 isFile 会自然失败
      realRoot = resolve(root);
    }

    const candidate = resolve(realRoot, decoded);
    if (!isWithinRoot(realRoot, candidate)) continue;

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
