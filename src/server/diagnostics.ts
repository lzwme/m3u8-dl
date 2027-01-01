import { promises as fsPromises } from 'node:fs';
import { arch, platform, release } from 'node:os';
import { resolve } from 'node:path';
import { getDirSummary, getLogDir } from '../lib/base-dir.js';
import { redactHeaderText } from '../lib/credentials.js';
import { headersToText } from '../lib/utils.js';
import type { AccountProfile, DiagnosticBundle, FfmpegStatus, YtDlpStatus } from '../types/contract.js';
import type { ServerRuntimeConfig } from './context.js';

/**
 * 需要脱敏的配置字段。
 *
 * 这些值一旦随 `/api/config` 或诊断包明文返回，任何能访问端口的人（或一次 XSS）
 * 都能拿走 Telegram bot token、webhook 地址与 aria2 密钥。
 */
const SENSITIVE_KEYS = new Set([
  'notifyTelegramToken',
  'notifyWebhookUrl',
  'notifyBarkUrl',
  'notifyFeishuUrl',
  'notifyWecomUrl',
  'aria2Secret',
]);

/** 需要脱敏的配置字段名 */
export const SENSITIVE_CONFIG_KEYS = SENSITIVE_KEYS;

/**
 * 生成用于返回给前端/诊断包的配置快照：敏感字段只回显是否有值，默认请求头脱敏。
 */
export function redactServerConfig(cfg: ServerRuntimeConfig) {
  const data: Record<string, unknown> = {
    ...cfg.dlOptions,
    ...cfg.webOptions,
    headers: redactHeaderText(headersToText(cfg.dlOptions.headers)),
  };
  delete data.cookies;
  const hasValue: Record<string, boolean> = {};
  for (const key of SENSITIVE_KEYS) {
    const value = data[key];
    hasValue[key] = typeof value === 'string' ? Boolean(value.trim()) : Boolean(value);
    data[key] = '';
  }
  return { data, hasValue };
}

/**
 * 脱敏单行日志中的凭证类片段。
 *
 * 日志本身不应打印请求头明文，但历史日志、第三方库输出或异常堆栈里仍可能夹带
 * Cookie/Authorization/Token，导出诊断包前做一次兜底过滤。
 */
export function redactLogLine(line: string) {
  const secretKeys = 'sessdata|bili_jct|dedeuserid|ac_time_value|subp|sub|access_token|refresh_token|token|secret|password';
  return (
    line
      // 整头/整字段匹配：兼容 JSON 形态的带引号 key（如 `"cookie": "..."`）
      .replace(/(["']?(?:set-cookie|cookie|proxy-authorization|authorization)["']?\s*[:=]\s*)["']?[^\r\n]*/gi, '$1***')
      // `key=value` / `key: value` / `"key": "value"` 形态
      .replace(new RegExp(`(["']?\\b(?:${secretKeys})\\b["']?\\s*[:=]\\s*)(?:"[^"]*"|'[^']*'|[^\\s,;&}"']*)`, 'gi'), '$1***')
      // 结构化 Cookie 对象：`{ name: 'SESSDATA', value: '...' }`
      .replace(
        new RegExp(
          `((?:["']?(?:name|key)["']?\\s*[:=]\\s*)["'](?:${secretKeys})["']\\s*,\\s*["']?(?:value|token|secret)["']?\\s*[:=]\\s*["'])[^"']*(["'])`,
          'gi'
        ),
        '$1***$2'
      )
  );
}

const MAX_LOG_BYTES = 256 * 1024;
const DEFAULT_LOG_LINES = 200;

/** 读取日志目录中最新的日志文件尾部若干行 */
export async function readRecentLogs(logDir = getLogDir(), maxLines = DEFAULT_LOG_LINES): Promise<DiagnosticBundle['logs']> {
  try {
    const entries = await fsPromises.readdir(logDir, { withFileTypes: true });
    const files = entries
      .filter(entry => entry.isFile() && entry.name.endsWith('.log'))
      .map(entry => entry.name)
      .sort()
      .reverse();
    const file = files[0];
    if (!file) return { dir: logDir, file: '', lines: [] };

    const fullPath = resolve(logDir, file);
    const stat = await fsPromises.stat(fullPath);
    const start = Math.max(0, stat.size - MAX_LOG_BYTES);
    const length = stat.size - start;
    const handle = await fsPromises.open(fullPath, 'r');
    try {
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, start);
      const lines = buffer.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-maxLines).map(redactLogLine);
      return { dir: logDir, file, lines };
    } finally {
      await handle.close();
    }
  } catch {
    return { dir: logDir, file: '', lines: [] };
  }
}

export interface DiagnosticBundleOptions {
  version: string;
  cfg: ServerRuntimeConfig;
  host: string;
  port: number;
  tokenConfigured: boolean;
  /** 已脱敏的任务快照（`TaskStore.cloneForClient()` 的形态） */
  tasks: Record<string, unknown>[];
  accounts: AccountProfile[];
  ffmpeg: FfmpegStatus;
  ytDlp: YtDlpStatus;
  logDir?: string;
  maxLogLines?: number;
}

/**
 * 生成一键诊断包：环境信息 + 脱敏配置 + 工具状态 + 任务快照 + 账号概要 + 最近日志。
 *
 * 诊断包用于排障反馈，任何字段都不能包含 Cookie/Token 明文。
 */
export async function buildDiagnosticBundle(options: DiagnosticBundleOptions): Promise<DiagnosticBundle> {
  const { data, hasValue } = redactServerConfig(options.cfg);
  const logs = await readRecentLogs(options.logDir, options.maxLogLines);

  return {
    generatedAt: new Date().toISOString(),
    app: {
      version: options.version || '',
      node: process.version,
      platform: platform(),
      arch: arch(),
      release: release(),
    },
    env: {
      host: options.host,
      port: options.port,
      tokenConfigured: options.tokenConfigured,
      dirs: getDirSummary(),
    },
    tools: {
      ffmpeg: options.ffmpeg,
      ytDlp: options.ytDlp,
    },
    config: { ...data, sensitiveHasValue: hasValue },
    tasks: options.tasks,
    accounts: options.accounts,
    logs,
  };
}
