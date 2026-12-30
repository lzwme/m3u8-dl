import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allowAttempt,
  clearAttempts,
  clientKeyOf,
  hashToken,
  isPublicPath,
  pruneAttempts,
  recordFailedAttempt,
  verifyToken,
} from '../src/server/auth';

describe('auth', () => {
  describe('hashToken', () => {
    it('与前端/WS 的 md5 前 8 位约定一致', () => {
      assert.equal(hashToken('secret'), '5ebe2294');
      // 首尾空白不影响结果，便于 CLI 传入
      assert.equal(hashToken('  secret  '), hashToken('secret'));
    });

    it('空 token 不产生哈希', () => {
      assert.notEqual(hashToken(''), '');
    });
  });

  describe('verifyToken', () => {
    it('匹配返回 true', () => {
      assert.equal(verifyToken('5ebe2294', '5ebe2294'), true);
    });

    it('不匹配返回 false', () => {
      assert.equal(verifyToken('5ebe2294', '5ebe2295'), false);
    });

    it('长度不同返回 false', () => {
      assert.equal(verifyToken('5ebe2294', '5ebe'), false);
      assert.equal(verifyToken('5ebe', '5ebe2294'), false);
    });

    it('前缀相同但更长不算匹配（防止截断绕过）', () => {
      assert.equal(verifyToken('5ebe2294', '5ebe2294deadbeef'), false);
    });

    it('任一侧为空都返回 false', () => {
      assert.equal(verifyToken(undefined, '5ebe2294'), false);
      assert.equal(verifyToken('5ebe2294', undefined), false);
      assert.equal(verifyToken('', ''), false);
      assert.equal(verifyToken('5ebe2294', ''), false);
    });
  });

  describe('isPublicPath', () => {
    it('healthcheck 精确匹配', () => {
      assert.equal(isPublicPath('/healthcheck'), true);
      assert.equal(isPublicPath('/healthcheck/extra'), false);
      assert.equal(isPublicPath('/healthcheckx'), false);
    });

    it('localplay 允许自身与子路径', () => {
      assert.equal(isPublicPath('/localplay'), true);
      assert.equal(isPublicPath('/localplay/cache/abc/index.m3u8'), true);
    });

    it('前缀边界不能被绕过', () => {
      assert.equal(isPublicPath('/localplayfoo'), false);
      assert.equal(isPublicPath('/localplayx/a.ts'), false);
    });

    it('业务接口不是公开路径', () => {
      for (const path of ['/api/tasks', '/api/config', '/api/download', '/ws']) {
        assert.equal(isPublicPath(path), false, path);
      }
    });
  });

  describe('尝试限流', () => {
    it('窗口内超阈值后拒绝', () => {
      const key = 'limit-test-ip';
      clearAttempts(key);
      const now = Date.now();
      assert.equal(allowAttempt(key, now), true);
      for (let i = 0; i < 20; i++) recordFailedAttempt(key, now);
      assert.equal(allowAttempt(key, now), false);
      clearAttempts(key);
    });

    it('窗口过期后恢复', () => {
      const key = 'expire-test-ip';
      clearAttempts(key);
      const now = Date.now();
      for (let i = 0; i < 20; i++) recordFailedAttempt(key, now);
      assert.equal(allowAttempt(key, now), false);
      assert.equal(allowAttempt(key, now + 61_000), true);
      clearAttempts(key);
    });

    it('成功后计数清零', () => {
      const key = 'success-test-ip';
      clearAttempts(key);
      const now = Date.now();
      for (let i = 0; i < 20; i++) recordFailedAttempt(key, now);
      clearAttempts(key);
      assert.equal(allowAttempt(key, now), true);
    });

    it('pruneAttempts 清理过期记录', () => {
      const key = 'prune-test-ip';
      clearAttempts(key);
      const now = Date.now();
      recordFailedAttempt(key, now);
      pruneAttempts(now + 61_000);
      assert.equal(allowAttempt(key, now + 61_000), true);
      clearAttempts(key);
    });
  });

  describe('clientKeyOf', () => {
    it('不信任可伪造的 x-forwarded-for，始终用 socket 对端地址', () => {
      const req = { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } };
      assert.equal(clientKeyOf(req), '127.0.0.1');
    });

    it('回退到 socket 地址', () => {
      const req = { socket: { remoteAddress: '127.0.0.1' }, headers: {} };
      assert.equal(clientKeyOf(req), '127.0.0.1');
    });

    it('都没有时给出占位值', () => {
      const req = { socket: {}, headers: {} };
      assert.equal(clientKeyOf(req), 'unknown');
    });
  });
});
