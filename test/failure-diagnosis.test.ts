import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { diagnoseFailure } from '../src/lib/failure-diagnosis';

describe('失败原因分类', () => {
  it('状态码优先于关键词', () => {
    assert.equal(diagnoseFailure({ errmsg: '分片下载失败', statusCode: 403 }).category, 'forbidden');
    assert.equal(diagnoseFailure({ errmsg: '下载失败: HTTP 401' }).category, 'auth');
    assert.equal(diagnoseFailure({ errmsg: '下载失败: HTTP 410' }).category, 'expired');
    assert.equal(diagnoseFailure({ errmsg: '下载失败: HTTP 404' }).category, 'notFound');
    assert.equal(diagnoseFailure({ errmsg: '下载失败: HTTP 502' }).category, 'network');
  });

  it('按关键词识别 ffmpeg、磁盘与解析问题', () => {
    assert.equal(diagnoseFailure({ errmsg: '合并外挂音轨需要可用的 ffmpeg' }).category, 'ffmpeg');
    assert.equal(diagnoseFailure({ errmsg: 'ENOSPC: no space left on device' }).category, 'disk');
    assert.equal(diagnoseFailure({ errmsg: '解析视频信息失败' }).category, 'parse');
  });

  it('区分部分分片失败与全部分片失败', () => {
    assert.equal(diagnoseFailure({ errmsg: '有 3 个分片下载失败', tsFailed: 3, tsCount: 100 }).category, 'segments');
    // 全部失败更可能是网络或鉴权问题
    assert.equal(diagnoseFailure({ errmsg: '有 100 个分片下载失败', tsFailed: 100, tsCount: 100 }).category, 'network');
  });

  it('非致命账号告警不改变分类，全部分片失败仍归为网络问题', () => {
    const result = diagnoseFailure({
      errmsg: '有 100 个分片下载失败',
      tsFailed: 100,
      tsCount: 100,
      warnings: ['账号「demo」登录态已过期，可能导致画质或功能降级'],
      hasAccount: true,
    });
    assert.equal(result.category, 'network');
  });

  it('给出建议动作，并在任务未关联账号时去掉账号引导', () => {
    assert.deepEqual(diagnoseFailure({ errmsg: '需要 ffmpeg' }).actions, ['ffmpeg', 'retry']);
    assert.deepEqual(diagnoseFailure({ errmsg: '账号登录态已过期', hasAccount: true }).actions, ['account', 'retry']);
    assert.deepEqual(diagnoseFailure({ errmsg: '账号登录态已过期' }).actions, ['retry']);
    // 解析类问题即使没有关联账号也值得引导去检查账号
    assert.deepEqual(diagnoseFailure({ errmsg: '解析失败' }).actions, ['account', 'retry']);
  });

  it('无法判断时归为 unknown 并只建议重试', () => {
    assert.deepEqual(diagnoseFailure({ errmsg: '未知错误' }), { category: 'unknown', actions: ['retry'] });
    assert.deepEqual(diagnoseFailure({}), { category: 'unknown', actions: ['retry'] });
  });
});
