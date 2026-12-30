import assert from 'node:assert/strict';
import { isAbsolute, resolve, sep } from 'node:path';
import { describe, it } from 'node:test';
import { isWithinRoot, normalizeSaveDir, resolveWithin, sanitizeFilename, sanitizeRelativePath } from '../src/lib/safe-path';

describe('safe-path', () => {
  describe('sanitizeFilename', () => {
    it('保留中文、字母、数字与扩展名', () => {
      assert.equal(sanitizeFilename('第01集 测试.mp4'), '第01集 测试.mp4');
    });

    it('替换路径分隔符，杜绝 ../', () => {
      assert.equal(sanitizeFilename('../../etc/passwd'), '.._.._etc_passwd');
      assert.equal(sanitizeFilename('a/b/c.mp4'), 'a_b_c.mp4');
      assert.equal(sanitizeFilename('a\\b\\c.mp4'), 'a_b_c.mp4');
    });

    it('替换 Windows 非法字符', () => {
      assert.equal(sanitizeFilename('a<b>c:d"e|f?g*h.mp4'), 'a_b_c_d_e_f_g_h.mp4');
    });

    it('丢弃控制字符（NUL 会截断 C 侧路径）', () => {
      assert.equal(sanitizeFilename('a\u0000b\u001fc.mp4'), 'abc.mp4');
    });

    it('去掉末尾点与空格（Windows 会静默裁剪）', () => {
      assert.equal(sanitizeFilename('name.mp4   '), 'name.mp4');
      assert.equal(sanitizeFilename('name...'), 'name');
    });

    it('纯点号名字回退到兜底名', () => {
      assert.equal(sanitizeFilename('.'), 'download');
      assert.equal(sanitizeFilename('..'), 'download');
      assert.equal(sanitizeFilename('...'), 'download');
    });

    it('空值与非法输入回退到兜底名', () => {
      assert.equal(sanitizeFilename(undefined), 'download');
      assert.equal(sanitizeFilename(''), 'download');
      assert.equal(sanitizeFilename('   '), 'download');
      assert.equal(sanitizeFilename('???'), 'download');
    });

    it('截断时保留扩展名', () => {
      const long = `${'a'.repeat(200)}.mp4`;
      const result = sanitizeFilename(long);
      assert.equal(result.length, 120);
      assert.equal(result.endsWith('.mp4'), true);
    });

    it('按码点截断，不切断代理对', () => {
      // emoji 占两个 UTF-16 码元
      const result = sanitizeFilename('😀'.repeat(200));
      assert.equal([...result].length, 120);
      assert.equal(result.includes('�'), false);
    });

    it('支持自定义兜底名与长度', () => {
      assert.equal(sanitizeFilename('???', { fallback: 'untitled' }), 'untitled');
      assert.equal(sanitizeFilename('abcdef.mp4', { maxLength: 5 }), 'a.mp4');
    });
  });

  describe('sanitizeRelativePath', () => {
    it('保留合法的媒体库相对路径', () => {
      assert.equal(sanitizeRelativePath('三体/Season 01/三体 - S01E01.mp4'), '三体/Season 01/三体 - S01E01.mp4');
    });

    it('逐段清洗，不破坏子目录结构', () => {
      assert.equal(sanitizeRelativePath('剧集/第 1 季/第<1>集.mp4'), '剧集/第 1 季/第_1_集.mp4');
    });

    it('拒绝上级目录', () => {
      assert.throws(() => sanitizeRelativePath('../evil.mp4'), /上级目录/);
      assert.throws(() => sanitizeRelativePath('a/../../b.mp4'), /上级目录/);
    });

    it('拒绝绝对路径', () => {
      assert.throws(() => sanitizeRelativePath('/etc/passwd'), /绝对路径/);
      assert.throws(() => sanitizeRelativePath('C:\\Windows\\a.mp4'), /绝对路径/);
    });

    it('反斜杠统一为分隔符', () => {
      assert.equal(sanitizeRelativePath('剧集\\第1集.mp4'), '剧集/第1集.mp4');
    });

    it('去掉空段与当前目录段', () => {
      assert.equal(sanitizeRelativePath('a//./b.mp4'), 'a/b.mp4');
    });

    it('空值回退为单层兜底名', () => {
      assert.equal(sanitizeRelativePath(undefined), 'download');
    });
  });

  describe('isWithinRoot', () => {
    const root = resolve('/data/downloads');

    it('根目录自身在内', () => {
      assert.equal(isWithinRoot(root, root), true);
    });

    it('子路径在内', () => {
      assert.equal(isWithinRoot(root, resolve(root, 'a.mp4')), true);
      assert.equal(isWithinRoot(root, resolve(root, '剧集/第1集.mp4')), true);
    });

    it('父目录不在内', () => {
      assert.equal(isWithinRoot(root, resolve(root, '..')), false);
      assert.equal(isWithinRoot(root, resolve(root, '../a.mp4')), false);
    });

    it('同前缀兄弟目录不在内（startsWith 会误判）', () => {
      assert.equal(isWithinRoot('/data/downloads', '/data/downloads2/a.mp4'), false);
      assert.equal(isWithinRoot('/data/downloads', '/data/downloads-evil/a.mp4'), false);
    });
  });

  describe('resolveWithin', () => {
    const root = resolve('/data/downloads');

    it('返回根内的绝对路径', () => {
      const result = resolveWithin(root, 'a.mp4');
      assert.equal(result, resolve(root, 'a.mp4'));
      assert.equal(isAbsolute(result), true);
    });

    it('允许合法子目录', () => {
      assert.equal(resolveWithin(root, '剧集/第1集.mp4'), resolve(root, '剧集/第1集.mp4'));
    });

    it('拒绝逃出根目录', () => {
      assert.throws(() => resolveWithin(root, '../a.mp4'), /超出允许的目录/);
      assert.throws(() => resolveWithin(root, '../../etc/passwd'), /超出允许的目录/);
    });

    it('拒绝绝对路径', () => {
      assert.throws(() => resolveWithin(root, '/etc/passwd'), /超出允许的目录/);
    });

    it(`在 POSIX 上跨平台分隔符行为一致（当前 sep=${sep}）`, () => {
      assert.throws(() => resolveWithin(root, `..${sep}a.mp4`), /超出允许的目录/);
    });
  });

  describe('normalizeSaveDir', () => {
    it('去掉首尾空白', () => {
      assert.equal(normalizeSaveDir('  /data/downloads  '), '/data/downloads');
    });

    it('空值返回 undefined', () => {
      assert.equal(normalizeSaveDir(undefined), undefined);
      assert.equal(normalizeSaveDir(''), undefined);
      assert.equal(normalizeSaveDir('   '), undefined);
    });

    it('拒绝含 NUL 的目录', () => {
      assert.throws(() => normalizeSaveDir('/data/\0x'), /非法字符/);
    });
  });
});
