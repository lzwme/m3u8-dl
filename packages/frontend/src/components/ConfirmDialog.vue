<template>
  <div v-if="visible" class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-4" @click.self="close">
    <div ref="panelRef" tabindex="-1" role="dialog" aria-modal="true" class="modal-panel max-w-md w-full outline-none">
      <div class="p-6">
        <div class="flex items-start gap-3">
          <div class="flex-shrink-0 w-9 h-9 rounded-xl bg-yellow-100 flex items-center justify-center">
            <AppIcon icon="fa-exclamation-triangle" class="text-yellow-600" />
          </div>
          <div class="flex-1 min-w-0">
            <h2 class="text-base font-semibold text-gray-900">{{ title }}</h2>
            <div class="mt-2 text-sm text-gray-600 whitespace-pre-line">
              <slot>
                {{ message }}
              </slot>
            </div>
          </div>
        </div>
        <div class="flex justify-end gap-2 mt-6">
          <button class="btn btn-secondary" @click="close">{{ $t('common.cancel') }}</button>
          <button :class="danger ? 'btn btn-danger-solid' : 'btn btn-primary'" @click="handleConfirm">
            {{ $t('common.confirm') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useModalClose } from '@/composables/useModal';

const props = defineProps<{
  visible: boolean;
  title?: string;
  message?: string;
  /** 确认按钮使用危险色，用于删除、清空等不可撤销操作 */
  danger?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm'): void;
}>();

const panelRef = ref<HTMLElement | null>(null);

function close() {
  emit('close');
}

function handleConfirm() {
  emit('confirm');
  close();
}

useModalClose(
  () => props.visible,
  close,
  panelRef,
);
</script>
