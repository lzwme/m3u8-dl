import { execFile } from 'node:child_process';
import { getLang, t } from '../../lib/i18n.js';
import type { ApiResponse, VideoInfo } from '../../types/index.js';
import { BaseParser } from './base-parser.js';

interface YtDlpInfo {
  id?: string;
  title?: string;
  description?: string;
  url?: string;
  ext?: string;
  thumbnail?: string;
  uploader?: string;
  channel?: string;
  uploader_id?: string;
  timestamp?: number;
  webpage_url?: string;
  requested_formats?: Array<{ url?: string; vcodec?: string; acodec?: string }>;
}

const versionCache = new Map<string, string>();

function execYtDlp(executable: string, args: string[]) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile(executable, args, { timeout: 60_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

export async function getYtDlpVersion(executable = process.env.DS_YTDLP_PATH || process.env.YTDLP_PATH || 'yt-dlp') {
  const cached = versionCache.get(executable);
  if (cached) return cached;
  const { stdout } = await execYtDlp(executable, ['--version']);
  const version = stdout.trim();
  versionCache.set(executable, version);
  return version;
}

/** 通过用户安装的 yt-dlp 扩展未知平台，并为内置解析器提供失败兜底。 */
export class YtDlpParser extends BaseParser {
  public static override async parse(
    url: string,
    headers: Record<string, string> = {},
    executable = process.env.DS_YTDLP_PATH || process.env.YTDLP_PATH || 'yt-dlp'
  ): Promise<ApiResponse<VideoInfo>> {
    const lang = getLang();
    try {
      await getYtDlpVersion(executable);
    } catch {
      return YtDlpParser.error(503, t('ytdlp.notFound', lang, { executable }));
    }

    const headerArgs = Object.entries(headers)
      .filter(([, value]) => value != null && value !== '')
      .flatMap(([key, value]) => ['--add-header', `${key}:${value}`]);
    const format = 'best[acodec!=none][vcodec!=none]/best';

    try {
      const { stdout, stderr } = await execYtDlp(executable, [
        '--dump-single-json',
        '--no-playlist',
        '--no-warnings',
        '--socket-timeout',
        '30',
        '-f',
        format,
        ...headerArgs,
        '--',
        url,
      ]);
      const info = JSON.parse(stdout) as YtDlpInfo;
      const requested = info.requested_formats || [];
      const video = requested.find(item => item.url && item.vcodec !== 'none');
      const audio = requested.find(item => item.url && item.acodec !== 'none');
      const videoUrl = video?.url || info.url;
      if (!videoUrl) return YtDlpParser.error(500, stderr || t('ytdlp.noUrl', lang));

      return YtDlpParser.success<VideoInfo>({
        url: videoUrl,
        audioUrl: audio && audio.url !== videoUrl ? audio.url : undefined,
        title: info.title || info.id || '',
        author: info.uploader || info.channel,
        uid: info.uploader_id,
        cover: info.thumbnail,
        time: info.timestamp,
        referer: info.webpage_url || url,
        ext: info.ext?.replace(/^\./, ''),
      });
    } catch (error) {
      const detail = (error as Error & { stderr?: string }).stderr || (error as Error).message;
      return YtDlpParser.error(500, t('ytdlp.parseFailed', lang, { detail }));
    }
  }
}
