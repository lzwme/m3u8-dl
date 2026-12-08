import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { FfmpegProgress, FfmpegSource, FfmpegStatus } from '@/types/api';
import {
  cancelFfmpegDownload,
  checkFfmpegPath,
  downloadFfmpeg,
  fetchFfmpegSources,
  fetchFfmpegStatus,
  fetchLatestFfmpegRelease,
} from '@/utils/request';
import { useConfigStore } from './config';

const emptyStatus: FfmpegStatus = {
  available: false,
  version: '',
  path: '',
  source: 'none',
  managedPath: '',
  managedExists: false,
  targetVersion: '',
};

export const useFfmpegStore = defineStore('ffmpeg', () => {
  const status = ref<FfmpegStatus>({ ...emptyStatus });
  const sources = ref<FfmpegSource[]>([]);
  const progress = ref<FfmpegProgress | null>(null);
  const checking = ref(false);
  const latestRelease = ref('');
  const latestCheckState = ref<'idle' | 'ok' | 'failed'>('idle');
  const checkingLatest = ref(false);
  const downloading = computed(() => !!progress.value && ['downloading', 'decompressing'].includes(progress.value.status));

  async function loadStatus() {
    const data = await fetchFfmpegStatus();
    if (data && typeof data.available === 'boolean') status.value = data;
    return status.value;
  }

  async function loadSources() {
    const data = await fetchFfmpegSources();
    if (data.length) sources.value = data;
    return sources.value;
  }

  async function checkPath(path: string) {
    checking.value = true;
    try {
      const result = await checkFfmpegPath(path);
      if (result.code) return { ok: false, message: result.message || '' };
      if (result.data) status.value = result.data;
      return { ok: true, message: '' };
    } finally {
      checking.value = false;
    }
  }

  async function startDownload(options: { sourceId?: string; url?: string; release?: string }) {
    progress.value = { status: 'downloading', percent: 0, downloaded: 0, size: 0, speed: 0 };
    const result = await downloadFfmpeg(options);
    if (result.code) progress.value = null;
    return result;
  }

  async function cancel() {
    await cancelFfmpegDownload();
  }

  async function checkLatest() {
    checkingLatest.value = true;
    try {
      const result = await fetchLatestFfmpegRelease();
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

  function applyProgress(data: FfmpegProgress) {
    progress.value = data;
    if (data.status === 'done' || data.status === 'error') {
      void loadStatus();
      void useConfigStore().loadConfig();
    }
  }

  function applyStatus(data: FfmpegStatus) {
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
