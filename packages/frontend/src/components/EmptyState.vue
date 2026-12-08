<template>
  <div class="p-8 text-center text-gray-500">
    <AppIcon icon="fa-download" class="text-4xl mb-4" />
    <p>{{ $t('emptyState.noTasks') }}</p>
    <button
      @click="$emit('new-download')"
      class="mt-4 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 inline-flex items-center"
    >
      <AppIcon icon="fa-plus" class="mr-1" />{{ $t('emptyState.addTask') }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

defineEmits<{
  (e: 'new-download'): void;
}>();
</script>
