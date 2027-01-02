<template>
  <div class="task-item" :class="{ 'is-selected': isSelected, 'is-error': task.status === 'error' }">
    <label class="item-check" :title="$t('taskItem.selectTask', { name: task.showName })">
      <input
        type="checkbox"
        :checked="isSelected"
        :aria-label="$t('taskItem.selectTask', { name: task.showName })"
        @change="$emit('toggle-select')"
      />
    </label>

    <div class="item-body">
      <div class="item-head">
        <div class="title-wrap">
          <span class="item-title" :title="task.url">{{ task.showName }}</span>
          <span class="badge" :class="statusBadgeClass">
            <span v-if="task.status === 'resume'" class="live-dot" />
            {{ statusText }}
          </span>
        </div>

        <div class="item-actions">
          <button class="btn btn-icon" :title="$t('taskItem.detail')" :aria-label="$t('taskItem.detail')" @click="$emit('show-detail')">
            <AppIcon icon="fa-info-circle" />
          </button>
          <!-- 按状态只保留有意义的动作，不显示永远禁用的按钮 -->
          <button
            v-if="canPause"
            class="btn btn-icon"
            :title="$t('taskItem.pause')"
            :aria-label="$t('taskItem.pause')"
            @click="$emit('pause')"
          >
            <AppIcon icon="fa-pause" />
          </button>
          <button
            v-else-if="canResume"
            class="btn btn-icon"
            :title="$t('taskItem.resume')"
            :aria-label="$t('taskItem.resume')"
            @click="$emit('resume')"
          >
            <AppIcon icon="fa-play" />
          </button>
          <button
            class="btn btn-icon is-danger"
            :title="$t('taskItem.delete')"
            :aria-label="$t('taskItem.delete')"
            @click="$emit('delete')"
          >
            <AppIcon icon="fa-trash" />
          </button>
        </div>
      </div>

      <div class="item-meta">
        <span class="meta meta-size" :title="$t('taskItem.size')">
          <AppIcon icon="fa-file-video" />
          <span class="tnum">{{ formatSize(task.downloadedSize || 0) }}</span>
        </span>
        <span v-if="task.tsCount" class="meta meta-segments" :title="$t('taskItem.segments')">
          <AppIcon icon="fa-clone" />
          <span class="tnum">{{ task.tsSuccess || 0 }}/{{ task.tsCount }}</span>
        </span>
        <span v-if="task.duration" class="meta meta-duration" :title="$t('taskItem.duration')">
          <AppIcon icon="fa-clock" />
          <span class="tnum">{{ formatTimeCost(task.duration * 1000) }}</span>
        </span>
        <span
          v-if="task.status === 'resume' && task.remainingTime"
          class="meta meta-remaining"
          :title="$t('taskItem.remaining')"
        >
          <AppIcon icon="fa-hourglass-half" />
          <span class="tnum">{{ formatTimeCost(task.remainingTime) }}</span>
        </span>

        <span class="meta-links">
          <button v-if="config?.showPreview" class="meta-link" @click="$emit('preview')">
            <AppIcon icon="fa-eye" />{{ $t('taskItem.preview') }}
          </button>
          <button v-if="config?.showLocalPlay" class="meta-link is-play" @click="$emit('local-play')">
            <AppIcon icon="fa-play-circle" />{{ task.localVideo ? $t('taskItem.play') : $t('taskItem.localPlay') }}
          </button>
        </span>
      </div>

      <div class="item-progress">
        <div class="progress-track">
          <div class="progress-fill" :class="fillClass" :style="{ transform: `scaleX(${percent / 100})` }" />
        </div>
        <div class="progress-meta">
          <span class="tnum pct">{{ percent }}%</span>
          <!-- 失败分类：先告诉用户「这是哪一类问题」，再展开原始报错 -->
          <span v-if="task.status === 'error' && task.diagnosis" class="diagnosis-badge">
            {{ $t(`diagnosis.category.${task.diagnosis.category}`) }}
          </span>
          <span
            v-if="(task.adFilter?.status === 'filtered' || task.adFilter?.status === 'manual') && task.adFilter.removedDuration > 0"
            class="ad-badge"
            :title="$t('adFilter.title')"
          >
            {{ $t('task.adsBadge', { duration: task.adFilter.removedDuration }) }}
          </span>
          <!-- 失败原因直接可展开，不用 hover 猜 -->
          <button
            v-if="task.status === 'error' && task.errmsg"
            class="error-text error-toggle"
            :aria-expanded="errorExpanded"
            @click="errorExpanded = !errorExpanded"
          >
            <AppIcon :icon="errorExpanded ? 'fa-chevron-down' : 'fa-chevron-right'" />
            <span class="error-summary">{{ task.errmsg }}</span>
          </button>
          <span v-else-if="task.status === 'resume'" class="tnum speed">{{ speedText }}</span>
          <span v-else class="tnum speed">{{ avgSpeedText }}</span>
          <button v-if="warnings.length" class="warning-text warning-toggle" :aria-expanded="warningsExpanded" @click="warningsExpanded = !warningsExpanded">
            <AppIcon icon="fa-exclamation-triangle" />
            <span class="tnum">{{ warnings.length }}</span>
          </button>
        </div>

        <p v-if="task.status === 'error' && errorExpanded && task.errmsg" class="detail-text error-detail" role="alert">
          {{ task.errmsg }}
        </p>
        <ul v-if="warningsExpanded && warnings.length" class="detail-text warning-detail">
          <li v-for="(warning, index) in warnings" :key="index">{{ warning }}</li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { DownloadTask } from '@/types/task';
import { useConfigStore } from '@/stores/config';
import { formatSize, formatSpeed, formatTimeCost } from '@/utils/format';

const { t, te } = useI18n();

const props = defineProps<{
  task: DownloadTask;
  isSelected: boolean;
}>();

const errorExpanded = ref(false);
const warningsExpanded = ref(false);

/** 下载中/排队中可暂停 */
const canPause = computed(() => props.task.status === 'resume' || props.task.status === 'pending');
/** 暂停/失败可继续 */
const canResume = computed(() => props.task.status === 'pause' || props.task.status === 'error');

defineEmits<{
  (e: 'toggle-select'): void;
  (e: 'show-detail'): void;
  (e: 'preview'): void;
  (e: 'local-play'): void;
  (e: 'pause'): void;
  (e: 'resume'): void;
  (e: 'delete'): void;
}>();

const configStore = useConfigStore();
const config = computed(() => configStore.config);

const percent = computed(() => Math.min(100, Math.max(0, Math.round(props.task.progress || 0))));

const statusText = computed(() => {
  const key = `download.status.${props.task.status}`;
  return te(key) ? t(key) : props.task.status;
});

const statusBadgeClass = computed(() => {
  switch (props.task.status) {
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

const fillClass = computed(() => {
  switch (props.task.status) {
    case 'resume':
      return 'is-active';
    case 'pause':
    case 'pending':
      return 'is-paused';
    case 'error':
      return 'is-error';
    default:
      return '';
  }
});

const speedText = computed(() => props.task.speedDesc || (props.task.speed ? formatSpeed(props.task.speed) : ''));
const avgSpeedText = computed(() => props.task.avgSpeedDesc || (props.task.avgSpeed ? formatSpeed(props.task.avgSpeed) : ''));

/** 非致命告警：任务本身成功，仅可选步骤未完成 */
const warnings = computed(() => props.task.warnings || []);
</script>

<style scoped>
.task-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 18px 14px 14px;
  transition: background-color 0.15s ease;
}

.task-item + .task-item {
  border-top: 1px solid var(--line);
}

.task-item:hover {
  background-image: linear-gradient(90deg, color-mix(in srgb, var(--brand) 7%, transparent), transparent 60%);
}

.task-item.is-selected {
  background-image: linear-gradient(90deg, var(--brand-soft), transparent 70%);
}

.task-item.is-selected:hover {
  background-image: linear-gradient(90deg, color-mix(in srgb, var(--brand) 20%, transparent), transparent 70%);
}

.task-item.is-selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background-image: linear-gradient(180deg, var(--brand), var(--brand-2));
}

.item-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 26px;
  flex: none;
  cursor: pointer;
}

.item-body {
  flex: 1;
  min-width: 0;
}

.item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.item-title {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
  opacity: 0.35;
  transition: opacity 0.15s ease;
}

.task-item:hover .item-actions,
.task-item:focus-within .item-actions {
  opacity: 1;
}

.item-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 4px;
  font-size: 12px;
  color: var(--ink-3);
}

.meta {
  --meta-accent: var(--accent-indigo);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* 元信息图标按类别着色：大小/分片/耗时/剩余 */
.meta-size {
  --meta-accent: var(--accent-violet);
}

.meta-segments {
  --meta-accent: var(--accent-indigo);
}

.meta-duration {
  --meta-accent: var(--accent-amber);
}

.meta-remaining {
  --meta-accent: var(--accent-cyan);
}

.meta :deep(svg) {
  font-size: 11px;
  color: var(--meta-accent);
  opacity: 0.9;
}

.meta-links {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: -6px;
}

.meta-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--link);
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.meta-link:hover {
  background-color: var(--brand-soft);
  color: var(--link-hover);
}

.meta-link.is-play {
  color: var(--accent-emerald);
}

.meta-link.is-play:hover {
  background-color: color-mix(in srgb, var(--accent-emerald) 14%, transparent);
  color: var(--accent-emerald);
}

.item-progress {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}

.item-progress .progress-track {
  flex: 1;
}

.progress-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  flex: none;
  font-size: 11.5px;
  color: var(--ink-3);
}

.pct {
  min-width: 34px;
  text-align: right;
  font-weight: 700;
  /* 两端均取 -text 档：11.5px 小字需 >=4.5:1 */
  background-image: linear-gradient(90deg, var(--accent-indigo-text), var(--accent-pink-text));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

@supports not ((background-clip: text) or (-webkit-background-clip: text)) {
  .pct {
    background-image: none;
    color: var(--ink-2);
  }
}

.speed {
  min-width: 64px;
  text-align: right;
}

.error-text {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--status-error-text);
}

/* 失败分类徽标：与原始报错区分开，避免用户只看到一长串技术信息 */
.diagnosis-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--status-error) 14%, transparent);
  color: var(--status-error-text);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
}

.ad-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--status-success-text) 14%, transparent);
  color: var(--status-success-text);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
}

/* 失败原因可展开：hover 只能看到截断文本，点一下才能看全 */
.error-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

.error-toggle:hover .error-summary {
  text-decoration: underline;
}

.error-summary {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.warning-text {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--accent-amber-text);
  cursor: pointer;
}

.warning-text:hover {
  text-decoration: underline;
}

.detail-text {
  flex-basis: 100%;
  margin: 6px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  word-break: break-word;
  white-space: pre-wrap;
}

.error-detail {
  color: var(--status-error-text);
}

.warning-detail {
  margin-left: 14px;
  color: var(--accent-amber-text);
}

.live-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background-color: currentColor;
  animation: pulse-dot 1.6s ease-in-out infinite;
}

@media (max-width: 640px) {
  .task-item {
    padding: 12px 12px 12px 8px;
  }

  .item-actions {
    opacity: 1;
  }

  .item-title {
    font-size: 13px;
  }

  .error-text {
    max-width: 140px;
  }
}
</style>
