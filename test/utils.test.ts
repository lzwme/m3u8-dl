import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addWarning,
  ensureProtocol,
  formatHeaders,
  isExpiredUrlStatus,
  isOkStatus,
  resolveRedirectUrl,
  sliceByterange,
  withRangeHeader,
} from '../src/lib/utils.js';

describe('formatHeaders', () => {
  it('normalises a plain "Key: Value" string to lowercase keys', () => {
    assert.deepEqual(formatHeaders('Referer: https://a.com'), { referer: 'https://a.com' });
  });

  it('parses a JSON header string', () => {
    assert.deepEqual(formatHeaders('{"User-Agent":"m3u8-dl","Cookie":"a=b"}'), { 'user-agent': 'm3u8-dl', cookie: 'a=b' });
  });

  it('parses comma separated header lines', () => {
    assert.deepEqual(formatHeaders('Key1: Val1, Key2: Val2'), { key1: 'Val1', key2: 'Val2' });
  });

  it('parses newline separated header lines', () => {
    assert.deepEqual(formatHeaders('A: 1\nB: 2'), { a: '1', b: '2' });
  });

  it('lowercases object keys without mutating the input object', () => {
    const input = { Referer: 'https://a.com', 'X-Custom': 'v' };
    const result = formatHeaders(input);

    assert.deepEqual(result, { referer: 'https://a.com', 'x-custom': 'v' });
    assert.deepEqual(input, { Referer: 'https://a.com', 'X-Custom': 'v' });
  });

  it('returns an empty object for empty input', () => {
    assert.deepEqual(formatHeaders(''), {});
    assert.deepEqual(formatHeaders(undefined), {});
  });

  it('ignores lines without a colon', () => {
    assert.deepEqual(formatHeaders('no-colon'), {});
  });
});

describe('resolveRedirectUrl', () => {
  it('keeps an absolute redirect target', () => {
    assert.equal(resolveRedirectUrl('https://b.com/x', 'https://a.com/y'), 'https://b.com/x');
  });

  it('resolves a relative redirect target against the current url', () => {
    assert.equal(resolveRedirectUrl('/video/BV1/', 'https://www.bilibili.com/video/BV1'), 'https://www.bilibili.com/video/BV1/');
  });

  it('resolves a protocol relative redirect target', () => {
    assert.equal(resolveRedirectUrl(`//${'cdn.example.com/a.ts'}`, 'https://a.com/b'), 'https://cdn.example.com/a.ts');
  });

  it('returns the raw location when it cannot be parsed', () => {
    assert.equal(resolveRedirectUrl('http://', 'https://a.com'), 'http://');
  });
});

describe('ensureProtocol', () => {
  it('keeps urls that already carry a protocol', () => {
    assert.equal(ensureProtocol('https://a.com/x'), 'https://a.com/x');
    assert.equal(ensureProtocol('http://a.com/x'), 'http://a.com/x');
  });

  it('adds https to a bare host', () => {
    assert.equal(ensureProtocol('www.example.com/a'), 'https://www.example.com/a');
  });

  it('does not produce a double scheme for protocol relative urls', () => {
    assert.equal(ensureProtocol(`//${'example.com/a'}`), 'https://example.com/a');
  });
});

describe('withRangeHeader', () => {
  it('returns the headers untouched when there is no byte range', () => {
    const headers = { Referer: 'https://a.com' };
    assert.equal(withRangeHeader(headers), headers);
    assert.equal(withRangeHeader(headers, { length: 0 }), headers);
  });

  it('builds a range header from offset and length', () => {
    assert.deepEqual(withRangeHeader({ Referer: 'x' }, { length: 100, offset: 200 }), { referer: 'x', range: 'bytes=200-299' });
  });

  it('defaults the offset to 0 and normalises header keys', () => {
    assert.deepEqual(withRangeHeader('A: b', { length: 100 }), { a: 'b', range: 'bytes=0-99' });
  });
});

describe('sliceByterange', () => {
  it('slices the requested window out of a larger buffer', () => {
    assert.equal(sliceByterange(Buffer.from('0123456789'), { length: 3, offset: 2 }).toString(), '234');
  });

  it('returns the whole buffer when the server ignored the Range header', () => {
    const buffer = Buffer.from('012');
    assert.equal(sliceByterange(buffer, { length: 10, offset: 0 }), buffer);
  });

  it('returns the buffer untouched when there is no byte range', () => {
    const buffer = Buffer.from('012');
    assert.equal(sliceByterange(buffer), buffer);
  });

  it('returns the buffer untouched when its length matches the range exactly', () => {
    const buffer = Buffer.from('012345');
    assert.equal(sliceByterange(buffer, { length: 6 }), buffer);
  });
});

describe('isOkStatus', () => {
  it('accepts every 2xx status, including 206 partial content', () => {
    assert.equal(isOkStatus(200), true);
    assert.equal(isOkStatus(206), true);
    assert.equal(isOkStatus(299), true);
  });

  it('rejects non 2xx and missing status codes', () => {
    assert.equal(isOkStatus(199), false);
    assert.equal(isOkStatus(300), false);
    assert.equal(isOkStatus(404), false);
    assert.equal(isOkStatus(undefined), false);
  });
});

describe('isExpiredUrlStatus', () => {
  it('detects the status codes used for expired direct links', () => {
    assert.equal(isExpiredUrlStatus(401), true);
    assert.equal(isExpiredUrlStatus(403), true);
    assert.equal(isExpiredUrlStatus(410), true);
  });

  it('rejects unrelated status codes', () => {
    assert.equal(isExpiredUrlStatus(404), false);
    assert.equal(isExpiredUrlStatus(500), false);
    assert.equal(isExpiredUrlStatus(undefined), false);
  });

  it('reads the status code from an error like object', () => {
    assert.equal(isExpiredUrlStatus({ statusCode: 403 }), true);
    assert.equal(isExpiredUrlStatus({ response: { statusCode: 410 } }), true);
    assert.equal(isExpiredUrlStatus(new Error('HTTP 403')), true);
  });
});

describe('addWarning', () => {
  it('appends a warning to the target', () => {
    const target: { warnings?: string[] } = {};
    addWarning(target, 'missing ffmpeg');
    assert.deepEqual(target.warnings, ['missing ffmpeg']);
  });

  it('keeps every warning, duplicates included', () => {
    const target: { warnings?: string[] } = {};
    addWarning(target, 'same');
    addWarning(target, 'same');
    assert.deepEqual(target.warnings, ['same', 'same']);
  });

  it('ignores empty messages', () => {
    const target: { warnings?: string[] } = { warnings: ['kept'] };
    addWarning(target, '');
    addWarning(target);
    assert.deepEqual(target.warnings, ['kept']);
  });

  it('does not mutate the array it was given', () => {
    const shared = ['kept'];
    const target: { warnings?: string[] } = { warnings: shared };
    addWarning(target, 'added');
    assert.deepEqual(shared, ['kept']);
    assert.deepEqual(target.warnings, ['kept', 'added']);
  });
});
