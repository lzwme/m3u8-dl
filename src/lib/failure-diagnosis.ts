/**
 * 下载失败原因分类。
 *
 * 目的不是替代 `errmsg`（原始报错仍然保留），而是给用户一个「这属于哪类问题、接下来该点哪里」的判断：
 * 分类结果只作为建议，不改变任务的失败状态。
 */

/** 失败类别 */
export type FailureCategory =
  /** 登录态缺失或失效 */
  | 'auth'
  /** 403 防盗链或无权限 */
  | 'forbidden'
  /** 直链已过期（401/410），解析器可回源刷新 */
  | 'expired'
  /** 资源不存在（404） */
  | 'notFound'
  /** 分片下载失败 */
  | 'segments'
  /** 缺少 ffmpeg 或合并失败 */
  | 'ffmpeg'
  /** 页面/接口解析失败 */
  | 'parse'
  /** 磁盘空间或写入权限 */
  | 'disk'
  /** 网络异常或服务端 5xx */
  | 'network'
  | 'unknown';

/** 建议动作，前端据此渲染一键入口 */
export type FailureAction = 'retry' | 'account' | 'ffmpeg' | 'storage' | 'headers';

export interface FailureDiagnosis {
  category: FailureCategory;
  /** 建议动作，按优先级排列 */
  actions: FailureAction[];
}

export interface DiagnoseInput {
  errmsg?: string;
  /** 失败时的 HTTP 状态码（若结果里有） */
  statusCode?: number;
  warnings?: string[];
  tsFailed?: number;
  tsCount?: number;
  /** 任务是否关联了站点账号 */
  hasAccount?: boolean;
}

/** 各分类的建议动作 */
const ACTIONS: Record<FailureCategory, FailureAction[]> = {
  auth: ['account', 'retry'],
  forbidden: ['headers', 'account', 'retry'],
  expired: ['retry'],
  notFound: ['retry'],
  segments: ['retry', 'storage'],
  ffmpeg: ['ffmpeg', 'retry'],
  parse: ['account', 'retry'],
  disk: ['storage', 'retry'],
  network: ['retry'],
  unknown: ['retry'],
};

/** 从报错文本中提取 HTTP 状态码 */
function extractStatusCode(text: string) {
  const matched = /HTTP\s+(\d{3})/i.exec(text) || /\b(4\d{2}|5\d{2})\b/.exec(text);
  return matched ? Number(matched[1]) : 0;
}

function byStatusCode(statusCode: number): FailureCategory | null {
  if (statusCode === 401) return 'auth';
  if (statusCode === 403) return 'forbidden';
  if (statusCode === 410) return 'expired';
  if (statusCode === 404) return 'notFound';
  if (statusCode >= 500) return 'network';
  return null;
}

/**
 * 按状态码与报错关键词分类。
 *
 * 关键词同时覆盖中英文（报错来自两套 i18n 与各下载库的原始信息），
 * 状态码优先于关键词，避免「HTTP 403」被误判为其它类别。
 */
export function diagnoseFailure({ errmsg, statusCode, warnings, tsFailed, tsCount, hasAccount }: DiagnoseInput): FailureDiagnosis {
  const text = [errmsg || '', ...(warnings || [])].join(' ');
  const code = statusCode || extractStatusCode(text);

  let category = byStatusCode(code);

  if (!category) {
    // 全部分片都失败更可能是网络或鉴权问题，只有部分失败才归为分片问题
    const allSegmentsFailed = (tsCount || 0) > 0 && tsFailed === tsCount;

    if (/ffmpeg/i.test(text)) category = 'ffmpeg';
    else if (/ENOSPC|EACCES|EPERM|磁盘|空间|permission denied|no space/i.test(text)) category = 'disk';
    else if (/登录|账号|未登录|cookie|sessdata|sign(?:ed)? ?in|login/i.test(text)) category = 'auth';
    else if (/防盗链|referer|forbidden|403/i.test(text)) category = 'forbidden';
    else if (/解析|parse|无法识别|未获取到/i.test(text)) category = 'parse';
    else if ((tsFailed || 0) > 0 || /分片|segment|\bts\b.*失败/i.test(text)) category = allSegmentsFailed ? 'network' : 'segments';
    else if (/timeout|超时|ECONN|ENOTFOUND|EAI_AGAIN|socket|网络|network/i.test(text)) category = 'network';
    else category = 'unknown';
  }

  const actions = [...ACTIONS[category]];
  // 任务没有关联账号时，「检查账号」通常无意义：只有解析类问题才值得引导
  if (!hasAccount && category !== 'parse' && actions.includes('account')) {
    actions.splice(actions.indexOf('account'), 1);
  }

  return { category, actions };
}
