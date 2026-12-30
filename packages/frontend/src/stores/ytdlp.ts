import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { YtDlpProgress, YtDlpSource, YtDlpStatus } from '@/types/api';
import {
  cancelYtDlpDownload,
  checkYtDlpPath,
  downloadYtDlp,
  fetchLatestYtDlpRelease,
  fetchYtDlpSources,
  fetchYtDlpStatus,
} from '@/utils/request';
import { useConfigStore } from './config';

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

  async function loadStatus() {
    const data = await fetchYtDlpStatus();
    if (data && typeof data.available === 'boolean') status.value = data;
    return status.value;
  }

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
