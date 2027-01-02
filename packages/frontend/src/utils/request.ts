// biome-ignore-all lint/suspicious/noExplicitAny: any is used for compatibility

import { detectBrowserLanguage, i18n } from '@/i18n';
import type {
  AccountInput,
  AccountProfile,
  AccountQrCode,
  AccountQrPollResult,
  AdFilterStats,
  ApiResponse,
  DownloadSubmitResponse,
  FfmpegLatestRelease,
  FfmpegSource,
  FfmpegStatus,
  M3u8UrlsResponse,
  OperationResponse,
  QueueStatus,
  YtDlpSource,
  YtDlpStatus,
} from '@/types/api';
import type { DownloadConfig } from '@/types/config';
import type { DownloadTask, DownloadTaskOptions } from '@/types/task';

const BASE_URL = '';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: any;
}

/**
 * 获取当前选择的语言
 * @returns 当前语言代码，默认为 'en'
 */
function getCurrentLanguage(): string {
  if (typeof window === 'undefined') return 'en';

  try {
    return i18n.global.locale.value;
  } catch {
    // i18n 实例可能未初始化，继续使用回退方案
    return detectBrowserLanguage();
  }
}

function getHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (token) {
    headers.authorization = token;
  }
  return headers;
}

/**
 * 为 URL 添加 lang 查询参数
 * @param url 原始 URL
 * @returns 添加了 lang 参数的 URL
 */
function addLangParam(url: string): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}lang=${getCurrentLanguage()}`;
}

export async function request<T = any>(url: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { method = 'GET', headers = {}, body } = options;
  const token = localStorage.getItem('token') || '';

  try {
    const response = await fetch(addLangParam(`${BASE_URL}${url}`), {
      method,
      headers: { ...getHeaders(token), ...headers },
      body: typeof body === 'string' ? body : body ? JSON.stringify(body) : undefined,
    });

    const data: ApiResponse<T> = await response.json();

    if (data.code) {
      console.error(`[${url}] 请求失败:`, data.message);
      return data;
    }

    return data;
  } catch (error) {
    console.error(`请求失败: ${url}`, error);
    return {
      code: -1,
      message: error instanceof Error ? error.message : '请求失败',
    };
  }
}

export function get<T = any>(url: string): Promise<ApiResponse<T>> {
  return request<T>(url, { method: 'GET' });
}

export function post<T = any>(url: string, data?: any): Promise<ApiResponse<T>> {
  return request<T>(url, { method: 'POST', body: data });
}

export function patch<T = any>(url: string, data?: any): Promise<ApiResponse<T>> {
  return request<T>(url, { method: 'PATCH', body: data });
}

export function del<T = any>(url: string): Promise<ApiResponse<T>> {
  return request<T>(url, { method: 'DELETE' });
}

/**
 * 获取配置
 * @returns 配置对象，如果请求失败则返回空对象
 */
export async function fetchConfig(): Promise<DownloadConfig> {
  const result = await get<DownloadConfig>('/api/config');
  if (result.code === 0 && result.data) {
    return result.data;
  }
  return {} as DownloadConfig;
}

/**
 * 更新配置
 */
export async function updateConfig(config: Partial<DownloadConfig>): Promise<OperationResponse> {
  return post<never>('/api/config', config) as Promise<OperationResponse>;
}

/**
 * 获取任务列表
 * @returns 任务对象字典，key 为 URL，value 为任务信息
 */
export async function fetchTasks(): Promise<Record<string, DownloadTask>> {
  const result = await get<Record<string, DownloadTask>>('/api/tasks');
  // 确保返回的是任务字典，如果 data 为空则返回空对象
  if (result.code === 0 && result.data) {
    return result.data;
  }
  // 如果请求失败或 data 为空，返回空对象
  return {};
}

/**
 * 开始下载
 *
 * 响应附带逐项结果（`results`）：存在失败项时可据此展示明细并只重试失败项。
 */
export async function startDownload(list: Array<DownloadTaskOptions & { url: string }>): Promise<DownloadSubmitResponse> {
  return post<never>('/api/download', { list }) as Promise<DownloadSubmitResponse>;
}

/**
 * 暂停下载
 */
export async function pauseDownload(urls: string[], all = false): Promise<OperationResponse> {
  return post<never>('/api/pause', { urls, all }) as Promise<OperationResponse>;
}

/**
 * 恢复下载
 */
export async function resumeDownload(urls: string[], all = false): Promise<OperationResponse> {
  return post<never>('/api/resume', { urls, all }) as Promise<OperationResponse>;
}

/**
 * 删除下载
 */
export async function deleteDownload(urls: string[], deleteCache = true, deleteVideo = true): Promise<OperationResponse> {
  return post<never>('/api/delete', { urls, deleteCache, deleteVideo }) as Promise<OperationResponse>;
}

/**
 * 重命名下载文件
 */
export async function renameDownload(url: string, newFilename: string): Promise<OperationResponse> {
  return post<never>('/api/rename', { url, newFilename }) as Promise<OperationResponse>;
}

/**
 * 获取 M3U8 URLs
 * @param url 视频播放页地址
 * @param headers 自定义请求头
 * @param subUrlRegex 子页面 URL 正则表达式（可选）
 * @param accountId 站点账号 id（可选），用于携带登录态抓取页面
 * @returns M3U8 URLs 数组，格式为 [url, filename] 的元组数组
 */
export async function getM3u8Urls(url: string, headers?: string, subUrlRegex?: string, accountId?: string): Promise<M3u8UrlsResponse> {
  return post<Array<[string, string]>>('/api/getM3u8Urls', { url, headers, subUrlRegex, accountId }) as Promise<M3u8UrlsResponse>;
}

/** 下载前广告预检：只解析播放列表，不下载分片 */
export async function previewAdFilter(url: string, headers?: string, accountId?: string): Promise<ApiResponse<AdFilterStats>> {
  return post<AdFilterStats>('/api/ads/preview', { url, headers, accountId });
}

/**
 * 获取队列状态
 */
export async function getQueueStatus(): Promise<QueueStatus> {
  const result = await get<QueueStatus>('/api/queue/status');
  if (result.code === 0 && result.data) {
    return result.data;
  }
  return {
    queueLength: 0,
    activeDownloads: [],
    maxConcurrent: 5,
  };
}

/**
 * 清空队列
 */
export async function clearQueue(): Promise<OperationResponse> {
  return post<never>('/api/queue/clear', {}) as Promise<OperationResponse>;
}

/** 检测 ffmpeg 当前状态 */
export async function fetchFfmpegStatus(): Promise<FfmpegStatus> {
  const result = await get<FfmpegStatus>('/api/ffmpeg/status');
  return result.data || ({} as FfmpegStatus);
}

/** 获取 ffmpeg 下载源列表 */
export async function fetchFfmpegSources(): Promise<FfmpegSource[]> {
  const result = await get<FfmpegSource[]>('/api/ffmpeg/sources');
  return result.data || [];
}

/** 校验用户手动填写的 ffmpeg 路径 */
export async function checkFfmpegPath(path: string): Promise<{ data?: FfmpegStatus; message?: string; code: number }> {
  return post<FfmpegStatus>('/api/ffmpeg/check', { path });
}

/** 开始按需下载 ffmpeg（进度通过 WebSocket ffmpegProgress 广播） */
export async function downloadFfmpeg(options: { sourceId?: string; url?: string; release?: string }): Promise<OperationResponse> {
  return post<never>('/api/ffmpeg/download', options) as Promise<OperationResponse>;
}

/** 取消 ffmpeg 下载 */
export async function cancelFfmpegDownload(): Promise<OperationResponse> {
  return post<never>('/api/ffmpeg/cancel', {}) as Promise<OperationResponse>;
}

/** 查询 ffmpeg-static 最新版本 tag（含在线查询是否成功） */
export async function fetchLatestFfmpegRelease(): Promise<FfmpegLatestRelease | null> {
  const result = await get<FfmpegLatestRelease>('/api/ffmpeg/latest');
  return result.code === 0 && result.data?.release ? result.data : null;
}

/** 获取 yt-dlp 检测状态 */
export async function fetchYtDlpStatus(): Promise<YtDlpStatus> {
  const result = await get<YtDlpStatus>('/api/ytdlp/status');
  return result.data || ({} as YtDlpStatus);
}

/** 获取 yt-dlp 下载源列表 */
export async function fetchYtDlpSources(release?: string): Promise<YtDlpSource[]> {
  const query = release ? `?release=${encodeURIComponent(release)}` : '';
  const result = await get<YtDlpSource[]>(`/api/ytdlp/sources${query}`);
  return result.data || [];
}

/** 校验用户手动填写的 yt-dlp 路径 */
export async function checkYtDlpPath(path: string): Promise<{ data?: YtDlpStatus; message?: string; code: number }> {
  return post<YtDlpStatus>('/api/ytdlp/check', { path });
}

/** 开始按需下载 yt-dlp（进度通过 WebSocket ytdlpProgress 广播） */
export async function downloadYtDlp(options: { sourceId?: string; url?: string; release?: string }): Promise<OperationResponse> {
  return post<never>('/api/ytdlp/download', options) as Promise<OperationResponse>;
}

/** 取消 yt-dlp 下载 */
export async function cancelYtDlpDownload(): Promise<OperationResponse> {
  return post<never>('/api/ytdlp/cancel', {}) as Promise<OperationResponse>;
}

/** 查询 yt-dlp 最新版本 tag（含在线查询是否成功） */
export async function fetchLatestYtDlpRelease(): Promise<FfmpegLatestRelease | null> {
  const result = await get<FfmpegLatestRelease>('/api/ytdlp/latest');
  return result.code === 0 && result.data?.release ? result.data : null;
}

/** 获取站点账号列表（脱敏，不含 Cookie 明文） */
export async function fetchAccounts(): Promise<AccountProfile[]> {
  const result = await get<AccountProfile[]>('/api/accounts');
  return result.code === 0 && result.data ? result.data : [];
}

/** 新增或更新站点账号（`id` 存在时更新） */
export async function saveAccount(input: AccountInput): Promise<ApiResponse<AccountProfile>> {
  return post<AccountProfile>('/api/accounts', input);
}

/** 重新校验账号登录态 */
export async function checkAccount(id: string): Promise<ApiResponse<AccountProfile>> {
  return post<AccountProfile>('/api/accounts/check', { id });
}

/** 设置或取消站点默认账号 */
export async function setAccountDefault(id: string, isDefault = true): Promise<ApiResponse<AccountProfile>> {
  return post<AccountProfile>('/api/accounts/default', { id, isDefault });
}

/** 删除账号 */
export async function deleteAccount(id: string): Promise<OperationResponse> {
  return post<never>('/api/accounts/delete', { id }) as Promise<OperationResponse>;
}

/** 申请 B 站扫码登录二维码 */
export async function createAccountQrCode(): Promise<ApiResponse<AccountQrCode>> {
  return post<AccountQrCode>('/api/accounts/qrcode', {});
}

/** 轮询扫码结果；登录成功后服务端直接写入账号库。传入 accountId 时更新该账号 */
export async function pollAccountQrCode(key: string, accountId?: string): Promise<ApiResponse<AccountQrPollResult>> {
  return post<AccountQrPollResult>('/api/accounts/qrcode/poll', { key, accountId: accountId || undefined });
}

/**
 * 下载一键诊断包（脱敏后的配置、环境、工具、任务快照与日志）。
 *
 * 走 blob 下载以携带 authorization 头（直接 <a href> 无法带鉴权头）。
 */
export async function downloadDiagnostics(): Promise<{ ok: boolean; filename?: string; message?: string }> {
  const token = localStorage.getItem('token') || '';
  try {
    const response = await fetch(addLangParam('/api/diagnostics'), {
      headers: token ? { authorization: token } : undefined,
    });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const data = (await response.json()) as ApiResponse;
        if (data?.message) message = data.message;
      } catch {
        // 响应体不是 JSON 时保留状态码
      }
      return { ok: false, message };
    }
    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = match?.[1] || 'm3u8-dl-diagnostics.json';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return { ok: true, filename };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'error' };
  }
}
