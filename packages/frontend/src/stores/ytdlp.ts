import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { YtDlpProgress, YtDlpSource, YtDlpStatus } from '@/types/api';
import {
  cancelYtDlpDownload,
  checkYtDlpPath,
  downloadYtDlp,
  fetchLatestYtDlpRelease,
  fetchYtDlpSources,
  request,
} from '@/utils/request';
import { useConfigStore } from './config';

/** 初始占位：probeState 为 pending，明确表示「还没检测到」，而不是「没安装」。 */
const emptyStatus: YtDlpStatus = {
  available: false,
  version: '',
  path: '',
  source: 'none',
  managedPath: '',
  managedExists: false,
  platformSupported: false,
  managedUpdatable: false,
  latestVersion: '',
  probeState: 'pending',
};

export const useYtDlpStore = defineStore('ytdlp', () => {
  const status = ref<YtDlpStatus>({ ...emptyStatus });
  const sources = ref<YtDlpSource[]>([]);
  const progress = ref<YtDlpProgress | null>(null);
  const checking = ref(false);
  const latestRelease = ref('');
  const latestCheckState = ref<'idle' | 'ok' | 'failed'>('idle');
  const checkingLatest = ref(false);
  const downloading = computed(() => !!progress.value && ['downloading', 'verifying', 'installing'].includes(progress.value.status));

  /** 托管版本落后于最新版，或根本不可用 */
  const hasUpdate = computed(() => {
    if (!status.value.latestVersion) return false;
    return !status.value.available || status.value.version !== status.value.latestVersion;
  });

  /**
   * 拉取探测状态。
   *
   * 请求失败时**不覆盖**成「未安装」：把状态标为 failed 并保留已探测到的结果，
   * 否则网络抖动会被误报成组件缺失。
   */
  async function loadStatus() {
    const result = await request<YtDlpStatus>('/api/ytdlp/status');
    if (result.code === 0 && result.data && typeof result.data.available === 'boolean') {
      status.value = result.data;
      return status.value;
    }
    status.value = {
      ...status.value,
      probeState: 'failed',
      probeError: result.message || '状态检测请求失败',
    };
    return status.value;
  }

  /** 探测是否已有确定结论（完成或失败），用于区分「检测中」与「未安装」 */
  const probeSettled = computed(() => status.value.probeState === 'done' || status.value.probeState === 'failed');
  /** 只有探测完成且明确未找到，才是「确定未安装」 */
  const isMissing = computed(() => status.value.probeState === 'done' && !status.value.available);
  /** 探测失败，结果不可信 */
  const probeFailed = computed(() => status.value.probeState === 'failed');

  async function loadSources(release?: string) {
    const data = await fetchYtDlpSources(release);
    if (data.length) sources.value = data;
    return sources.value;
  }

  async function checkPath(path: string) {
    checking.value = true;
    try {
      const result = await checkYtDlpPath(path);
      if (result.code) return { ok: false, message: result.message || '' };
      if (result.data) status.value = result.data;
      return { ok: true, message: '' };
    } finally {
      checking.value = false;
    }
  }

  async function startDownload(options: { sourceId?: string; url?: string; release?: string }) {
    progress.value = { status: 'downloading', percent: 0, downloaded: 0, size: 0, speed: 0 };
    const result = await downloadYtDlp(options);
    if (result.code) progress.value = null;
    return result;
  }

  async function cancel() {
    await cancelYtDlpDownload();
  }

  async function checkLatest() {
    checkingLatest.value = true;
    try {
      const result = await fetchLatestYtDlpRelease();
      if (result) {
        latestRelease.value = result.release;
        latestCheckState.value = result.online ? 'ok' : 'failed';
      } else {
        latestCheckState.value = 'failed';
      }
      return latestRelease.value;
    } finally {
      checkingLatest.value = false;
    }
  }

  function applyProgress(data: YtDlpProgress) {
    progress.value = data;
    if (data.status === 'done' || data.status === 'error') {
      void loadStatus();
      void useConfigStore().loadConfig();
    }
  }

  function applyStatus(data: YtDlpStatus) {
    if (data && typeof data.available === 'boolean') status.value = data;
  }

  return {
    status,
    sources,
    progress,
    checking,
    latestRelease,
    latestCheckState,
    checkingLatest,
    downloading,
    hasUpdate,
    probeSettled,
    isMissing,
    probeFailed,
    loadStatus,
    loadSources,
    checkPath,
    startDownload,
    cancel,
    checkLatest,
    applyProgress,
    applyStatus,
  };
});
