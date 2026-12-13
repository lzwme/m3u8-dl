import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { getLang, LANG_CODES, setLanguage, t } from '../src/lib/i18n.js';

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
});

describe('LANG_CODES', () => {
  it('only contains the two supported locales', () => {
    assert.deepEqual([...LANG_CODES].sort(), ['en', 'zh-CN']);
    assert.equal(LANG_CODES.has('zh-CN'), true);
    assert.equal(LANG_CODES.has('en'), true);
    assert.equal(LANG_CODES.has('zh'), false);
  });
});
