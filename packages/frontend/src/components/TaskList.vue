<template>
  <div class="task-page">
    <PageHeader :title="$t('taskList.title')" :description="$t('taskList.subtitle')">
      <template #actions>
        <ActionButton variant="primary" icon="fa-plus" :text="$t('taskList.new')" @click="$emit('new-download')" />
        <ActionButton
          variant="secondary"
          icon="fa-pause"
          :text="$t('taskList.pauseAll')"
          @click="$emit('pause', 'all')"
        />
        <ActionButton
          variant="secondary"
          icon="fa-play"
          :text="$t('taskList.resumeAll')"
          @click="$emit('resume', 'all')"
        />
        <ActionButton
          variant="ghost"
          icon="fa-broom"
          :text="$t('taskList.clearQueue')"
          :title="queuedCount ? $t('taskList.clearQueue') : $t('taskList.clearQueueEmpty')"
          :disabled="!queuedCount"
          @click="$emit('clear-queue')"
        />
      </template>
    </PageHeader>

    <div class="stats">
      <div class="stat card-flat stat-total">
        <span class="stat-label">{{ $t('taskList.total') }}</span>
        <strong class="stat-value tnum">{{ activeTasks.length }}</strong>
      </div>
      <div class="stat card-flat stat-active">
        <span class="stat-label"><span class="dot dot-active" />{{ $t('taskList.downloading') }}</span>
        <strong class="stat-value tnum">{{ downloadingCount }}</strong>
      </div>
      <div class="stat card-flat stat-idle">
        <span class="stat-label"><span class="dot dot-idle" />{{ $t('taskList.pending') }}</span>
        <strong class="stat-value tnum">{{ pendingCount }}</strong>
      </div>
      <div class="stat card-flat stat-speed">
        <span class="stat-label">{{ $t('taskList.speed') }}</span>
        <strong class="stat-value tnum speed-value">{{ totalSpeedText }}</strong>
      </div>
    </div>

    <div class="card list-card">
      <div class="toolbar">
        <div class="search">
          <AppIcon icon="fa-search" class="search-icon" />
          <input
            ref="searchRef"
            v-model="searchInput"
            type="text"
            class="field search-input"
            :placeholder="$t('taskList.searchPlaceholder')"
            :aria-label="$t('taskList.searchLabel')"
          />
          <kbd v-if="!searchInput" class="kbd">/</kbd>
        </div>
        <div class="toolbar-right">
          <select
            :value="statusFilter"
            class="field status-select"
            @change="updateStatusFilter"
            :title="$t('taskList.filterByStatus')"
            :aria-label="$t('taskList.filterByStatus')"
          >
            <option value="">{{ $t('taskList.all') }}</option>
            <option value="resume">{{ $t('taskList.status.resume') }}</option>
            <option value="pending">{{ $t('taskList.status.pending') }}</option>
            <option value="pause">{{ $t('taskList.status.pause') }}</option>
            <option value="error">{{ $t('taskList.status.error') }}</option>
          </select>
          <button
            v-if="hasFilter"
            class="btn btn-ghost btn-sm"
            :title="$t('taskList.clearFilters')"
            :aria-label="$t('taskList.clearFilters')"
            @click="clearFilters"
          >
            <AppIcon icon="fa-times" />
            {{ $t('common.clear') }}
          </button>
        </div>
      </div>

      <Transition name="list">
        <div v-if="selectedTasks.length" class="bulk-bar">
          <span class="bulk-count">{{ $t('taskList.selectedCount', { count: selectedTasks.length }) }}</span>
          <div class="bulk-actions">
            <ActionButton
              size="sm"
              variant="secondary"
              icon="fa-pause"
              :text="$t('taskList.pauseSelected')"
              @click="$emit('pause', selectedTasks)"
            />
            <ActionButton
              size="sm"
              variant="secondary"
              icon="fa-play"
              :text="$t('taskList.resumeSelected')"
              @click="$emit('resume', selectedTasks)"
            />
            <ActionButton
              size="sm"
              variant="danger"
              icon="fa-trash"
              :text="$t('taskList.deleteSelected')"
              @click="$emit('delete', selectedTasks)"
            />
          </div>
          <button class="btn btn-ghost btn-sm" @click="tasksStore.clearSelection()">{{ $t('common.cancel') }}</button>
        </div>
      </Transition>

      <div class="select-row">
        <label class="select-all">
          <input type="checkbox" :checked="isAllSelected" :indeterminate="isIndeterminate" @change="toggleSelectAll" />
          <span>{{ $t('taskList.selectAll') }}</span>
        </label>
        <span class="select-count tnum">{{ selectedTasks.length }} / {{ filteredTasks.length }}</span>
      </div>

      <div class="task-list">
        <template v-if="loading">
          <div v-for="n in 3" :key="n" class="skeleton-row">
            <span class="skeleton skeleton-check" />
            <div class="skeleton-body">
              <span class="skeleton skeleton-line" style="width: 38%" />
              <span class="skeleton skeleton-line" style="width: 62%; height: 10px" />
              <span class="skeleton skeleton-bar" />
            </div>
          </div>
        </template>

        <template v-else>
          <TransitionGroup name="list" tag="div" class="rows">
            <TaskItem
              v-for="task in filteredTasks"
              :key="task.url"
              :task="task"
              :is-selected="selectedTasks.includes(task.url)"
              @toggle-select="toggleTaskSelection(task.url)"
              @show-detail="emit('show-detail', task)"
              @preview="preview(task.url)"
              @local-play="localPlay(task)"
              @pause="emit('pause', [task.url])"
              @resume="emit('resume', [task.url])"
              @delete="emit('delete', [task.url])"
            />
          </TransitionGroup>
          <EmptyState
            v-if="filteredTasks.length === 0"
            :filtered="hasFilter"
            @new-download="$emit('new-download')"
            @clear-filter="clearFilters"
          />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTasksStore } from '@/stores/tasks';
import { formatSpeed } from '@/utils/format';
import { toast } from '@/utils/toast';
import { envConfig } from '@/utils/env';
import ActionButton from './ActionButton.vue';
import PageHeader from './PageHeader.vue';
import TaskItem from './TaskItem.vue';
import EmptyState from './EmptyState.vue';
import type { DownloadTask } from '@/types/task';

withDefaults(
  defineProps<{
    loading?: boolean;
  }>(),
  { loading: false },
);

const { t } = useI18n();

const tasksStore = useTasksStore();

const filteredTasks = computed(() => tasksStore.filteredTasks);
const selectedTasks = computed(() => tasksStore.selectedTasks);
const statusFilter = computed(() => tasksStore.statusFilter);

/** 未完成任务全集：指标区不随搜索/筛选变化，避免"总数"显示成筛选结果 */
const activeTasks = computed(() =>
  Object.values(tasksStore.tasks).filter(
    task => task.status !== 'done' && (task.progress === undefined || task.progress < 100),
  ),
);
const downloadingCount = computed(() => activeTasks.value.filter(task => task.status === 'resume').length);
const pendingCount = computed(() => activeTasks.value.filter(task => task.status === 'pending').length);
/** 后端「清空队列」只移除 pending 任务，无等待任务时禁用按钮 */
const queuedCount = computed(() => Object.values(tasksStore.tasks).filter(task => task.status === 'pending').length);

const searchRef = ref<HTMLInputElement | null>(null);
const searchInput = ref(tasksStore.searchQuery);

const hasFilter = computed(() => Boolean(statusFilter.value || tasksStore.searchQuery));

const isAllSelected = computed(
  () => filteredTasks.value.length > 0 && selectedTasks.value.length === filteredTasks.value.length,
);
const isIndeterminate = computed(
  () => selectedTasks.value.length > 0 && selectedTasks.value.length < filteredTasks.value.length,
);

const totalSpeedText = computed(() => {
  const total = activeTasks.value.reduce((sum, task) => sum + (task.status === 'resume' ? task.speed || 0 : 0), 0);
  return total > 0 ? formatSpeed(total) : '—';
});

let searchTimeout: number | null = null;
watch(searchInput, value => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = window.setTimeout(() => {
    tasksStore.searchQuery = value;
  }, 300);
});

function updateStatusFilter(e: Event) {
  tasksStore.statusFilter = (e.target as HTMLSelectElement).value as typeof tasksStore.statusFilter;
}

function clearFilters() {
  searchInput.value = '';
  tasksStore.clearFilters();
}

function toggleSelectAll() {
  tasksStore.toggleSelectAll();
}

function toggleTaskSelection(url: string) {
  tasksStore.toggleTaskSelection(url);
}

const emit = defineEmits<{
  (e: 'new-download'): void;
  (e: 'pause', urls: string[] | 'all'): void;
  (e: 'resume', urls: string[] | 'all'): void;
  (e: 'delete', urls: string[]): void;
  (e: 'clear-queue'): void;
  (e: 'show-detail', task: DownloadTask): void;
  (e: 'local-play', data: { task: DownloadTask; url: string }): void;
}>();

function preview(url: string) {
  window.open(
    `https://m3u8-player.lzw.me?from=${envConfig.isNativeApp ? 'app' : 'webui'}&url=${encodeURIComponent(url)}`,
  );
}

function localPlay(task: DownloadTask) {
  const localPath = task.localVideo || task.localM3u8;
  if (!localPath) {
    toast({ text: t('error.noLocalFile'), type: 'error' });
    return;
  }
  emit('local-play', { task, url: location.origin + `/localplay/${localPath}` });
}

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
}

function handleSlashKey(e: KeyboardEvent) {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (isTypingTarget(e.target)) return;
  if (document.querySelector('.modal-overlay')) return;
  e.preventDefault();
  searchRef.value?.focus();
}

onMounted(() => window.addEventListener('keydown', handleSlashKey));
onUnmounted(() => window.removeEventListener('keydown', handleSlashKey));
</script>

<style scoped>
.task-page {
  display: flex;
  flex-direction: column;
  /* 抵消 .page-shell 桌面端上下内边距（20 + 40），让列表恰好填满视口剩余高度 */
  height: calc(100vh - 60px);
  height: calc(100dvh - 60px);
}

.stats {
  flex: none;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}

.stat {
  --stat-accent: var(--status-active);
  --stat-accent-text: var(--status-active-text);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  overflow: hidden;
  transition:
    box-shadow 0.2s ease,
    border-color 0.2s ease;
}

/* 顶部状态色带：每张指标卡一个状态色 */
.stat::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background-image: linear-gradient(90deg, var(--stat-accent), color-mix(in srgb, var(--stat-accent) 25%, transparent));
}

.stat::after {
  content: '';
  position: absolute;
  top: -40px;
  right: -40px;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background-image: radial-gradient(circle, color-mix(in srgb, var(--stat-accent) 16%, transparent), transparent 70%);
  pointer-events: none;
}

.stat:hover {
  border-color: color-mix(in srgb, var(--stat-accent) 45%, var(--line));
  box-shadow: 0 10px 24px -16px color-mix(in srgb, var(--stat-accent) 70%, transparent);
}

.stat-total {
  --stat-accent: var(--status-done);
}

.stat-active {
  --stat-accent: var(--status-active);
}

.stat-idle {
  --stat-accent: var(--status-pending);
}

.stat-speed {
  --stat-accent: var(--accent-cyan);
}

.stat-label {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--ink-3);
}

.stat-value {
  position: relative;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ink);
}

.speed-value {
  font-size: 16px;
  padding-top: 3px;
  /* 单一状态色，避免与「速度」语义无关的双色渐变；16px/700 大字需 >=3:1 */
  background-image: linear-gradient(90deg, var(--status-active-text), var(--accent-cyan-text));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

@supports not ((background-clip: text) or (-webkit-background-clip: text)) {
  .speed-value {
    background-image: none;
    color: var(--ink);
  }
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
}

.dot-active {
  color: var(--status-active);
  background-color: var(--status-active);
  animation: pulse-dot 1.8s ease-in-out infinite;
}

.dot-idle {
  background-color: var(--status-pending);
  opacity: 0.8;
}

.list-card {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.toolbar,
.bulk-bar,
.select-row {
  flex: none;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}

.search {
  position: relative;
  flex: 1;
  min-width: 0;
}

.search-icon {
  position: absolute;
  left: 11px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  color: var(--ink-3);
  pointer-events: none;
}

.search-input {
  padding-left: 32px;
  padding-right: 34px;
  height: 2.25rem;
  background-color: var(--surface-2);
  border-color: transparent;
}

.search-input:focus {
  background-color: var(--surface);
}

.kbd {
  position: absolute;
  right: 9px;
  top: 50%;
  transform: translateY(-50%);
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line-strong);
  border-radius: 5px;
  font-size: 11px;
  color: var(--ink-3);
  background-color: var(--surface);
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.status-select {
  width: auto;
  min-width: 104px;
  height: 2.25rem;
  background-color: var(--surface-2);
  border-color: transparent;
}

.bulk-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  background-image: linear-gradient(90deg, var(--brand-soft), transparent 80%);
  border-bottom: 1px solid var(--line);
}

.bulk-count {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--brand);
}

.bulk-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  flex-wrap: wrap;
}

.select-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--line);
  background-color: var(--surface-2);
}

.select-all {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-3);
  cursor: pointer;
}

.select-count {
  font-size: 11.5px;
  color: var(--ink-3);
  opacity: 0.8;
}

.task-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.skeleton-row {
  display: flex;
  gap: 12px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--line);
}

.skeleton-check {
  width: 17px;
  height: 17px;
  flex: none;
  border-radius: 5px;
  margin-top: 2px;
}

.skeleton-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.skeleton-line {
  height: 12px;
}

.skeleton-bar {
  height: 6px;
  border-radius: 999px;
  margin-top: 4px;
}

@media (max-width: 900px) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .task-page {
    height: auto;
  }

  .task-list {
    flex: none;
  }
}

@media (max-width: 640px) {
  .toolbar {
    flex-wrap: wrap;
    padding: 10px 12px;
  }

  .search {
    flex-basis: 100%;
  }

  .bulk-bar {
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
  }

  .select-row {
    padding: 8px 12px;
  }
}
</style>
