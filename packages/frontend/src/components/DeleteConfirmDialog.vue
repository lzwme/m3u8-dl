<template>
  <div v-if="visible" class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-4" @click.self="close">
    <div ref="panelRef" tabindex="-1" role="dialog" aria-modal="true" class="modal-panel max-w-md w-full outline-none">
      <div class="p-6">
        <h2 class="text-base font-semibold mb-1">{{ $t('deleteConfirm.title') }}</h2>
        <p class="text-sm text-gray-600">
          {{ $t('deleteConfirm.message', { count }) }}
        </p>

        <div class="mt-5 space-y-3">
          <label class="flex items-center gap-3 cursor-pointer">
            <input v-model="deleteCache" type="checkbox" />
            <span class="text-sm text-gray-700">{{ $t('deleteConfirm.deleteCache') }}</span>
          </label>
          <label class="flex items-center gap-3 cursor-pointer">
            <input v-model="deleteVideo" type="checkbox" />
            <span class="text-sm text-red-700 font-medium">{{ $t('deleteConfirm.deleteVideo') }}</span>
          </label>
        </div>

        <div class="flex justify-end gap-2 mt-6">
          <button class="btn btn-secondary" @click="close">{{ $t('deleteConfirm.cancel') }}</button>
          <button class="btn btn-danger-solid" @click="handleConfirm">{{ $t('deleteConfirm.confirm') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useModalClose } from '@/composables/useModal';

const props = defineProps<{
  visible: boolean;
  count: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm', options: { deleteCache: boolean; deleteVideo: boolean }): void;
}>();

const panelRef = ref<HTMLElement | null>(null);
const deleteCache = ref(true);
const deleteVideo = ref(true);

watch(
  () => props.visible,
  visible => {
    if (visible) {
      deleteCache.value = true;
      deleteVideo.value = true;
    }
  },
);

function close() {
  emit('close');
}

function handleConfirm() {
  emit('confirm', { deleteCache: deleteCache.value, deleteVideo: deleteVideo.value });
  close();
}

useModalClose(
  () => props.visible,
  close,
  panelRef,
);
</script>
