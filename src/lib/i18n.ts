/**
 * Shared i18n utility for backend (CLI, SDK, Server)
 */

import type { AnyObject } from '@lzwme/fe-utils';

export type Locale = 'zh-CN' | 'en';

export const LANG_CODES = new Set(['zh-CN', 'en']);
let globalLang: Locale | null = null;

/**
 * Normalize a language tag (e.g. `zh`, `zh-TW`, `zh_CN.UTF-8`, `en-US`) to a supported locale.
 * Returns null for unsupported or empty values.
 */
export function normalizeLang(lang?: string | null): Locale | null {
  if (!lang) return null;
  const value = lang.trim().toLowerCase();
  if (!value) return null;
  // 支持 zh-CN, zh-TW, zh_CN.UTF-8 等变体映射到 zh-CN
  if (value.startsWith('zh')) return 'zh-CN';
  const baseLangCode = value.split(/[-_.]/)[0];
  return LANG_CODES.has(baseLangCode as Locale) ? (baseLangCode as Locale) : null;
}

/**
 * Detect language from environment or OS
 */
export function detectLanguage(): Locale {
  // M3U8DL_LANG 优先；其余按常见 locale 环境变量优先级排列。
  // LANGUAGE 支持冒号分隔的候选列表（GNU gettext）。
  for (const envValue of [
    process.env.M3U8DL_LANG,
    process.env.LC_ALL,
    process.env.LANGUAGE,
    process.env.LC_MESSAGES,
    process.env.LANG,
  ]) {
    if (!envValue) continue;
    for (const candidate of envValue.split(/[:,]/)) {
      const lang = normalizeLang(candidate);
      if (lang) return lang;
    }
  }

  // Try to detect from OS locale
  try {
    const lang = normalizeLang(Intl.DateTimeFormat().resolvedOptions().locale);
    if (lang) return lang;
  } catch {
    // Ignore errors
  }

  // Fallback to English
  return 'en';
}

/**
 * Set global language context
 */
export function setLanguage(lang: Locale | null): void {
  globalLang = lang;
}

/**
 * Get global language context
 */
export function getLanguage(): Locale | null {
  return globalLang;
}

/**
 * Get language from various sources
 */
export function getLang(lang?: string): Locale {
  const normalizedLang = normalizeLang(lang);
  if (normalizedLang) return normalizedLang;
  if (globalLang) {
    return globalLang;
  }
  return detectLanguage();
}

/**
 * Translation function
 */
export function t(key: string, lang?: string, params?: AnyObject): string {
  const targetLang = getLang(lang);
  // 将 zh-CN 映射到文件名 zh-CN.ts
  const langFile = targetLang === 'zh-CN' ? 'zh-CN' : targetLang;
  const translations = require(`../i18n/locales/${langFile}.js`);

  // Navigate through nested keys (e.g., 'cli.command.download.description')
  const keys = key.split('.');
  let value: unknown = translations.default || translations;

  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = value[k as keyof typeof value];
    } else {
      // Key not found, return the key itself
      return key;
    }
  }

  // If value is a string, replace params if provided
  if (typeof value === 'string' && params) {
    return value.replace(/\{(\w+)\}/g, (match, paramKey) => {
      return params[paramKey] !== undefined ? String(params[paramKey]) : match;
    });
  }

  return typeof value === 'string' ? value : key;
}
