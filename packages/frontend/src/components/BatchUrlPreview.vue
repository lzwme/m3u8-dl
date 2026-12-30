<template>
  <div class="batch-preview" :class="{ 'is-empty': rows.length === 0 }">
    <div class="preview-head">
      <span class="preview-title">{{ $t('batchPreview.title') }}</span>
      <span class="preview-counts">
        <span class="count is-valid">
          <AppIcon icon="fa-check-circle" />
          {{ $t('batchPreview.valid', { count: validCount }) }}
        </span>
        <span v-if="invalidCount" class="count is-invalid">
          <AppIcon icon="fa-exclamation-circle" />
          {{ $t('batchPreview.invalid', { count: invalidCount }) }}
        </span>
      </span>
    </div>

    <div v-if="rows.length" class="preview-list">
      <div v-for="row in visibleRows" :key="row.line" class="preview-row" :class="{ 'is-invalid': !row.valid }">
        <span class="row-line tnum">{{ row.line }}</span>
        <span v-if="row.valid" class="row-url" :title="row.url">{{ row.url }}</span>
        <span v-else class="row-error">{{ errorText(row.reason) }}</span>
        <AppIcon :icon="row.valid ? 'fa-check' : 'fa-times'" class="row-icon" :class="row.valid ? 'is-ok' : 'is-bad'" />
      </div>
    </div>
    <p v-else class="preview-empty">{{ $t('batchPreview.empty') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { parseBatchUrlRows } from '@lzwme/m3u8-dl/shared';

const props = defineProps<{
  /** 原始输入文本 */
  text: string;
  /** 最多展示多少行，超出折叠，避免长列表撑爆弹窗 */
  maxRows?: number;
}>();

const { t } = useI18n();

const allRows = computed(() => parseBatchUrlRows(props.text));
/** 空行不计入统计，但保留行号 */
const rows = computed(() => allRows.value.filter(row => row.reason !== 'empty'));
const validCount = computed(() => rows.value.filter(row => row.valid).length);
const invalidCount = computed(() => rows.value.length - validCount.value);
const visibleRows = computed(() => rows.value.slice(0, props.maxRows ?? 50));

function errorText(reason?: string) {
  if (!reason) return '';
  return t(`batchPreview.reason.${reason}`);
}

defineExpose({ validCount, invalidCount, rows });
</script>

<style scoped>
.batch-preview {
  margin-top: 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
  overflow: hidden;
}

.batch-preview.is-empty {
  background: transparent;
}

.preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  font-size: 12px;
}

.preview-title {
  font-weight: 600;
  color: var(--ink-2);
}

.preview-counts {
  display: flex;
  gap: 12px;
}

.count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.count.is-valid {
  color: var(--status-success-text);
}

.count.is-invalid {
  color: var(--status-error-text);
}

.preview-list {
  max-height: 144px;
  overflow-y: auto;
  padding: 4px;
}

.preview-row {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.preview-row:nth-child(odd) {
  background: var(--surface-1);
}

.row-line {
  color: var(--ink-3);
  text-align: right;
}

.row-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  color: var(--ink-2);
}

.row-error {
  color: var(--status-error-text);
}

.row-icon {
  font-size: 11px;
}

.row-icon.is-ok {
  color: var(--status-success-text);
}

.row-icon.is-bad {
  color: var(--status-error-text);
}

.preview-empty {
  margin: 0;
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-3);
}
</style>
