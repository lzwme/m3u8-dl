import { existsSync, statSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { mkdirp } from '@lzwme/fe-utils';
import type { M3u8DLOptions, M3u8DLResult } from '../types/m3u8.js';
import { parseSpeedLimit } from './speed-limiter.js';
import { createHttpError, logger } from './utils.js';

interface Aria2Status {
  status: 'active' | 'waiting' | 'paused' | 'error' | 'complete' | 'removed';
  totalLength?: string;
  completedLength?: string;
  downloadSpeed?: string;
  errorCode?: string;
  errorMessage?: string;
  files?: Array<{ path: string }>;
}

interface Aria2RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

type ProgressReporter = (info: { size: number; downloaded: number; percent: number; speed: number }) => void | boolean;

function createAria2Client(rpcUrl: string, secret?: string) {
  let requestId = 0;

  return async function call<T>(method: string, params: unknown[] = []): Promise<T> {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `m3u8-dl-${++requestId}`,
        method,
        params: secret ? [`token:${secret}`, ...params] : params,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw createHttpError(response.status);

    const payload = (await response.json()) as Aria2RpcResponse<T>;
    if (payload.error) throw new Error(`aria2 ${method}: ${payload.error.message} (${payload.error.code})`);
    return payload.result;
  };
}

/** 通过 aria2 JSON-RPC 下载普通文件，进度与暂停语义和内置下载器保持一致 */
export async function aria2Download(
  url: string,
  filepath: string,
  headers: Record<string, string>,
  options: M3u8DLOptions,
  onProgress: ProgressReporter
): Promise<M3u8DLResult> {
  // aria2 下载中的目标文件已经落盘，需结合控制文件判断是否仍为未完成任务，否则暂停后会被误当成已完成
  if (existsSync(filepath) && !existsSync(`${filepath}.aria2`) && !options.force) {
    const size = statSync(filepath).size;
    onProgress({ size, downloaded: size, percent: 100, speed: 0 });
    return { filepath, size, isExist: true };
  }

  mkdirp(dirname(filepath));
  const rpc = createAria2Client(options.aria2RpcUrl || 'http://127.0.0.1:6800/jsonrpc', options.aria2Secret);
  const connections = String(Math.max(1, Math.min(Number(options.threadNum) || 4, 16)));
  const rpcOptions: Record<string, string | string[]> = {
    dir: dirname(filepath),
    out: basename(filepath),
    header: Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
    split: connections,
    'max-connection-per-server': connections,
    continue: 'true',
    'auto-file-renaming': 'false',
    'allow-overwrite': options.force ? 'true' : 'false',
  };
  const maxSpeed = parseSpeedLimit(options.maxSpeed);
  if (maxSpeed > 0) rpcOptions['max-download-limit'] = String(Math.round(maxSpeed));

  const gid = await rpc<string>('aria2.addUri', [[url], rpcOptions]);
  const removeRemoteTask = async () => {
    try {
      await rpc<string>('aria2.forceRemove', [gid]);
    } catch (error) {
      logger.warn('[aria2]清理远程任务失败:', (error as Error)?.message || error);
    }
  };

  try {
    while (true) {
      const status = await rpc<Aria2Status>('aria2.tellStatus', [
        gid,
        ['status', 'totalLength', 'completedLength', 'downloadSpeed', 'errorCode', 'errorMessage', 'files'],
      ]);
      const size = Number(status.totalLength) || 0;
      const downloaded = Number(status.completedLength) || 0;
      const speed = Number(status.downloadSpeed) || 0;
      const percent = status.status === 'complete' ? 100 : size ? (downloaded / size) * 100 : -1;
      const shouldContinue = onProgress({ size, downloaded, percent, speed });

      if (shouldContinue === false || status.status === 'removed') {
        await removeRemoteTask();
        return { filepath: '', size: downloaded, isExist: false, paused: true };
      }
      if (status.status === 'complete') {
        return { filepath: status.files?.[0]?.path || filepath, size: size || downloaded, isExist: false };
      }
      if (status.status === 'error') {
        throw new Error(`aria2 download failed: ${status.errorMessage || status.errorCode || 'unknown error'}`);
      }

      await new Promise(resolve => setTimeout(resolve, 500));
    }
  } catch (error) {
    await removeRemoteTask();
    throw error;
  }
}
