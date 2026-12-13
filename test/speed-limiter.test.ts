import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseSpeedLimit } from '../src/lib/speed-limiter.js';

describe('parseSpeedLimit', () => {
  it('treats a plain number as bytes per second', () => {
    assert.equal(parseSpeedLimit('1024'), 1024);
    assert.equal(parseSpeedLimit(1024), 1024);
  });

  it('understands the K/M/G suffixes', () => {
    assert.equal(parseSpeedLimit('500K'), 500 * 1024);
    assert.equal(parseSpeedLimit('2M'), 2 * 1024 ** 2);
    assert.equal(parseSpeedLimit('1G'), 1024 ** 3);
  });

  it('is case insensitive and accepts a fractional value', () => {
    assert.equal(parseSpeedLimit('2m'), 2 * 1024 ** 2);
    assert.equal(parseSpeedLimit('1.5M'), Math.floor(1.5 * 1024 ** 2));
  });

  it('accepts the "B/s" and "KiB" notations', () => {
    assert.equal(parseSpeedLimit('500KB/s'), 500 * 1024);
    assert.equal(parseSpeedLimit('1KiB'), 1024);
  });

  it('returns 0 for invalid input, meaning "no limit"', () => {
    assert.equal(parseSpeedLimit('abc'), 0);
    assert.equal(parseSpeedLimit('10 MB/s!'), 0);
    assert.equal(parseSpeedLimit(Number.NaN), 0);
  });

  it('returns 0 for 0, empty and missing values, meaning "no limit"', () => {
    assert.equal(parseSpeedLimit('0'), 0);
    assert.equal(parseSpeedLimit(0), 0);
    assert.equal(parseSpeedLimit(''), 0);
    assert.equal(parseSpeedLimit(undefined), 0);
    assert.equal(parseSpeedLimit(null), 0);
  });

  it('clamps negative and fractional numeric input', () => {
    assert.equal(parseSpeedLimit(-5), 0);
    assert.equal(parseSpeedLimit(1.5), 1);
  });
});
