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
          <div class="input-row">
            <input
              id="conv-input"
              v-model="inputPath"
              class="field font-mono text-xs"
              :placeholder="$t('conversion.inputPathPlaceholder')"
            />
            <button type="button" class="btn btn-secondary" :disabled="browsing" @click="browse">
              <AppIcon icon="fa-folder-open" />
              {{ $t('conversion.browse') }}
            </button>
          </div>
          <p class="field-hint">{{ $t('conversion.inputPathHint') }}</p>
        </div>

        <!-- 目录浏览：只列出允许目录下的媒体文件 -->
        <div v-if="browsing" class="browser">
          <div v-if="roots.length > 1" class="browser-roots">
            <select v-model="selectedRoot" class="field text-xs" :aria-label="$t('conversion.rootDir')" @change="changeRoot">
              <option v-for="item in roots" :key="item" :value="item">{{ item }}</option>
            </select>
          </div>
          <div class="browser-head">
            <button type="button" class="btn btn-ghost btn-sm" :disabled="!canGoUp" @click="goUp">
              <AppIcon icon="fa-level-up-alt" />
            </button>
            <span class="browser-path" :title="currentDir || '/'">{{ currentDir || '/' }}</span>
            <button type="button" class="btn btn-ghost btn-sm" @click="browsing = false">
              <AppIcon icon="fa-times" />
            </button>
          </div>
          <div class="browser-list">
            <p v-if="browserLoading" class="browser-empty">{{ $t('conversion.loading') }}</p>
            <p v-else-if="!dirs.length && !files.length" class="browser-empty">{{ $t('conversion.emptyDir') }}</p>
            <button
              v-for="dir in dirs"
              :key="`d-${dir}`"
              type="button"
              class="browser-item is-dir"
              @click="enterDir(dir)"
            >
              <AppIcon icon="fa-folder" />
              <span>{{ dir }}</span>
            </button>
            <button
              v-for="file in files"
              :key="`f-${file}`"
              type="button"
              class="browser-item"
              @click="pickFile(file)"
            >
              <AppIcon icon="fa-file-video" />
              <span>{{ file }}</span>
            </button>
          </div>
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
import { get } from '@/utils/request';
import { toast } from '@/utils/toast';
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

// 目录浏览状态
const browsing = ref(false);
const browserLoading = ref(false);
const currentDir = ref('');
const dirs = ref<string[]>([]);
const files = ref<string[]>([]);
const rootPath = ref('');
const roots = ref<string[]>([]);
const selectedRoot = ref('');
const canGoUp = computed(() => Boolean(currentDir.value));

async function loadDir(dir: string) {
  browserLoading.value = true;
  try {
    const rootParam = selectedRoot.value ? `&root=${encodeURIComponent(selectedRoot.value)}` : '';
    const result = await get<{ root: string; roots?: string[]; relativeDir: string; dirs: string[]; files: string[] }>(
      `/api/conversions/sources?dir=${encodeURIComponent(dir)}${rootParam}`,
    );
    if (result.code === 0 && result.data) {
      currentDir.value = result.data.relativeDir;
      dirs.value = result.data.dirs;
      files.value = result.data.files;
      rootPath.value = result.data.root;
      roots.value = result.data.roots?.length ? result.data.roots : [result.data.root];
      selectedRoot.value = result.data.root;
    } else {
      toast({ text: result.message || t('conversion.browseFailed'), type: 'error' });
    }
  } finally {
    browserLoading.value = false;
  }
}

async function changeRoot() {
  await loadDir('');
}

async function browse() {
  browsing.value = true;
  await loadDir('');
}

async function enterDir(name: string) {
  const next = currentDir.value ? `${currentDir.value}/${name}` : name;
  await loadDir(next);
}

async function goUp() {
  const parts = currentDir.value.split('/').filter(Boolean);
  parts.pop();
  await loadDir(parts.join('/'));
}

function pickFile(name: string) {
  const dir = currentDir.value ? `${currentDir.value}/${name}` : name;
  inputPath.value = `${rootPath.value}/${dir}`;
  browsing.value = false;
}

const formats = computed(() => (outputType.value === 'video' ? props.options.videoFormats : props.options.audioFormats));

watch(
  () => props.visible,
  open => {
    if (open) {
      inputPath.value = '';
      outputType.value = 'video';
      quality.value = 'medium';
      format.value = props.options.videoFormats[0] || 'mp4';
      selectedRoot.value = '';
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

.input-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.input-row .field {
  flex: 1;
  min-width: 0;
}

.browser {
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  overflow: hidden;
}

.browser-roots {
  padding: 6px 8px 0;
}

.browser-head {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 6px 8px;
  border-bottom: 1px solid var(--line);
}

.browser-path {
  flex: 1;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-3);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.browser-list {
  max-height: 200px;
  padding: 4px;
  overflow-y: auto;
}

.browser-item {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
  padding: 5px 8px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: var(--ink-2);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.browser-item:hover {
  background: var(--surface-1);
}

.browser-item span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.browser-item.is-dir {
  color: var(--brand);
  font-weight: 500;
}

.browser-empty {
  margin: 0;
  padding: 16px;
  font-size: 12px;
  color: var(--ink-3);
  text-align: center;
}
</style>
