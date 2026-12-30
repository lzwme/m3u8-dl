<template>
  <div class="conversion-page">
    <PageHeader :title="$t('conversion.title')" :description="$t('conversion.subtitle')">
      <template #actions>
        <ActionButton variant="primary" icon="fa-plus" :text="$t('conversion.new')" @click="showDialog = true" />
        <ActionButton
          variant="secondary"
          icon="fa-play"
          :text="$t('conversion.startAll')"
          :disabled="!pendingCount"
          @click="$emit('start-all')"
        />
        <ActionButton
          variant="ghost"
          icon="fa-broom"
          :text="$t('conversion.clearDone')"
          :disabled="!doneCount"
          @click="$emit('clear-done')"
        />
      </template>
    </PageHeader>

    <div class="stats">
      <div class="stat card-flat">
        <span class="stat-label">{{ $t('conversion.total') }}</span>
        <strong class="stat-value tnum">{{ tasks.length }}</strong>
      </div>
      <div class="stat card-flat">
        <span class="stat-label">{{ $t('conversion.converting') }}</span>
        <strong class="stat-value tnum">{{ convertingCount }}</strong>
      </div>
      <div class="stat card-flat">
        <span class="stat-label">{{ $t('conversion.pending') }}</span>
        <strong class="stat-value tnum">{{ pendingCount }}</strong>
      </div>
      <div class="stat card-flat">
        <span class="stat-label">{{ $t('conversion.done') }}</span>
        <strong class="stat-value tnum">{{ doneCount }}</strong>
      </div>
    </div>

    <div class="card list-card">
      <div v-if="loading" class="list-loading">
        <LoadingSpinner />
      </div>
      <EmptyState
        v-else-if="!tasks.length"
        icon="fa-exchange-alt"
        :title="$t('conversion.empty.title')"
        :desc="$t('conversion.empty.desc')"
        :hint="$t('conversion.empty.hint')"
        :cta-text="$t('conversion.empty.cta')"
        @new-download="showDialog = true"
      />
      <div v-else class="task-list">
        <div v-for="task in tasks" :key="task.id" class="task-item">
          <div class="item-main">
            <div class="item-title-row">
              <span class="item-title" :title="task.inputPath">{{ fileName(task.inputPath) }}</span>
              <span class="badge" :class="badgeClass(task.status)">{{ statusText(task.status) }}</span>
              <span class="badge badge-neutral">{{ task.format.toUpperCase() }}</span>
            </div>
            <div class="item-meta">
              <span class="meta">{{ $t('conversion.quality') }}: {{ task.quality }}</span>
              <span v-if="task.status === 'converting'" class="meta tnum">{{ task.progress }}%</span>
              <span v-if="task.error" class="meta error-text" :title="task.error">{{ task.error }}</span>
            </div>
            <div v-if="task.status === 'converting'" class="progress-track">
              <div class="progress-fill is-active" :style="{ transform: `scaleX(${task.progress / 100})` }" />
            </div>
          </div>

          <div class="item-actions">
            <button
              v-if="task.status === 'converting'"
              class="btn btn-icon"
              :title="$t('conversion.cancel')"
              :aria-label="$t('conversion.cancel')"
              @click="$emit('cancel', task.id)"
            >
              <AppIcon icon="fa-stop" />
            </button>
            <button
              v-else-if="task.status !== 'done'"
              class="btn btn-icon"
              :title="$t('conversion.start')"
              :aria-label="$t('conversion.start')"
              @click="$emit('start', task.id)"
            >
              <AppIcon icon="fa-play" />
            </button>
            <button
              class="btn btn-icon is-danger"
              :title="$t('conversion.delete')"
              :aria-label="$t('conversion.delete')"
              @click="$emit('delete', task.id)"
            >
              <AppIcon icon="fa-trash" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <ConversionDialog
      :visible="showDialog"
      :options="options"
      @close="showDialog = false"
      @submit="handleSubmit"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import ActionButton from './ActionButton.vue';
import AppIcon from './AppIcon.vue';
import ConversionDialog from './ConversionDialog.vue';
import EmptyState from './EmptyState.vue';
import LoadingSpinner from './LoadingSpinner.vue';
import PageHeader from './PageHeader.vue';
import type { ConversionTask } from '@/types/conversion';

const props = defineProps<{
  tasks: ConversionTask[];
  loading?: boolean;
  options: { videoFormats: string[]; audioFormats: string[]; qualities: string[] };
}>();

const { t } = useI18n();
const showDialog = ref(false);

const convertingCount = computed(() => props.tasks.filter(task => task.status === 'converting').length);
const pendingCount = computed(() => props.tasks.filter(task => task.status === 'pending' || task.status === 'failed').length);
const doneCount = computed(() => props.tasks.filter(task => task.status === 'done').length);

function fileName(path: string) {
  return path.split(/[\\/]/).pop() || path;
}

function badgeClass(status: string) {
  switch (status) {
    case 'converting':
      return 'badge-active';
    case 'done':
      return 'badge-success';
    case 'failed':
      return 'badge-danger';
    default:
      return 'badge-warning';
  }
}

function statusText(status: string) {
  const key = `conversion.status.${status}`;
  return t(key);
}

const emit = defineEmits<{
  (e: 'start', id: string): void;
  (e: 'cancel', id: string): void;
  (e: 'delete', id: string): void;
  (e: 'start-all'): void;
  (e: 'clear-done'): void;
  (e: 'submit', payload: { inputPath: string; format: string; quality: string; startNow: boolean }): void;
}>();

function handleSubmit(payload: { inputPath: string; format: string; quality: string; startNow: boolean }) {
  emit('submit', payload);
  showDialog.value = false;
}
</script>

<style scoped>
.conversion-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
}

.stat-label {
  font-size: 11.5px;
  color: var(--ink-3);
}

.stat-value {
  font-size: 20px;
  font-weight: 700;
  color: var(--ink);
}

.list-card {
  flex: 1;
  min-height: 200px;
  overflow: auto;
}

.list-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px;
}

.task-item {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line);
}

.task-item:last-child {
  border-bottom: 0;
}

.item-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.item-title-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.item-title {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 11.5px;
  color: var(--ink-3);
}

.error-text {
  overflow: hidden;
  max-width: 320px;
  color: var(--status-error-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.progress-track {
  height: 4px;
  overflow: hidden;
  background: var(--line);
  border-radius: 2px;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent-indigo), var(--accent-pink));
  transform-origin: left;
  transition: transform 0.3s var(--ease-soft);
}
</style>
