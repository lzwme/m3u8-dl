import type { ApiResponse } from './common.js';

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
  /** 解析页面并返回可直接下载的视频信息 */
  parse(url: string, headers?: Record<string, string>): Promise<ApiResponse<VideoInfo>> | ApiResponse<VideoInfo>;
}

export interface VideoParserPluginLoadResult {
  specifier: string;
  name?: string;
  loaded: boolean;
  error?: string;
}
