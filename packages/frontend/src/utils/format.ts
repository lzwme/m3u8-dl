/**
 * 格式化文件大小
 */
export function formatSize(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(2)} KB`;
  }
  if (size < 1024 * 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * 格式化速度
 */
export function formatSpeed(speed: number): string {
  if (speed < 1024) {
    return `${speed} B/s`;
  }
  if (speed < 1024 * 1024) {
    return `${(speed / 1024).toFixed(2)} KB/s`;
  }
  if (speed < 1024 * 1024 * 1024) {
    return `${(speed / (1024 * 1024)).toFixed(2)} MB/s`;
  }
  return `${(speed / (1024 * 1024 * 1024)).toFixed(2)} GB/s`;
}

/**
 * 格式化时间
 */
export function formatTimeCost(seconds: number): string {
  seconds /= 1000;
  if (seconds < 60) {
    return `${seconds}秒`;
  }
  if (seconds < 60 * 60) {
    return `${(seconds / 60).toFixed(2)}分钟`;
  }
  if (seconds < 60 * 60 * 24) {
    return `${(seconds / (60 * 60)).toFixed(2)}小时`;
  }
  return `${(seconds / (60 * 60 * 24)).toFixed(2)}天`;
}

/** 格式化播放列表时间轴（秒）为 mm:ss 或 hh:mm:ss */
export function formatTimeline(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
