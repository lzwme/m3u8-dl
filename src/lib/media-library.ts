import { existsSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import type { M3u8DLOptions, M3u8DLResult } from '../types/m3u8.js';
import { VIDEO_EXT_RE } from './container.js';
import { getLang, t } from './i18n.js';
import { logger } from './utils.js';

function positiveInteger(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function safePathPart(value: unknown) {
  const text = Array.from(String(value ?? '').replace(/[<>:"/\\|?*]/g, '_'))
    .filter(char => char.charCodeAt(0) >= 32)
    .join('')
    .trim();
  return /^\.+$/.test(text) ? '_'.repeat(text.length) : text;
}

function xmlEscape(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
}

export function applyMediaLibraryOptions(options: M3u8DLOptions) {
  const library = options.library;
  if (!library) return;

  const ext = extname(options.filename);
  if (!library.episodeTitle) library.episodeTitle = basename(options.filename, ext);

  const hasDefaultNaming = Boolean(library.series?.trim());
  if (!hasDefaultNaming && !library.template?.trim()) return;

  const hasEpisode = library.season != null || library.episode != null;
  const template =
    library.template?.trim() ||
    (hasEpisode ? '{series}/Season {season:02}/{series} - S{season:02}E{episode:02} - {title}' : '{series}/{title}');
  const unknownToken = template
    .match(/\{[^{}]+\}/g)
    ?.find(token => !/^\{(series|season|episode|title|year|author)(?::\d+)?\}$/.test(token));
  if (unknownToken) throw new Error(t('library.unknownToken', getLang(), { token: unknownToken }));

  const values = {
    series: safePathPart(library.series),
    season: String(positiveInteger(library.season, 1)),
    episode: String(positiveInteger(library.episode, 1)),
    title: safePathPart(library.episodeTitle),
    year: library.year ? String(positiveInteger(library.year, 0)) : '',
    author: safePathPart(library.author),
  };
  const rendered = template.replace(
    /\{(series|season|episode|title|year|author)(?::(\d+))?\}/g,
    (_token, key: keyof typeof values, width) => {
      const value = values[key];
      return width ? value.padStart(Number(width), '0') : value;
    }
  );

  const normalized = rendered.replaceAll('\\', '/');
  if (!normalized || /^(?:[a-z]:\/|\/)/i.test(normalized)) throw new Error(t('library.templateMustBeRelative', getLang()));
  const parts = normalized.split('/').filter(part => part && part !== '.');
  if (!parts.length) throw new Error(t('library.templateMustHaveFilename', getLang()));
  if (parts.some(part => part === '..')) throw new Error(t('library.templateNoParentSegment', getLang()));

  const filename = parts.join('/');
  options.filename = VIDEO_EXT_RE.test(filename) ? filename : `${filename}${ext || '.mp4'}`;
}

export function processMediaLibrary(result: M3u8DLResult, options = result.options) {
  const library = options?.library;
  if (!library?.nfo || !result.filepath || result.errmsg || !existsSync(result.filepath)) return result;

  try {
    const ext = extname(result.filepath);
    const nfoPath = `${ext ? result.filepath.slice(0, -ext.length) : result.filepath}.nfo`;
    const episode = library.series || library.episode != null || library.season != null;
    const lines = [
      `<title>${xmlEscape(library.episodeTitle || basename(result.filepath, ext))}</title>`,
      library.series ? `<showtitle>${xmlEscape(library.series)}</showtitle>` : '',
      library.series || library.season != null ? `<season>${positiveInteger(library.season, 1)}</season>` : '',
      library.series || library.episode != null ? `<episode>${positiveInteger(library.episode, 1)}</episode>` : '',
      library.year ? `<year>${positiveInteger(library.year, 0)}</year>` : '',
      library.plot ? `<plot>${xmlEscape(library.plot)}</plot>` : '',
      library.author ? `<credits>${xmlEscape(library.author)}</credits>` : '',
      library.cover ? `<thumb>${xmlEscape(library.cover)}</thumb>` : '',
    ].filter(Boolean);

    writeFileSync(
      nfoPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<${episode ? 'episodedetails' : 'movie'}>\n  ${lines.join('\n  ')}\n</${episode ? 'episodedetails' : 'movie'}>\n`
    );
    result.nfoPath = nfoPath;
  } catch (error) {
    logger.error('[library]', (error as Error).message);
  }

  return result;
}
