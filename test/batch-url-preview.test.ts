import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseBatchUrlRows, urlsTextFormat, validBatchRows } from '../src/shared/format-title';

describe('parseBatchUrlRows', () => {
  it('逐行保留行号', () => {
    const rows = parseBatchUrlRows('https://a.com/1.m3u8\nhttps://a.com/2.m3u8');
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map(row => row.line),
      [1, 2]
    );
    assert.equal(
      rows.every(row => row.valid),
      true
    );
  });

  it('空行标记为空但不计入有效', () => {
    const rows = parseBatchUrlRows('https://a.com/1.m3u8\n\nhttps://a.com/2.m3u8');
    assert.equal(rows.length, 3);
    assert.equal(rows[1].reason, 'empty');
    assert.equal(rows[1].valid, false);
    assert.equal(validBatchRows('https://a.com/1.m3u8\n\nhttps://a.com/2.m3u8').length, 2);
  });

  it('非 http 链接判为无效', () => {
    const rows = parseBatchUrlRows('ftp://a.com/x.m3u8');
    assert.equal(rows[0].valid, false);
    assert.equal(rows[0].reason, 'not-http');
  });

  it('格式错误的链接判为无效', () => {
    const rows = parseBatchUrlRows('https://');
    assert.equal(rows[0].valid, false);
    assert.equal(rows[0].reason, 'invalid-url');
  });

  it('支持 `文件名|链接` 与 `链接|文件名` 两种顺序', () => {
    const a = parseBatchUrlRows('第1集|https://a.com/1.m3u8');
    assert.equal(a[0].valid, true);
    assert.equal(a[0].url, 'https://a.com/1.m3u8');
    assert.equal(a[0].name, '第1集');

    const b = parseBatchUrlRows('https://a.com/2.m3u8|第2集');
    assert.equal(b[0].valid, true);
    assert.equal(b[0].url, 'https://a.com/2.m3u8');
    assert.equal(b[0].name, '第2集');
  });

  it('兼容全角竖线与 $ 分隔', () => {
    assert.equal(parseBatchUrlRows('第1集｜https://a.com/1.m3u8')[0].url, 'https://a.com/1.m3u8');
    assert.equal(parseBatchUrlRows('第1集$https://a.com/1.m3u8')[0].url, 'https://a.com/1.m3u8');
  });

  it('空输入只产生一个空行，有效数为 0', () => {
    // ''.split('\n') === ['']，预览组件会过滤掉空行
    const rows = parseBatchUrlRows('');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].reason, 'empty');
    assert.equal(validBatchRows('').length, 0);
  });

  it('行号与原始行对应，含无效行', () => {
    const rows = parseBatchUrlRows('https://a.com/1.m3u8\nbad\nhttps://a.com/3.m3u8');
    assert.deepEqual(
      rows.map(row => row.line),
      [1, 2, 3]
    );
    assert.equal(rows[1].valid, false);
    assert.equal(rows[2].valid, true);
  });

  it('urlsTextFormat 与预览的有效/无效判定完全一致', () => {
    const text = 'HTTPS://a.com/1.m3u8|Ep1\nhttp://bad host/x.m3u8\n第2集|https://a.com/2.m3u8\nbad';
    const previewValid = validBatchRows(text).map(row => ({ url: row.url, name: row.name }));
    assert.deepEqual(urlsTextFormat(text), previewValid);
    assert.equal(urlsTextFormat(text).length, 2);

    // 重名后缀逻辑保持不变
    assert.deepEqual(urlsTextFormat('https://a.com/1.m3u8|同名\nhttps://a.com/2.m3u8|同名'), [
      { url: 'https://a.com/1.m3u8', name: '同名' },
      { url: 'https://a.com/2.m3u8', name: '同名 (2)' },
    ]);
  });
});
