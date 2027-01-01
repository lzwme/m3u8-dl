import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clearSiteRulesCache,
  findSiteRule,
  getSiteRules,
  loadBuiltinSiteRules,
  matchSiteRuleHost,
  mergeSiteRulesets,
  normalizeSiteRuleset,
} from '../src/lib/site-rules';

describe('站点规则包', () => {
  it('内置规则来自仓库 site-rules.json 且包含 bilibili 规则', () => {
    const builtin = loadBuiltinSiteRules();
    assert.ok(builtin.version >= 1);
    const rule = findSiteRule(builtin, 'www.bilibili.com');
    assert.ok(rule);
    assert.ok(rule?.titleSelectors?.length);
  });

  it('规范化时丢弃非法条目与无效正则', () => {
    const ruleset = normalizeSiteRuleset({
      version: '2',
      rules: [
        { host: 'Example.com', titleSelectors: ['h1', 'h1', ''], titleStripPatterns: ['(', 'ok$'], mediaExts: ['MP4', 'bad-ext'] },
        { host: '', titleSelectors: ['h1'] },
        { host: '/(?/ ', titleSelectors: ['h1'] },
      ],
    });
    assert.equal(ruleset.version, 2);
    assert.equal(ruleset.rules.length, 1);
    assert.equal(ruleset.rules[0].host, 'example.com');
    assert.deepEqual(ruleset.rules[0].titleSelectors, ['h1']);
    assert.deepEqual(ruleset.rules[0].titleStripPatterns, ['ok$']);
    assert.deepEqual(ruleset.rules[0].mediaExts, ['mp4']);
  });

  it('host 匹配支持域名后缀与正则', () => {
    assert.equal(matchSiteRuleHost({ host: 'bilibili.com' }, 'www.bilibili.com'), true);
    assert.equal(matchSiteRuleHost({ host: 'bilibili.com' }, 'bilibili.com'), true);
    assert.equal(matchSiteRuleHost({ host: 'bilibili.com' }, 'notbilibili.com'), false);
    assert.equal(matchSiteRuleHost({ host: '/^video\\.example\\.com$/' }, 'video.example.com'), true);
  });

  it('合并规则时远程覆盖同 host 的内置规则', () => {
    const base = normalizeSiteRuleset({
      version: 1,
      rules: [
        { host: 'a.com', titleSelectors: ['h1'] },
        { host: 'b.com', titleSelectors: ['h2'] },
      ],
    });
    const remote = normalizeSiteRuleset({ version: 3, rules: [{ host: 'a.com', titleSelectors: ['h1.site'] }] });
    const merged = mergeSiteRulesets(base, remote);
    assert.equal(merged.version, 3);
    assert.deepEqual(merged.rules.map(rule => rule.host).sort(), ['a.com', 'b.com']);
    assert.deepEqual(findSiteRule(merged, 'a.com')?.titleSelectors, ['h1.site']);
  });

  it('远程拉取成功时合并并缓存，失败时回退内置规则', async () => {
    clearSiteRulesCache();
    let calls = 0;
    const fetchText = async () => {
      calls++;
      return JSON.stringify({ version: 9, updatedAt: '2027-01-01', rules: [{ host: 'example.com', titleSelectors: ['h1.x'] }] });
    };
    const first = await getSiteRules({ remoteUrl: 'https://example.com/site-rules.json', fetchText });
    assert.equal(first.source, 'remote');
    assert.equal(first.ruleset.version, 9);
    assert.ok(findSiteRule(first.ruleset, 'www.example.com'));
    assert.ok(findSiteRule(first.ruleset, 'www.bilibili.com'));

    const cached = await getSiteRules({ remoteUrl: 'https://example.com/site-rules.json', fetchText });
    assert.equal(cached.source, 'cache');
    assert.equal(calls, 1);

    clearSiteRulesCache();
    const failed = await getSiteRules({
      remoteUrl: 'https://example.com/site-rules.json',
      fetchText: async () => {
        throw new Error('network down');
      },
    });
    assert.equal(failed.source, 'builtin');
    assert.equal(failed.error, 'network down');
    assert.ok(findSiteRule(failed.ruleset, 'www.bilibili.com'));
  });
  it('缓存按最终请求地址区分：切换 remoteUrl 不误用旧缓存', async () => {
    clearSiteRulesCache();
    const calls: string[] = [];
    const fetchText = async (url: string) => {
      calls.push(url);
      return JSON.stringify({ version: 1, rules: [{ host: 'one.example', titleSelectors: ['h1'] }] });
    };
    await getSiteRules({ remoteUrl: 'https://example.com/a.json', fetchText });
    await getSiteRules({ remoteUrl: 'https://example.com/b.json', fetchText });
    assert.deepEqual(calls, ['https://example.com/a.json', 'https://example.com/b.json']);
  });
});
