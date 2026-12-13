import { copyFileSync, existsSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import type { OutgoingHttpHeaders } from 'node:http';
import { resolve } from 'node:path';
import { md5, mkdirp } from '@lzwme/fe-utils';
import { Parser } from 'm3u8-parser';
import type { M3u8DLOptions, M3u8DLResult, M3u8SubtitleTrack } from '../types/m3u8.js';
import { VIDEO_EXT_RE } from './container.js';
import { getLang, t } from './i18n.js';
import { execFfmpeg } from './m3u8-convert.js';
import { addWarning, getRetry, isSupportFfmpeg, logger } from './utils.js';

/** 下载 HLS 字幕播放列表及全部分片，合并为标准 WebVTT 文件。 */
export async function downloadSubtitleTrack(track: M3u8SubtitleTrack, cacheDir: string, headers?: OutgoingHttpHeaders | string) {
  const playlist = (await getRetry<string>(track.uri, headers)).data;
  const parser = new Parser();
  parser.push(playlist);
  parser.end();

  const segments = parser.manifest.segments || [];
  const parts: string[] = [];
  if (segments.length) {
    for (const segment of segments) {
      const uri = new URL(segment.uri, track.uri).toString();
      const content = (await getRetry<string>(uri, headers)).data;
      parts.push(normalizeVttSegment(content));
    }
  } else {
    parts.push(normalizeVttSegment(playlist));
  }

  if (!parts.length) throw new Error(t('subtitle.empty', getLang(), { uri: track.uri }));
  mkdirp(cacheDir);
  const output = resolve(cacheDir, `${md5(track.uri)}.${track.language || 'und'}.vtt`);
  writeFileSync(output, `WEBVTT\n\n${parts.filter(Boolean).join('\n\n')}\n`);
  return output;
}

function normalizeVttSegment(content: string) {
  return content
    .replace(/^\uFEFF?WEBVTT[^\n]*(?:\n|$)/, '')
    .replace(/^X-TIMESTAMP-MAP=[^\n]*(?:\n|$)/gm, '')
    .trim();
}

/** 将选中的字幕保存到视频旁，或内嵌为 MP4 mov_text 流。 */
export async function processSubtitle(result: M3u8DLResult, options: M3u8DLOptions) {
  const track = result.m3u8Info?.subtitle;
  if (!track || !result.filepath || !existsSync(result.filepath)) return;
  const lang = getLang(options.lang);
  let subtitleCache = '';

  try {
    subtitleCache = await downloadSubtitleTrack(
      track,
      resolve(options.cacheDir, 'subtitles'),
      options.headers as OutgoingHttpHeaders | string
    );
    const language = (track.language || 'und').replace(/[^\w-]/g, '_');
    const basePath = VIDEO_EXT_RE.test(result.filepath) ? result.filepath.replace(VIDEO_EXT_RE, '') : result.filepath;

    if (!options.embedSubtitle) {
      const output = `${basePath}.${language}.vtt`;
      copyFileSync(subtitleCache, output);
      result.subtitlePath = output;
      return;
    }

    const ffmpegBin = options.ffmpegPath || 'ffmpeg';
    if (!isSupportFfmpeg(ffmpegBin)) {
      // 字幕属于可选步骤，内嵌失败不影响视频本身，只记录非致命告警
      addWarning(result, t('download.status.subtitleFfmpegRequired', lang));
      return;
    }

    const output = `${basePath}.mp4`;
    const tmpFile = `${output}.${md5(track.uri)}.subtitle.tmp.mp4`;
    const ffmpegResult = await execFfmpeg(
      `"${ffmpegBin}" -y -i "${result.filepath}" -i "${subtitleCache}" -map 0:v:0? -map 0:a? -map 1:s:0 -c:v copy -c:a copy -c:s mov_text -metadata:s:s:0 language=${language} -movflags +faststart "${tmpFile}"`,
      ffmpegBin
    );
    if (ffmpegResult.error || !existsSync(tmpFile)) {
      addWarning(result, t('download.status.subtitleMergeFailed', lang));
      return;
    }

    if (output !== result.filepath && existsSync(output)) unlinkSync(output);
    unlinkSync(result.filepath);
    renameSync(tmpFile, output);
    result.filepath = output;
    if (result.stats) result.stats.size = statSync(output).size;
  } catch (error) {
    logger.error('[subtitle]', error);
    addWarning(result, `${t('download.status.subtitleDownloadFailed', lang)}: ${(error as Error).message}`);
  } finally {
    if (subtitleCache && options.delCache && existsSync(subtitleCache)) unlinkSync(subtitleCache);
  }
}
