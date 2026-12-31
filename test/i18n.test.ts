import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { detectLanguage, getLang, LANG_CODES, normalizeLang, setLanguage, t } from '../src/lib/i18n.js';
import { getLangFromRequest } from '../src/server/app.js';

describe('t', () => {
  after(() => setLanguage(null));

  it('returns the key itself for an unknown key', () => {
    assert.equal(t('definitely.not.a.key', 'zh-CN'), 'definitely.not.a.key');
    assert.equal(t('definitely.not.a.key', 'en'), 'definitely.not.a.key');
  });

  it('resolves nested dotted keys', () => {
    assert.equal(t('parse.qualityNotFound', 'zh-CN'), '未找到清晰度 {value}，可选值：{available}');
    assert.equal(t('parse.qualityNotFound', 'en'), 'Quality {value} not found. Available: {available}');
  });

  it('substitutes the given parameters', () => {
    assert.equal(t('parse.qualityNotFound', 'en', { value: '4K', available: '1080p' }), 'Quality 4K not found. Available: 1080p');
  });

  it('keeps the placeholder when the parameter is missing', () => {
    assert.equal(t('parse.qualityNotFound', 'en', { value: '4K' }), 'Quality 4K not found. Available: {available}');
  });

  it('uses the global language when no language is given', () => {
    setLanguage('en');
    assert.equal(t('parse.qualityNotFound'), 'Quality {value} not found. Available: {available}');
    setLanguage('zh-CN');
    assert.equal(t('parse.qualityNotFound'), '未找到清晰度 {value}，可选值：{available}');
  });
});

describe('getLang', () => {
  after(() => setLanguage(null));

  it('maps the zh variants to zh-CN', () => {
    assert.equal(getLang('zh-CN'), 'zh-CN');
    assert.equal(getLang('zh'), 'zh-CN');
    assert.equal(getLang('zh-TW'), 'zh-CN');
    assert.equal(getLang('ZH'), 'zh-CN');
  });

  it('accepts en case insensitively', () => {
    assert.equal(getLang('en'), 'en');
    assert.equal(getLang('EN'), 'en');
  });

  it('falls back to the global language for an unsupported value', () => {
    setLanguage('en');
    assert.equal(getLang('fr'), 'en');
    assert.equal(getLang(), 'en');
  });

  it('normalizes en and zh locale variants', () => {
    setLanguage('en');
    assert.equal(getLang('en-US'), 'en');
    assert.equal(getLang('en_US.UTF-8'), 'en');
    assert.equal(getLang('zh_CN.UTF-8'), 'zh-CN');
    assert.equal(getLang('zh-Hans-CN'), 'zh-CN');
  });
});

describe('normalizeLang', () => {
  it('maps supported variants and rejects unsupported ones', () => {
    assert.equal(normalizeLang('zh'), 'zh-CN');
    assert.equal(normalizeLang('zh-TW'), 'zh-CN');
    assert.equal(normalizeLang('ZH_CN.UTF-8'), 'zh-CN');
    assert.equal(normalizeLang('en-US'), 'en');
    assert.equal(normalizeLang('en_US.UTF-8'), 'en');
    assert.equal(normalizeLang(' EN '), 'en');
    assert.equal(normalizeLang('fr-FR'), null);
    assert.equal(normalizeLang(''), null);
    assert.equal(normalizeLang(null), null);
  });
});

describe('detectLanguage', () => {
  const envKeys = ['M3U8DL_LANG', 'LC_ALL', 'LANGUAGE', 'LC_MESSAGES', 'LANG'] as const;
  const saved = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));

  after(() => {
    for (const key of envKeys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('respects locale environment variable priority', () => {
    for (const key of envKeys) delete process.env[key];
    process.env.LANG = 'en_US.UTF-8';
    assert.equal(detectLanguage(), 'en');

    process.env.LC_MESSAGES = 'zh_CN.UTF-8';
    assert.equal(detectLanguage(), 'zh-CN');

    process.env.LANGUAGE = 'fr:en_US';
    assert.equal(detectLanguage(), 'en');
    process.env.LANGUAGE = 'zh_CN:en_US';
    assert.equal(detectLanguage(), 'zh-CN');

    process.env.LC_ALL = 'en_US.UTF-8';
    assert.equal(detectLanguage(), 'en');

    process.env.M3U8DL_LANG = 'zh-CN';
    assert.equal(detectLanguage(), 'zh-CN');
  });
});

describe('getLangFromRequest', () => {
  after(() => setLanguage(null));

  it('normalizes query, body and Accept-Language values', () => {
    setLanguage('en');
    const makeReq = (extra: Record<string, unknown> = {}) =>
      ({ query: {}, body: {}, headers: {}, ...extra }) as Parameters<typeof getLangFromRequest>[0];

    assert.equal(getLangFromRequest(makeReq({ query: { lang: 'zh-TW' } })), 'zh-CN');
    assert.equal(getLangFromRequest(makeReq({ body: { lang: 'en_US.UTF-8' } })), 'en');
    assert.equal(getLangFromRequest(makeReq({ headers: { 'accept-language': 'zh,en;q=0.9' } })), 'zh-CN');
    assert.equal(getLangFromRequest(makeReq({ headers: { 'accept-language': 'fr,zh-CN;q=0.8' } })), 'zh-CN');
    assert.equal(getLangFromRequest(makeReq()), 'en');
  });
});

describe('CLI help language', () => {
  const rootDir = resolve(__dirname, '..');

  function runHelp(args: string[], env: Record<string, string>) {
    const cleanEnv = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !['M3U8DL_LANG', 'LC_ALL', 'LANGUAGE', 'LC_MESSAGES', 'LANG'].includes(key)),
    );
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
      cwd: rootDir,
      encoding: 'utf8',
      env: { ...cleanEnv, ...env },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }

  it('uses English when system locale is English', () => {
    assert.match(runHelp(['--help'], { LANG: 'en_US.UTF-8' }), /m3u8 url\. Can also be a local txt file/);
  });

  it('uses Chinese when system locale is Chinese', () => {
    assert.match(runHelp(['--help'], { LANG: 'zh_CN.UTF-8' }), /m3u8 url。也可以是本地 txt 文件/);
  });

  it('lets --lang override the help language', () => {
    assert.match(runHelp(['--lang', 'zh-CN', '--help'], { LANG: 'en_US.UTF-8' }), /m3u8 url。也可以是本地 txt 文件/);
    assert.match(runHelp(['--help', '--lang=zh'], { LANG: 'en_US.UTF-8' }), /m3u8 url。也可以是本地 txt 文件/);
    assert.match(runHelp(['server', '--help', '--lang', 'zh-CN'], { LANG: 'en_US.UTF-8' }), /启动下载中心web服务/);
  });

  it('lets M3U8DL_LANG override the help language', () => {
    assert.match(runHelp(['--help'], { LANG: 'en_US.UTF-8', M3U8DL_LANG: 'zh-CN' }), /m3u8 url。也可以是本地 txt 文件/);
  });
});

describe('LANG_CODES', () => {
  it('only contains the two supported locales', () => {
    assert.deepEqual([...LANG_CODES].sort(), ['en', 'zh-CN']);
    assert.equal(LANG_CODES.has('zh-CN'), true);
    assert.equal(LANG_CODES.has('en'), true);
    assert.equal(LANG_CODES.has('zh'), false);
  });
});
