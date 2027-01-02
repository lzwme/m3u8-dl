<template>
  <div class="ad-filter-summary rounded-lg bg-gray-50 border border-gray-100 p-3 space-y-2 text-xs">
    <div class="flex flex-wrap items-center gap-2">
      <span class="font-medium text-gray-800">{{ summaryText }}</span>
      <span v-if="stats.removedDuration > 0 && stats.originalDuration > 0" class="badge badge-neutral">
        {{ $t('adFilter.ratio', { ratio: Math.round((stats.removedDuration / stats.originalDuration) * 100) }) }}
      </span>
    </div>

    <template v-if="stats.ranges.length">
      <p class="text-hint">{{ $t('adFilter.ranges') }}</p>
      <div class="space-y-1">
        <label
          v-for="(range, index) in stats.ranges"
          :key="`${range.start}-${range.end}`"
          class="flex flex-wrap items-center gap-2 rounded-md bg-white border border-gray-100 px-2 py-1.5"
        >
          <input
            v-if="selectable"
            type="checkbox"
            :checked="selected?.includes(index) ?? false"
            :aria-label="`${formatTimeline(range.start)} - ${formatTimeline(range.end)}`"
            @change="toggle(index)"
          />
          <span class="font-mono text-blue-600">{{ formatTimeline(range.start) }} - {{ formatTimeline(range.end) }}</span>
          <span class="text-hint">({{ range.count }})</span>
          <span
            v-for="reason in range.reasons"
            :key="reason"
            class="badge badge-neutral"
          >
            {{ reasonText(reason) }}
          </span>
        </label>
      </div>
      <p v-if="selectable" class="text-hint">{{ $t('adFilter.selectHint') }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AdFilterReason, AdFilterStats } from '@/types/api';
import { formatTimeline } from '@/utils/format';

const props = defineProps<{
  stats: AdFilterStats;
  /** 传入时展示可勾选区间（下载前预览模式） */
  selected?: number[];
}>();

const emit = defineEmits<{
  (e: 'update:selected', value: number[]): void;
}>();

const selectable = computed(() => props.selected !== undefined);
const { t, te } = useI18n();

const summaryText = computed(() => {
  const params = {
    count: props.stats.removedCount,
    duration: props.stats.removedDuration,
    ratio: props.stats.originalDuration
      ? Math.round((props.stats.removedDuration / props.stats.originalDuration) * 100)
      : 0,
  };
  if (selectable.value && props.stats.status === 'filtered') {
    return t('adFilter.detected', { count: props.stats.ranges.length, duration: props.stats.removedDuration });
  }
  const key = `adFilter.status.${props.stats.status}`;
  return te(key) ? t(key, params) : props.stats.status;
});

function reasonText(reason: AdFilterReason): string {
  const key = `adFilter.reason.${reason}`;
  return te(key) ? t(key) : reason;
}

function toggle(index: number) {
  const current = props.selected || [];
  emit(
    'update:selected',
    current.includes(index) ? current.filter(i => i !== index) : [...current, index].sort((a, b) => a - b)
  );
}
</script>
