/**
 * 标题与链接解析的纯函数。
 *
 * 目前只有前端在构建期使用：`packages/frontend` 通过 tsconfig paths 与
 * vite alias（`@lzwme/m3u8-dl/shared`）直接引用本源文件，Vite 会把它内联进
 * 前端产物，因此发布包里不需要 `src/shared/`。
 *
 * 后端不使用本模块。若将来要让 SDK 消费方复用，需把 `src/shared/` 加进
 * package.json 的 `files`（与 `src/types/contract.ts` 的做法一致）。
 */

/**
 * 优化 title，移除非影视名称之外的内容
 * @param title 原始标题
 * @returns 优化后的标题
 */
export function optimizeTitle(title: string): string {
  if (!title) return '';

  let optimized = title.trim();

  // 1. 匹配《》中间的部分（中文书名号）
  const matchBookTitle = optimized.match(/《([^》]+)》/);
  if (matchBookTitle) {
    optimized = matchBookTitle[1];
  }

  // 2. 匹配【】中间的部分（中文方括号）
  // const matchBracket = optimized.match(/【([^】]+)】/);
  // if (matchBracket) {
  //   optimized = matchBracket[1];
  // }

  // 3. 以 - 分隔，取前缀（通常前面是影视名称）
  if (optimized.includes(' - ')) {
    const parts = optimized.split(' - ');
    optimized = parts[0].trim();
  }

  // 4. 移除常见的后缀内容
  // 移除 "第X集"、"第X话"、"EP X" 等集数信息（保留在最后，因为可能是有用的）
  // optimized = optimized.replace(/\s*第?\d+[集话期]/g, '');
  // optimized = optimized.replace(/\s*EP\s*\d+/gi, '');
  // optimized = optimized.replace(/\s*Episode\s*\d+/gi, '');

  // 5. 移除常见的网站标识、平台标识
  optimized = optimized.replace(/\s*-\s*(在线观看|免费观看|高清|HD|1080P|720P|4K)/gi, '');
  optimized = optimized.replace(/\s*\[.*?\]/g, ''); // 移除方括号内容
  optimized = optimized.replace(/\s*\(.*?\)/g, ''); // 移除圆括号内容（但要小心，可能包含重要信息）

  // 6. 移除常见的后缀词
  optimized = optimized.replace(/\s*(完整版|未删减版|国语版|粤语版|中字|无字幕|高清版|标清版)$/gi, '');

  // 7. 清理多余空格
  optimized = optimized.replace(/\s+/g, ' ').trim();

  // 8. 如果优化后为空，返回原值
  if (!optimized) {
    return title.trim();
  }

  return optimized;
}

/**
 * 格式化 urlsText，将 urlsText 转换为 url 和 name 的数组
 * @param urlsText 原始 urlsText
 * @returns url 和 name 的数组
 */
export function urlsTextFormat(urlsText: string) {
  const items = String(urlsText || '')
    .split('\n')
    .map(line => {
      const parts = line.split(/[|｜$]+/).map(s => s.trim());
      let url = parts[0];
      let name = parts[1] || '';
      if (name.startsWith('http')) {
        [name, url] = [url, name];
      }
      return { url, name };
    })
    .filter(item => item.url.startsWith('http'));

  // 统计每个 name 出现的次数
  const nameCountMap = new Map<string, number>();
  items.forEach(item => {
    nameCountMap.set(item.name, (nameCountMap.get(item.name) || 0) + 1);
  });

  // 对于重复的 name，从第二个开始添加后缀
  const nameIndexMap = new Map<string, number>();
  return items.map(item => {
    const count = nameCountMap.get(item.name) || 0;
    if (count > 1) {
      const index = (nameIndexMap.get(item.name) || 0) + 1;
      nameIndexMap.set(item.name, index);
      if (index > 1) {
        return { ...item, name: `${item.name} (${index})` };
      }
    }
    return item;
  });
}

export interface BatchUrlRow {
  /** 原始行号，从 1 开始 */
  line: number;
  /** 解析出的 url，非法行时为空串 */
  url: string;
  name: string;
  /** 该行是否可作为下载链接 */
  valid: boolean;
  /** 非法原因，仅在 valid=false 时有值 */
  reason?: 'empty' | 'not-http' | 'invalid-url';
}

/**
 * 逐行解析批量链接，返回每一行的状态。
 *
 * 与 `urlsTextFormat` 的差别：后者只保留合法项、丢掉行号，用户看不出哪一行写错了；
 * 这里保留行号与失败原因，用于输入时的实时预览。
 */
export function parseBatchUrlRows(text: string): BatchUrlRow[] {
  return String(text || '')
    .split('\n')
    .map((raw, index) => {
      const line = index + 1;
      const trimmed = raw.trim();
      if (!trimmed) return { line, url: '', name: '', valid: false, reason: 'empty' as const };

      const parts = trimmed.split(/[|｜$]+/).map(part => part.trim());
      let url = parts[0] || '';
      let name = parts[1] || '';
      // 兼容 `文件名|链接` 的书写顺序
      if (name.startsWith('http')) [name, url] = [url, name];

      if (!/^https?:\/\//i.test(url)) {
        return { line, url: '', name, valid: false, reason: 'not-http' as const };
      }
      try {
        new URL(url);
      } catch {
        return { line, url, name, valid: false, reason: 'invalid-url' as const };
      }
      return { line, url, name, valid: true };
    });
}

/** 只取有效行，供提交使用 */
export function validBatchRows(text: string) {
  return parseBatchUrlRows(text).filter(row => row.valid);
}
