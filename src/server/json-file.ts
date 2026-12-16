import { existsSync, promises as fsPromises, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { mkdirp } from '@lzwme/fe-utils';

/** 读取 JSON 文件（同步）。文件不存在或内容为空时返回 `undefined`，解析失败抛错。 */
export function readJsonFileSync<T = unknown>(filepath: string): T | undefined {
  if (!existsSync(filepath)) return undefined;
  const content = readFileSync(filepath, 'utf8');
  if (!content.trim()) return undefined;
  return JSON.parse(content) as T;
}

/** 读取 JSON 文件（异步）。文件不存在或内容为空时返回 `undefined`，解析失败抛错。 */
export async function readJsonFile<T = unknown>(filepath: string): Promise<T | undefined> {
  let content: string;
  try {
    content = await fsPromises.readFile(filepath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  if (!content.trim()) return undefined;
  return JSON.parse(content) as T;
}

/** 原子写入 JSON 文件（同步）：先写临时文件再 rename，避免半截文件。 */
export function writeJsonFileSyncAtomic(filepath: string, data: unknown, indent = 2) {
  mkdirp(dirname(filepath));
  const tmpFile = `${filepath}.${process.pid}.tmp`;
  writeFileSync(tmpFile, JSON.stringify(data, null, indent));
  renameSync(tmpFile, filepath);
}

/** 原子写入 JSON 文件（异步）：先写临时文件再 rename，避免半截文件。 */
export async function writeJsonFileAtomic(filepath: string, data: unknown, indent = 2) {
  mkdirp(dirname(filepath));
  const tmpFile = `${filepath}.${process.pid}.tmp`;
  await fsPromises.writeFile(tmpFile, JSON.stringify(data, null, indent));
  await fsPromises.rename(tmpFile, filepath);
}
