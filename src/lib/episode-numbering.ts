import { extname } from 'node:path';
import type { M3u8DLOptions } from '../types/m3u8.js';

/** 剧集编号规则的上下文 */
export interface EpisodeNumberingContext {
  /** 本次提交涉及的 url 数量 */
  totalUrls: number;
  /** 当前 url 展开出的源数量 */
  totalSources: number;
  /** 当前源在本次提交中的序号，从 0 开始，跨 url 连续递增 */
  offset: number;
}

/**
 * 应用剧集编号与文件名后缀。
 *
 * CLI 批量下载（`src/m3u8-batch-download.ts`）与服务端 `/api/download`
 * 共用这一份规则，避免两边编号漂移：
 * - 集号在「整个提交列表」内连续递增（offset 每展开一个源 +1）
 * - 仅当列表含多个 url、或单个 url 展开出多个源时，才调整集号与文件名后缀
 * - 文件名后缀为 `-N`，N 是该集在列表中的序号（从 1 开始）
 *
 * 返回新的选项对象，不修改传入的 `options`。
 */
export function applyEpisodeNumbering(options: M3u8DLOptions, ctx: EpisodeNumberingContext): M3u8DLOptions {
  const result: M3u8DLOptions = {
    ...options,
    library: options.library ? { ...options.library } : undefined,
  };

  if ((ctx.totalUrls > 1 || ctx.totalSources > 1) && result.library) {
    result.library.episode = (Number(options.library?.episode) || 1) + ctx.offset;
  }

  if (ctx.totalSources > 1 && result.filename) {
    const ext = extname(result.filename);
    const name = ext ? result.filename.slice(0, -ext.length) : result.filename;
    result.filename = `${name}-${ctx.offset + 1}${ext}`;
  }

  return result;
}
