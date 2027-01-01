import type { ApiResponse } from './common.js';
import type { M3u8DLOptions } from './m3u8.js';

/** 解析器调用上下文：仅包含解析阶段需要的任务参数 */
export interface VideoParserParseOptions
  extends Pick<M3u8DLOptions, 'ytDlpPath' | 'quality' | 'ffmpegPath' | 'proxyMode' | 'proxyUrl' | 'cookies'> {
  /** 外部解析子进程超时（毫秒），仅 yt-dlp 兜底使用 */
  timeout?: number;
  /** 覆盖 yt-dlp 的格式选择表达式 */
  format?: string;
  /** 追加给外部解析器的参数 */
  extraArgs?: string[];
}

export interface VideoInfo {
  url: string;
  title: string;
  author?: string;
  avatar?: string;
  time?: number;
  cover?: string;
  uid?: string;
  like?: number;
  /** 来源页面 */
  referer?: string;
  /** 原始文件扩展名，用于避免将 webm 等格式错误命名为 mp4 */
  ext?: string;
  music?: {
    author: string;
    avatar: string;
  };
  /**
   * 独立的音频流地址。
   *
   * 部分平台（如 B 站 DASH）音视频分离，此时需将 `url`（视频流）与 `audioUrl`（音频流）
   * 下载后合并为一个可播放的文件。
   */
  audioUrl?: string;
  /** 备用流地址（视频），主地址失效时依次重试 */
  backupUrls?: string[];
  /** 备用音频流地址 */
  audioBackupUrls?: string[];
  /**
   * 非致命告警。
   *
   * 例如未登录导致画质降级、缺少大会员画质等：视频仍可下载，不应判为失败。
   * 由 `VideoParser.download` 合并进下载结果的 `warnings`。
   */
  warnings?: string[];
}

/** 展开后的视频下载来源。列表页和多分 P 视频可对应多个来源 */
export interface VideoSource {
  url: string;
  title?: string;
}

/** 外部解析器插件。模块可默认导出单个插件或插件数组 */
export interface VideoParserPlugin {
  /** 平台唯一标识；重复注册同名平台时覆盖原解析器 */
  name: string;
  /** 匹配的域名片段，例如 example.com */
  domains: string[];
  /** 解析页面并返回可直接下载的视频信息；options 提供 ytDlpPath/quality/proxy 等任务上下文 */
  parse(
    url: string,
    headers?: Record<string, string>,
    options?: VideoParserParseOptions
  ): Promise<ApiResponse<VideoInfo>> | ApiResponse<VideoInfo>;
}

/** 兜底解析器：未知平台或内置平台解析失败时按注册顺序依次尝试 */
export interface VideoParserFallback {
  name: string;
  /** 当前环境是否可用；缺省视为可用 */
  isAvailable?(options: VideoParserParseOptions): Promise<boolean> | boolean;
  parse(
    url: string,
    headers: Record<string, string>,
    options: VideoParserParseOptions
  ): Promise<ApiResponse<VideoInfo>> | ApiResponse<VideoInfo>;
}

export interface VideoParserPluginLoadResult {
  specifier: string;
  name?: string;
  loaded: boolean;
  error?: string;
}
