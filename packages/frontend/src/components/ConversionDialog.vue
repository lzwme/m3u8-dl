<template>
  <div v-if="visible" class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-2 sm:p-4" @click.self="close">
    <div role="dialog" aria-modal="true" class="modal-panel flex flex-col w-full max-w-lg max-h-[90vh] overflow-hidden">
      <div class="dialog-head">
        <h2 class="text-base font-semibold">{{ $t('conversion.new') }}</h2>
        <button class="btn btn-icon" :title="$t('common.close')" :aria-label="$t('common.close')" @click="close">
          <AppIcon icon="fa-times" />
        </button>
      </div>

      <div class="dialog-body">
        <div>
          <label class="field-label" for="conv-input">{{ $t('conversion.inputPath') }}</label>
          <input
            id="conv-input"
            v-model="inputPath"
            class="field font-mono text-xs"
            :placeholder="$t('conversion.inputPathPlaceholder')"
          />
          <p class="field-hint">{{ $t('conversion.inputPathHint') }}</p>
        </div>

        <div>
          <label class="field-label" for="conv-type">{{ $t('conversion.outputType') }}</label>
          <select id="conv-type" v-model="outputType" class="field" @change="format = formats[0]">
            <option value="video">{{ $t('conversion.video') }}</option>
            <option value="audio">{{ $t('conversion.audio') }}</option>
          </select>
        </div>

        <div>
          <label class="field-label" for="conv-format">{{ $t('conversion.format') }}</label>
          <select id="conv-format" v-model="format" class="field">
            <option v-for="item in formats" :key="item" :value="item">{{ item.toUpperCase() }}</option>
          </select>
        </div>

        <div>
          <label class="field-label" for="conv-quality">{{ $t('conversion.quality') }}</label>
          <select id="conv-quality" v-model="quality" class="field">
            <option v-for="item in options.qualities" :key="item" :value="item">
              {{ $t(`conversion.qualityNames.${item}`) }}
            </option>
          </select>
        </div>
      </div>

      <div class="dialog-foot">
        <button class="btn btn-secondary" @click="close">{{ $t('common.cancel') }}</button>
        <div class="foot-actions">
          <button class="btn btn-secondary" :disabled="!inputPath.trim()" @click="submit(false)">
            {{ $t('conversion.addToQueue') }}
          </button>
          <button class="btn btn-primary" :disabled="!inputPath.trim()" @click="submit(true)">
            {{ $t('conversion.startNow') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AppIcon from './AppIcon.vue';

const props = defineProps<{
  visible: boolean;
  options: { videoFormats: string[]; audioFormats: string[]; qualities: string[] };
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submit', payload: { inputPath: string; format: string; quality: string; startNow: boolean }): void;
}>();

const { t } = useI18n();

const inputPath = ref('');
const outputType = ref<'video' | 'audio'>('video');
const quality = ref('medium');
const format = ref('mp4');

const formats = computed(() => (outputType.value === 'video' ? props.options.videoFormats : props.options.audioFormats));

watch(
  () => props.visible,
  open => {
    if (open) {
      inputPath.value = '';
      outputType.value = 'video';
      quality.value = 'medium';
      format.value = props.options.videoFormats[0] || 'mp4';
    }
  },
);

function close() {
  emit('close');
}

function submit(startNow: boolean) {
  const path = inputPath.value.trim();
  if (!path) return;
  emit('submit', { inputPath: path, format: format.value, quality: quality.value, startNow });
}

void t;
</script>

<style scoped>
.modal-panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--line);
}

.dialog-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 20px;
  overflow-y: auto;
}

.dialog-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 20px 16px;
  border-top: 1px solid var(--line);
}

.foot-actions {
  display: flex;
  gap: 8px;
}

.field-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-2);
}

.field-hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--ink-3);
}
</style>
