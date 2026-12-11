<template>
  <span class="badge" :class="badgeClass">
    {{ statusText }}
    <AppIcon icon="fa-info-circle" v-if="status === 'error' && errmsg" class="ml-1" />
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

const props = defineProps<{
  status: string;
  errmsg?: string;
}>();

const statusText = computed(() => {
  const statusMap: Record<string, string> = {
    pending: t('download.status.pending'),
    resume: t('download.status.resume'),
    pause: t('download.status.pause'),
    error: props.errmsg || t('download.status.error'),
    done: t('download.status.done'),
  };
  return statusMap[props.status] || props.status;
});

const badgeClass = computed(() => {
  const classMap: Record<string, string> = {
    resume: 'badge-active',
    pending: 'badge-warning',
    pause: 'badge-warning',
    error: 'badge-danger',
    done: 'badge-success',
  };
  return classMap[props.status] || 'badge-neutral';
});
</script>
