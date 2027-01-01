import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

const STORAGE_KEY_SITE_RULES = 'm3u8_capture_site_rules';

declare global {
  function GM_getValue<T = unknown>(name: string, defaultValue?: T): T;
  function GM_setValue(name: string, value: unknown): void;
  function GM_xmlhttpRequest(options: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    data?: string;
    timeout?: number;
    onload: (response: { status: number; responseText?: string }) => void;
    onerror: () => void;
    ontimeout: () => void;
  }): void;
}

describe('油猴站点规则内容变更检测', () => {
  const gmStore: Record<string, unknown> = {};
  let remoteRuleset: {
    version: number;
    updatedAt: string;
    rules: Array<{ host: string; titleStripPatterns: string[] }>;
  };

  const expireCache = () => {
    const cached = gmStore[STORAGE_KEY_SITE_RULES] as { fetchedAt: number } | undefined;
    if (cached) gmStore[STORAGE_KEY_SITE_RULES] = { ...cached, fetchedAt: 0 };
  };

  before(() => {
    Object.assign(globalThis, {
      GM_getValue: (name: string, defaultValue?: unknown) => (name in gmStore ? gmStore[name] : defaultValue),
      GM_setValue: (name: string, value: unknown) => {
        gmStore[name] = value;
      },
      GM_xmlhttpRequest: (options: { onload: (response: { status: number; responseText?: string }) => void }) => {
        options.onload({
          status: 200,
          responseText: JSON.stringify({ code: 0, data: { ruleset: remoteRuleset } }),
        });
      },
    });

    remoteRuleset = {
      version: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
      rules: [{ host: 'rules-test.invalid', titleStripPatterns: ['旧后缀$'] }],
    };
  });

  it('version 与规则条数不变但规则内容变化时也能识别，内容未变不误报', async () => {
    // 通过变量路径加载油猴 ESM 源码，避免根 Node16 typecheck 解析其无扩展名内部导入
    const specifier = '../packages/m3u8-capture/src/site-rules.js';
    const mod = (await import(specifier)) as {
      initSiteRules: () => Promise<boolean>;
      getSiteRuleForUrl: (url: string) => { titleStripPatterns?: string[] } | undefined;
      getSiteRulesSignature: () => string;
    };

    assert.equal(await mod.initSiteRules(), true);
    assert.deepEqual(mod.getSiteRuleForUrl('https://rules-test.invalid/page')?.titleStripPatterns, ['旧后缀$']);

    // 内容完全一致时，即使重新拉取也不应误报变化
    expireCache();
    assert.equal(await mod.initSiteRules(), false);

    // version 与规则数量不变，仅修改清洗规则：必须返回变化且缓存签名更新
    const previousSignature = mod.getSiteRulesSignature();
    remoteRuleset.rules[0].titleStripPatterns = ['新后缀$'];
    expireCache();

    assert.equal(await mod.initSiteRules(), true);
    assert.notEqual(mod.getSiteRulesSignature(), previousSignature);
    assert.deepEqual(mod.getSiteRuleForUrl('https://rules-test.invalid/page')?.titleStripPatterns, ['新后缀$']);

    expireCache();
    assert.equal(await mod.initSiteRules(), false);
  });
});
