/**
 * 表单偏好记忆。
 *
 * 只存「用户上次的选择」，不存任务内容：避免每次打开新建对话框都要重新选一遍
 * 清晰度、批量模式这类高频选项。数据放 localStorage，不写服务端配置，
 * 因为它是纯前端体验，不该影响其他客户端。
 */

const PREFIX = 'm3u8dl-form-';

export function readFormMemory<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${PREFIX}${key}`);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    // localStorage 被禁用或值损坏时静默回退
    return fallback;
  }
}

export function writeFormMemory<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // 配额满/隐私模式下写失败不影响主流程
  }
}
