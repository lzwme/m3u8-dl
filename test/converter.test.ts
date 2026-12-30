import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { buildOutputPath, isAudioFormat, resolveConversionInput, validateFormat, validateQuality } from '../src/lib/converter';

describe('converter', () => {
  let base: string;
  let root: string;

  before(async () => {
    base = await mkdtemp(join(tmpdir(), 'm3u8dl-conv-'));
    root = join(base, 'downloads');
    await import('node:fs/promises').then(fs => fs.mkdir(root, { recursive: true }));
    await writeFile(join(root, 'video.mp4'), 'x');
  });

  after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  describe('validateFormat', () => {
    it('接受白名单格式', () => {
      assert.equal(validateFormat('mp4'), 'mp4');
      assert.equal(validateFormat('MP4'), 'mp4');
      assert.equal(validateFormat('.mkv'), 'mkv');
      assert.equal(validateFormat('mp3'), 'mp3');
    });

    it('拒绝白名单外的格式', () => {
      assert.throws(() => validateFormat('exe'), /不支持的输出格式/);
      assert.throws(() => validateFormat('sh'), /不支持的输出格式/);
      assert.throws(() => validateFormat(''), /不支持的输出格式/);
    });

    it('拒绝带路径的格式（防止拼进命令行）', () => {
      assert.throws(() => validateFormat('../../etc/passwd'), /不支持的输出格式/);
    });
  });

  describe('validateQuality', () => {
    it('接受预设档位', () => {
      assert.equal(validateQuality('high'), 'high');
      assert.equal(validateQuality('LOW'), 'low');
    });

    it('缺省为中档', () => {
      assert.equal(validateQuality(''), 'medium');
      assert.equal(validateQuality(undefined as unknown as string), 'medium');
    });

    it('拒绝未知档位', () => {
      assert.throws(() => validateQuality('ultra'), /不支持的画质/);
    });
  });

  describe('isAudioFormat', () => {
    it('区分音频与视频', () => {
      assert.equal(isAudioFormat('mp3'), true);
      assert.equal(isAudioFormat('aac'), true);
      assert.equal(isAudioFormat('mp4'), false);
      assert.equal(isAudioFormat('mkv'), false);
    });
  });

  describe('resolveConversionInput', () => {
    it('接受根目录内的文件', () => {
      assert.equal(resolveConversionInput(root, join(root, 'video.mp4')), resolve(root, 'video.mp4'));
    });

    it('拒绝根目录外的文件', () => {
      assert.throws(() => resolveConversionInput(root, '/etc/passwd'), /不在允许的目录内/);
      assert.throws(() => resolveConversionInput(root, join(base, 'outside.mp4')), /不在允许的目录内/);
    });

    it('拒绝穿越路径', () => {
      assert.throws(() => resolveConversionInput(root, '../secret.mp4'), /不在允许的目录内/);
    });

    it('拒绝不存在的文件', () => {
      assert.throws(() => resolveConversionInput(root, join(root, 'nope.mp4')), /不存在/);
    });

    it('拒绝空值与 NUL', () => {
      assert.throws(() => resolveConversionInput(root, ''), /缺少输入文件/);
      assert.throws(() => resolveConversionInput(root, 'a\0b.mp4'), /非法字符/);
    });
  });

  describe('buildOutputPath', () => {
    it('同目录加 _converted 后缀', () => {
      assert.equal(buildOutputPath('/data/a/video.mp4', 'mkv'), '/data/a/video_converted.mkv');
    });

    it('替换而非追加扩展名', () => {
      assert.equal(buildOutputPath('/data/a/video.mp4', 'mp3'), '/data/a/video_converted.mp3');
    });

    it('处理无扩展名的输入', () => {
      assert.equal(buildOutputPath('/data/a/video', 'mp4'), '/data/a/video_converted.mp4');
    });
  });
});
