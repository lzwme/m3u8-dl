import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  buildConversionArgs,
  buildOutputPath,
  isAudioFormat,
  resolveConversionInput,
  validateFormat,
  validateQuality,
} from '../src/lib/converter';
import { listConversionSources } from '../src/server/routes/conversion';

/** 断言两个路径指向同一位置：归一化为绝对路径后比较，避免 Windows 盘符/分隔符差异 */
function assertPathEqual(actual: string, expected: string): void {
  assert.equal(resolve(actual), resolve(expected));
}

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
      assertPathEqual(buildOutputPath('/data/a/video.mp4', 'mkv'), '/data/a/video_converted.mkv');
    });

    it('替换而非追加扩展名', () => {
      assertPathEqual(buildOutputPath('/data/a/video.mp4', 'mp3'), '/data/a/video_converted.mp3');
    });

    it('处理无扩展名的输入', () => {
      assertPathEqual(buildOutputPath('/data/a/video', 'mp4'), '/data/a/video_converted.mp4');
    });
  });

  describe('buildConversionArgs', () => {
    const base = { inputPath: '/in/a.mp4', outputPath: '/out/a' };

    it('webm 使用 VP9 + Opus，不用 libx264/aac 也不加 faststart', () => {
      const args = buildConversionArgs({ ...base, outputPath: '/out/a.webm', format: 'webm', quality: 'medium' });
      assert.ok(args.includes('libvpx-vp9'));
      assert.ok(args.includes('libopus'));
      assert.ok(!args.includes('libx264'));
      assert.ok(!args.includes('-movflags'));
    });

    it('mp4 保留 libx264/aac 与 faststart', () => {
      const args = buildConversionArgs({ ...base, outputPath: '/out/a.mp4', format: 'mp4', quality: 'high' });
      assert.ok(args.includes('libx264'));
      assert.ok(args.includes('aac'));
      assert.ok(args.includes('+faststart'));
    });

    it('音频提取带 -vn 去掉视频流，且非 mov 系不加 faststart', () => {
      const mp3 = buildConversionArgs({ ...base, outputPath: '/out/a.mp3', format: 'mp3', quality: 'medium' });
      assert.ok(mp3.includes('-vn'));
      assert.ok(!mp3.includes('-c:v'));
      assert.ok(!mp3.includes('-movflags'));

      const ogg = buildConversionArgs({ ...base, outputPath: '/out/a.ogg', format: 'ogg', quality: 'low' });
      assert.ok(ogg.includes('-vn'));
      assert.ok(!ogg.includes('-movflags'));

      const m4a = buildConversionArgs({ ...base, outputPath: '/out/a.m4a', format: 'm4a', quality: 'medium' });
      assert.ok(m4a.includes('-vn'));
      assert.ok(m4a.includes('+faststart'));
    });
  });

  describe('listConversionSources 多根目录浏览', () => {
    it('可通过 selectedRoot 浏览下载目录之外的缓存根，并拒绝未授权根目录', async () => {
      const cacheRoot = join(base, 'cache');
      await mkdir(cacheRoot, { recursive: true });
      await writeFile(join(cacheRoot, 'cached.mp4'), 'x');
      await writeFile(join(cacheRoot, 'notes.txt'), 'x');

      const roots = [root, cacheRoot];
      const first = await listConversionSources(roots, '');
      assert.equal(first?.root, resolve(root));
      assert.deepEqual(
        first?.roots,
        roots.map(r => resolve(r))
      );

      const second = await listConversionSources(roots, '', cacheRoot);
      assert.equal(second?.root, resolve(cacheRoot));
      assert.deepEqual(second?.files, ['cached.mp4'], '非媒体扩展名应被过滤');

      assert.equal(await listConversionSources(roots, '', base), undefined, '未列入 allowedRoots 的根目录必须拒绝');
      assert.equal(await listConversionSources(roots, '../secret', root), undefined, '目录越界返回 undefined');
    });
  });
});
