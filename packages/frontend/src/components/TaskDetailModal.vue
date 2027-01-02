<template>
  <div v-if="visible" class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-3" @click.self="close">
    <div
      ref="panelRef"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      class="modal-panel max-w-2xl w-full max-h-[92vh] flex flex-col outline-none overflow-hidden"
    >
      <header class="detail-head">
        <div class="min-w-0">
          <h2 class="text-base font-semibold">{{ $t('taskDetail.title') }}</h2>
          <p v-if="task" class="detail-sub" :title="task.url">{{ task.showName || task.url }}</p>
        </div>
        <button class="btn btn-icon" :title="$t('taskDetail.close')" :aria-label="$t('taskDetail.close')" @click="close">
          <AppIcon icon="fa-times" />
        </button>
      </header>

      <div class="detail-body">
        <template v-if="task">
          <div class="detail-grid">
            <div class="detail-row">
              <span class="k">{{ $t('taskDetail.status') }}</span>
              <span class="v">
                <span class="badge" :class="statusClass">{{ statusText }}</span>
              </span>
            </div>
            <div class="detail-row">
              <span class="k">{{ $t('taskDetail.progress') }}</span>
              <span class="v tnum">{{ task.progress || 0 }}%</span>
            </div>
            <div v-if="task.threadNum" class="detail-row">
              <span class="k">{{ $t('taskDetail.threadNum') }}</span>
              <span class="v tnum">{{ task.threadNum }}</span>
            </div>
            <div class="detail-row">
              <span class="k">{{ $t('taskDetail.avgSpeed') }}</span>
              <span class="v tnum">{{ task.avgSpeedDesc || '-' }}/s</span>
            </div>
            <div v-if="task.tsCount" class="detail-row">
              <span class="k">{{ $t('taskDetail.segments') }}</span>
              <span class="v tnum">
                <span class="seg-ok">{{ task.tsSuccess || 0 }}</span>
                /
                <span class="seg-fail">{{ task.tsFailed || 0 }}</span>
                /
                {{ task.tsCount }}
              </span>
            </div>
            <div class="detail-row">
              <span class="k">{{ $t('taskDetail.size') }}</span>
              <span class="v tnum">{{ formatSize(task.downloadedSize || 0) }}</span>
            </div>
            <div v-if="task.duration" class="detail-row">
              <span class="k">{{ $t('taskDetail.duration') }}</span>
              <span class="v tnum">{{ formatTimeCost(task.duration * 1000) }}</span>
            </div>
            <div v-if="task.startTime" class="detail-row">
              <span class="k">{{ $t('taskDetail.startTime') }}</span>
              <span class="v tnum">{{ new Date(task.startTime).toLocaleString() }}</span>
            </div>
            <div v-if="task.endTime && task.status !== 'resume'" class="detail-row">
              <span class="k">{{ $t('taskDetail.endTime') }}</span>
              <span class="v tnum">{{ new Date(task.endTime).toLocaleString() }}</span>
            </div>
            <div v-if="task.status === 'resume' && task.remainingTime" class="detail-row">
              <span class="k">{{ $t('taskDetail.remainingTime') }}</span>
              <span class="v tnum">{{ formatTimeCost(task.remainingTime) }}</span>
            </div>
            <div v-if="accountLabel" class="detail-row">
              <span class="k">{{ $t('taskDetail.account') }}</span>
              <span class="v">{{ accountLabel }}</span>
            </div>
          </div>

          <div class="detail-block">
            <span class="k">{{ $t('taskDetail.downloadUrl') }}</span>
            <div class="path-box">
              <code>{{ task.url }}</code>
              <button class="btn btn-secondary btn-sm" :title="$t('taskDetail.copy')" @click="copy(task.url)">
                <AppIcon icon="fa-copy" />
              </button>
            </div>
          </div>

          <div v-if="task.localVideo || task.options?.saveDir" class="detail-block">
            <span class="k">{{ $t('taskDetail.saveLocation') }}</span>
            <div class="path-box">
              <code>{{ task.localVideo || task.options?.saveDir || '-' }}</code>
              <button
                class="btn btn-secondary btn-sm"
                :title="$t('taskDetail.copy')"
                @click="copy(task.localVideo || task.options?.saveDir || '')"
              >
                <AppIcon icon="fa-copy" />
              </button>
            </div>
          </div>

          <div v-if="task.cacheDir" class="detail-block">
            <span class="k">{{ $t('taskDetail.cacheDir') }}</span>
            <div class="path-box">
              <code>{{ task.cacheDir }}</code>
              <button class="btn btn-secondary btn-sm" :title="$t('taskDetail.copy')" @click="copy(task.cacheDir || '')">
                <AppIcon icon="fa-copy" />
              </button>
              <button
                v-if="isNativeApp"
                class="btn btn-secondary btn-sm"
                :title="$t('taskDetail.openFolder')"
                @click="openFolder(task.cacheDir || '')"
              >
                <AppIcon icon="fa-folder-open" />
              </button>
            </div>
          </div>

          <div v-if="task.errmsg" class="detail-block">
            <span class="k">{{ $t('taskDetail.relatedInfo') }}</span>
            <p class="error-box">{{ task.errmsg }}</p>
          </div>

          <div v-if="task.diagnosis" class="detail-block">
            <span class="k">{{ $t('diagnosis.title') }}</span>
            <div class="diagnosis-box">
              <p class="diagnosis-category">{{ $t(`diagnosis.category.${task.diagnosis.category}`) }}</p>
              <p class="diagnosis-hint">{{ $t(`diagnosis.hint.${task.diagnosis.category}`) }}</p>
              <div class="diagnosis-actions">
                <button
                  v-for="action in task.diagnosis.actions"
                  :key="action"
                  class="btn btn-secondary btn-sm"
                  @click="runDiagnosisAction(action)"
                >
                  {{ $t(`diagnosis.action.${action}`) }}
                </button>
              </div>
            </div>
          </div>

          <div v-if="warnings.length" class="detail-block">
            <span class="k">{{ $t('task.warnings') }}</span>
            <ul class="warning-box">
              <li v-for="(warning, index) in warnings" :key="index">
                <AppIcon icon="fa-exclamation-triangle" />
                <span>{{ warning }}</span>
              </li>
            </ul>
          </div>

          <div v-if="task.adFilter" class="detail-block">
            <span class="k">{{ $t('adFilter.title') }}</span>
            <AdFilterSummary :stats="task.adFilter" />
            <div
              v-if="(task.adFilter.status === 'filtered' || task.adFilter.status === 'manual') && task.adFilter.ranges.length"
              class="ad-filter-actions"
            >
              <button type="button" class="btn btn-secondary btn-sm" @click="redownloadAdOption(false)">
                {{ $t('adFilter.redownloadDetected') }}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" @click="redownloadAdOption(true)">
                {{ $t('adFilter.redownloadKeepAds') }}
              </button>
            </div>
          </div>
        </template>
      </div>

      <footer class="detail-foot">
        <button class="btn btn-secondary" @click="close">{{ $t('taskDetail.close') }}</button>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { adRangesToIgnoreSegments } from '@lzwme/m3u8-dl/contract';
import AdFilterSummary from '@/components/AdFilterSummary.vue';
import type { FailureAction } from '@/types/api';
import type { DownloadTask, DownloadTaskOptions } from '@/types/task';
import { formatSize, formatTimeCost } from '@/utils/format';
import { resumeDownload } from '@/utils/request';
import { toast } from '@/utils/toast';
import { copyToClipboard } from '@/utils/clipboard';
import { useAccountsStore } from '@/stores/accounts';
import { useOpenFolder } from '@/composables/useOpenFolder';
import { useModalClose } from '@/composables/useModal';

const { t, te } = useI18n();
const router = useRouter();
const { openFolder, isNativeApp } = useOpenFolder();
const accountsStore = useAccountsStore();

const props = defineProps<{
  visible: boolean;
  task: DownloadTask | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const panelRef = ref<HTMLElement | null>(null);

function close() {
  emit('close');
}

const statusText = computed(() => {
  const status = props.task?.status;
  if (!status) return '-';
  const key = `download.status.${status}`;
  return te(key) ? t(key) : status;
});

const statusClass = computed(() => {
  switch (props.task?.status) {
    case 'resume':
      return 'badge-active';
    case 'pending':
    case 'pause':
      return 'badge-warning';
    case 'error':
      return 'badge-danger';
    case 'done':
      return 'badge-success';
    default:
      return 'badge-neutral';
  }
});

/** 非致命告警：任务本身成功，仅可选步骤未完成 */
const warnings = computed(() => props.task?.warnings || []);

/** 打开全局新建下载弹窗并预填广告处理参数 */
const showGlobalNewDownload = inject<((data?: DownloadTaskOptions) => void) | undefined>('showGlobalNewDownload');

function redownloadAdOption(keepAds: boolean) {
  const task = props.task;
  if (!task) return;
  const ranges = task.adFilter?.ranges || [];
  const ignoreSegments = keepAds || !ranges.length ? undefined : adRangesToIgnoreSegments(ranges);
  const headers = task.options?.headers || (typeof task.dlOptions?.headers === 'string' ? task.dlOptions.headers : undefined);
  const accountId = task.options?.accountId || task.dlOptions?.accountId;
  const quality = task.dlOptions?.quality ?? task.options?.quality;
  close();
  showGlobalNewDownload?.({
    url: task.url,
    filename: task.options?.filename || task.dlOptions?.filename,
    ignoreSegments,
    filterAds: false,
    headers,
    accountId,
    quality,
  });
}

/** 任务使用的站点账号（仅展示名称，Cookie 不下发） */
const accountLabel = computed(() => {
  const id = props.task?.options?.accountId || props.task?.dlOptions?.accountId;
  if (!id) return '';
  const account = accountsStore.accounts.find(item => item.id === id);
  return account ? t('account.displayName', { label: account.label, site: account.site }) : id;
});

watch(
  () => props.visible,
  visible => {
    // 账号列表可能尚未加载：打开详情时补拉一次
    if (visible && !accountsStore.accounts.length) void accountsStore.load();
  },
  { immediate: true }
);

function copy(text: string) {
  return copyToClipboard(text)
    .then(() => toast({ text: t('toast.copySuccess'), type: 'success' }))
    .catch(error => {
      console.error('复制失败:', error);
      toast({ text: t('toast.copyFailed'), type: 'error' });
    });
}

/** 失败诊断建议动作：重试直接恢复任务，其余跳到对应的设置页 */
async function runDiagnosisAction(action: FailureAction) {
  const url = props.task?.url;
  if (!url) return;

  if (action === 'retry') {
    const result = await resumeDownload([url]);
    toast({ text: result.message || t('diagnosis.retried'), type: result.code ? 'error' : 'success' });
    close();
    return;
  }

  const tab: Record<Exclude<FailureAction, 'retry'>, string> = {
    account: 'accounts',
    ffmpeg: 'components',
    storage: 'storage',
    headers: 'general',
  };
  close();
  void router.push({ path: '/page/config', query: { tab: tab[action] } });
}

useModalClose(
  () => props.visible,
  close,
  panelRef,
);
</script>

<style scoped>
.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}

.detail-sub {
  margin-top: 2px;
  max-width: 520px;
  font-size: 12px;
  color: var(--ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-body {
  flex: 1;
  overflow-y: auto;
  padding: 6px 18px 16px;
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0 28px;
}

.detail-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px dashed var(--line);
  font-size: 13px;
}

.k {
  flex: none;
  font-size: 12px;
  color: var(--ink-3);
}

.v {
  min-width: 0;
  color: var(--ink);
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-block {
  margin-top: 14px;
}

.path-box {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 6px 8px 6px 10px;
  background-color: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.path-box code {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink-2);
  word-break: break-all;
}

.error-box {
  margin-top: 6px;
  padding: 10px 12px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--status-error-text);
  background-color: color-mix(in srgb, var(--status-error-text) 8%, transparent);
  border-radius: 10px;
  word-break: break-word;
}

.warning-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
  padding: 10px 12px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--accent-amber-text);
  background-color: color-mix(in srgb, var(--accent-amber) 10%, transparent);
  border-radius: 10px;
  word-break: break-word;
}

.warning-box li {
  display: flex;
  gap: 6px;
  align-items: flex-start;
}

.ad-filter-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

/* 失败诊断：分类 + 建议动作，与原始报错区分开 */
.diagnosis-box {
  margin-top: 6px;
  padding: 10px 12px;
  font-size: 12.5px;
  line-height: 1.6;
  background-color: var(--surface-2);
  border-radius: 10px;
}

.diagnosis-category {
  font-weight: 600;
  color: var(--status-error-text);
}

.diagnosis-hint {
  margin-top: 2px;
  color: var(--ink-2);
}

.diagnosis-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.seg-ok {
  color: var(--status-active-text);
}

.seg-fail {
  color: var(--status-error-text);
}

.detail-foot {
  display: flex;
  justify-content: flex-end;
  padding: 12px 18px;
  border-top: 1px solid var(--line);
}

@media (max-width: 640px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .detail-sub {
    max-width: 220px;
  }
}
</style>
