<template>
  <Layout @new-download="() => { }">
    <div class="p-1 md:p-2">
      <div class="space-y-6">
        <div class="bg-white rounded-lg shadow p-6 mb-6">
          <h2 class="text-xl font-semibold mb-6">{{ $t('config.downloadSettings') }}</h2>
          <form @submit.prevent="handleUpdateConfig" class="space-y-6">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.threadNum') }}</label>
                <input v-model.number="configStore.config.threadNum" type="number" min="0" max="16"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.threadNumPlaceholder')" />
                <p class="mt-1 text-sm text-gray-500">
                  {{ $t('config.threadNumHint') }}
                </p>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.maxDownloads') }}</label>
                <input v-model.number="configStore.config.maxDownloads" type="number" min="1" max="10"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.maxDownloadsPlaceholder')" />
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.maxDownloadsHint') }}</p>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.maxFailedRatio') }}</label>
                <input v-model.number="configStore.config.maxFailedRatio" type="number" min="0" max="1" step="0.05"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.maxFailedRatioPlaceholder')" />
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.maxFailedRatioHint') }}</p>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.saveDir') }}</label>
                <div class="flex">
                  <input v-model="configStore.config.saveDir" type="text"
                    class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.saveDirPlaceholder')" />
                </div>
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.saveDirHint') }}</p>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.ffmpegPath') }}</label>
                <input v-model="configStore.config.ffmpegPath" type="text"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.ffmpegPathPlaceholder')" />
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.ffmpegPathHint') }}</p>
              </div>

              <!-- 全局默认请求头 -->
              <div class="md:col-span-2">
                <div class="flex items-center justify-between mb-1">
                  <label class="block text-sm font-bold text-gray-700">{{ $t('config.defaultHeaders') }}</label>
                  <select @change="applyQuickHeader($event)"
                    class="text-xs border border-gray-300 rounded px-2 py-1 focus:ring-blue-500">
                    <option value="">{{ $t('newDownload.quickTemplate') }}</option>
                    <option v-for="template in quickHeaders" :key="template.name" :value="template.value">
                      {{ template.name }}
                    </option>
                  </select>
                </div>
                <textarea v-model="configStore.config.headers" rows="3"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500 font-mono text-xs"
                  :placeholder="$t('config.defaultHeadersPlaceholder')"></textarea>
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.defaultHeadersHint') }}</p>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.delCache') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.delCache" type="checkbox"
                      class="form-checkbox h-5 w-5 text-blue-500 rounded focus:ring-blue-500" />
                    <span class="ml-2 text-gray-700">{{ $t('config.delCacheLabel') }}</span>
                  </label>
                </div>
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.delCacheHint') }}</p>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.convert') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.convert" type="checkbox"
                      class="form-checkbox h-5 w-5 text-blue-500 rounded focus:ring-blue-500" />
                    <span class="ml-2 text-gray-700">{{ $t('config.convertLabel') }}</span>
                  </label>
                </div>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.showPreview') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.showPreview" type="checkbox"
                      class="form-checkbox h-5 w-5 text-blue-500 rounded focus:ring-blue-500" />
                    <span class="ml-2 text-gray-700">{{ $t('config.showPreviewLabel') }}</span>
                  </label>
                </div>
              </div>

              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.showLocalPlay') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.showLocalPlay" type="checkbox"
                      class="form-checkbox h-5 w-5 text-blue-500 rounded focus:ring-blue-500" />
                    <span class="ml-2 text-gray-700">{{ $t('config.showLocalPlayLabel') }}</span>
                  </label>
                </div>
              </div>


              <!-- 代理模式选择 -->
              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.proxyMode') }}</label>
                <select v-model="configStore.config.proxyMode"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500">
                  <option value="disabled">{{ $t('config.proxyModeDisabled') }}</option>
                  <option value="system">{{ $t('config.proxyModeSystem') }}</option>
                  <option value="custom">{{ $t('config.proxyModeCustom') }}</option>
                </select>
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.proxyModeHint') }}</p>
              </div>

              <!-- 仅在选择自定义代理时显示代理URL输入框 -->
              <div v-if="configStore.config.proxyMode === 'custom'">
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.proxyUrl') }}</label>
                <input v-model="configStore.config.proxyUrl" type="text"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.proxyUrlPlaceholder')" />
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.proxyUrlHint') }}</p>
              </div>

              <!-- 仅在非禁用代理模式时显示 NO_PROXY 输入框 -->
              <div v-if="configStore.config.proxyMode !== 'disabled'">
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.noProxy') }}</label>
                <input v-model="configStore.config.noProxy" type="text"
                  class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.noProxyPlaceholder')" />
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.noProxyHint') }}</p>
              </div>

            </div>

            <div class="flex justify-end space-x-4">
              <button type="submit" class="px-6 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg">
                {{ $t('config.save') }}
              </button>
            </div>
          </form>
        </div>

        <!-- ffmpeg 按需安装 -->
        <div class="bg-white rounded-lg shadow p-6">
          <div class="flex items-center justify-between mb-4">
            <h2 class="text-xl font-semibold">{{ $t('config.ffmpeg.title') }}</h2>
            <span class="px-2 py-1 rounded text-xs"
              :class="ffmpegStore.status.available ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'">
              {{ ffmpegStore.status.available ? $t('config.ffmpeg.statusAvailable') : $t('config.ffmpeg.statusMissing') }}
            </span>
          </div>

          <p class="text-sm text-gray-600 mb-4">{{ $t('config.ffmpeg.desc') }}</p>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 text-sm">
            <div>
              <span class="text-gray-500">{{ $t('config.ffmpeg.version') }}：</span>
              <span class="font-mono">{{ ffmpegStore.status.version || '-' }}</span>
              <button type="button" class="ml-2 text-blue-500 hover:underline" @click="checkFfmpegLatest">
                {{ $t('config.ffmpeg.checkUpdate') }}
              </button>
              <span v-if="latestVersion" class="ml-2"
                :class="hasUpdate ? 'text-orange-500' : 'text-green-600'">
                {{ hasUpdate ? $t('config.ffmpeg.updateAvailable', { version: latestVersion }) : $t('config.ffmpeg.upToDate') }}
              </span>
            </div>
            <div class="break-all">
              <span class="text-gray-500">{{ $t('config.ffmpeg.path') }}：</span>
              <span class="font-mono">{{ ffmpegStore.status.path || '-' }}</span>
            </div>
          </div>

          <div class="flex flex-wrap gap-2 mb-4">
            <button type="button" class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
              :disabled="ffmpegStore.checking" @click="loadFfmpegStatus">
              {{ ffmpegStore.checking ? $t('config.ffmpeg.detecting') : $t('config.ffmpeg.detect') }}
            </button>
            <button v-if="ffmpegStore.status.available" type="button"
              class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50" @click="startFfmpegDownload(false)">
              {{ $t('config.ffmpeg.redownload') }}
            </button>
            <button v-if="hasUpdate" type="button" class="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg"
              @click="startFfmpegDownload(true)">
              {{ $t('config.ffmpeg.downloadNewVersion') }}
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.ffmpeg.detectPath') }}</label>
              <div class="flex gap-2">
                <input v-model="manualPath" type="text"
                  class="flex-1 p-2 border rounded-lg focus:ring-blue-500"
                  :placeholder="manualPathPlaceholder" />
                <button type="button" class="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                  :disabled="ffmpegStore.checking || !manualPath.trim()" @click="checkManualPath">
                  {{ $t('config.ffmpeg.detect') }}
                </button>
              </div>
              <p class="mt-1 text-sm text-gray-500">{{ $t('config.ffmpeg.pathHint') }}</p>
            </div>

            <div>
              <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.ffmpeg.source') }}</label>
              <select v-model="sourceId" class="w-full p-2 border rounded-lg focus:ring-blue-500">
                <option v-for="source in ffmpegStore.sources" :key="source.id" :value="source.id">
                  {{ source.label }}
                </option>
              </select>
              <input v-model="customUrl" type="text"
                class="w-full mt-2 p-2 border rounded-lg focus:ring-blue-500 font-mono text-xs"
                :placeholder="$t('config.ffmpeg.customUrlPlaceholder')" />
              <label class="block text-sm font-bold text-gray-700 mt-3 mb-1">{{ $t('config.ffmpeg.customPrefix') }}</label>
              <input v-model="configStore.config.ffmpegMirrorPrefix" type="text" @change="refreshFfmpegSources"
                class="w-full p-2 border rounded-lg focus:ring-blue-500 font-mono text-xs"
                :placeholder="$t('config.ffmpeg.customPrefixPlaceholder')" />
              <p v-if="customPrefixPreview" class="mt-1 text-xs text-green-600 break-all">
                {{ $t('config.ffmpeg.customPrefixPreview', { url: customPrefixPreview }) }}
              </p>
              <p v-else class="mt-1 text-sm text-gray-500">{{ $t('config.ffmpeg.customPrefixHint') }}</p>
              <p class="mt-1 text-sm text-gray-500">{{ $t('config.ffmpeg.downloadHint') }}</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <button type="button" class="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg"
              :disabled="ffmpegStore.downloading" @click="startFfmpegDownload(false)">
              {{ ffmpegStore.downloading ? $t('config.ffmpeg.downloading') : $t('config.ffmpeg.download') }}
            </button>
            <button v-if="ffmpegStore.downloading" type="button"
              class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50" @click="cancelFfmpegDownload">
              {{ $t('config.ffmpeg.cancel') }}
            </button>
          </div>

          <div v-if="ffmpegStore.progress" class="mt-4">
            <div class="flex justify-between text-xs text-gray-600 mb-1">
              <span>{{ progressLabel }}</span>
              <span>{{ ffmpegStore.progress.percent >= 0 ? `${ffmpegStore.progress.percent}%` : '' }}</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
              <div class="bg-blue-500 h-2 rounded-full transition-all"
                :style="{ width: `${Math.max(0, ffmpegStore.progress.percent)}%` }"></div>
            </div>
            <p v-if="ffmpegStore.progress.message" class="mt-1 text-xs text-red-500 break-all">
              {{ ffmpegStore.progress.message }}
            </p>
          </div>
        </div>

        <div class="bg-white rounded-lg shadow p-6">
          <h2 class="text-xl font-semibold mb-6">{{ $t('config.localConfig') }}</h2>
          <form @submit.prevent="handleUpdateLocalConfig" class="space-y-6">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label class="block text-sm font-bold text-gray-700 mb-1">{{ $t('config.token') }}</label>
                <div class="flex">
                  <input v-model="token" type="password" maxlength="256"
                    class="w-full p-2 border rounded-lg focus:ring-blue-500" :placeholder="$t('config.tokenPlaceholder')" />
                </div>
                <p class="mt-1 text-sm text-gray-500">{{ $t('config.tokenHint') }}</p>
              </div>
            </div>

            <div class="flex justify-end space-x-4">
              <button type="submit" class="px-6 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg">
                {{ $t('config.save') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Layout from '@/components/Layout.vue';
import { useConfigStore } from '@/stores/config';
import { useFfmpegStore } from '@/stores/ffmpeg';
import { useWebSocket } from '@/composables/useWebSocket';
import { getHeaderTemplates, readHeaderTemplateValue } from '@/utils/headers';
import { toast } from '@/utils/toast';

const { t } = useI18n();

const configStore = useConfigStore();
const ffmpegStore = useFfmpegStore();
const token = ref(configStore.token || '');

const { connect } = useWebSocket('');

const quickHeaders = computed(() => getHeaderTemplates(t));

const manualPath = ref('');
const sourceId = ref('gh-proxy');
const customUrl = ref('');
const latestVersion = computed(() => ffmpegStore.latestRelease.replace(/^b/, ''));
const customPrefixPreview = computed(() => ffmpegStore.sources.find(source => source.id === 'custom-prefix')?.url || '');
// 探测到系统 PATH 中的 ffmpeg 时，直接把其路径作为手动输入框的 placeholder
const manualPathPlaceholder = computed(() =>
  ffmpegStore.status.source === 'system' && ffmpegStore.status.path ? ffmpegStore.status.path : t('config.ffmpeg.pathPlaceholder')
);

/** 粗略版本比较：按数字段逐位比较，忽略 gyan.dev 等非数字后缀 */
function isNewerVersion(a: string, b: string) {
  const left = (a.match(/\d+/g) || []).map(Number);
  const right = (b.match(/\d+/g) || []).map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0;
  }
  return false;
}

const hasUpdate = computed(
  () => !!latestVersion.value && !!ffmpegStore.status.version && isNewerVersion(latestVersion.value, ffmpegStore.status.version)
);
const progressLabel = computed(() => {
  const status = ffmpegStore.progress?.status;
  if (status === 'decompressing') return t('config.ffmpeg.decompressing');
  if (status === 'done') return t('config.ffmpeg.downloadSuccess');
  if (status === 'error') return t('config.ffmpeg.downloadFailedShort');
  return t('config.ffmpeg.downloading');
});

async function loadFfmpegStatus() {
  await ffmpegStore.loadStatus();
  manualPath.value = ffmpegStore.status.path || configStore.config.ffmpegPath || '';
}

async function checkManualPath() {
  const result = await ffmpegStore.checkPath(manualPath.value.trim());
  if (!result.ok) {
    toast({ text: result.message || t('config.ffmpeg.pathInvalid'), type: 'error' });
    return;
  }
  configStore.config.ffmpegPath = manualPath.value.trim();
  await configStore.updateConfig();
  toast({ text: t('config.ffmpeg.pathVerified'), type: 'success' });
}

async function checkFfmpegLatest() {
  await ffmpegStore.checkLatest();
}

async function refreshFfmpegSources() {
  await ffmpegStore.loadSources();
}

async function startFfmpegDownload(useLatest: boolean) {
  const result = await ffmpegStore.startDownload({
    sourceId: sourceId.value,
    url: customUrl.value.trim() || undefined,
    release: useLatest ? ffmpegStore.latestRelease || undefined : undefined,
  });
  toast({
    text: result.message || t(result.code ? 'config.ffmpeg.downloadFailedShort' : 'config.ffmpeg.downloadStarted'),
    type: result.code ? 'error' : 'success',
  });
}

async function cancelFfmpegDownload() {
  await ffmpegStore.cancel();
}

/** 应用快捷请求头模板 */
function applyQuickHeader(event: Event) {
  const value = readHeaderTemplateValue(event);
  if (value) {
    configStore.config.headers = value;
    toast({ text: t('newDownload.templateApplied'), type: 'success' });
  }
}

onMounted(async () => {
  await configStore.loadConfig();
  token.value = configStore.token || localStorage.getItem('token') || '';

  // 如果代理模式未设置，初始化为 disabled
  if (!configStore.config.proxyMode) {
    configStore.config.proxyMode = 'disabled';
  }

  void loadFfmpegStatus();
  void ffmpegStore.loadSources().then(list => {
    if (list.length && !list.some(item => item.id === sourceId.value)) sourceId.value = list[0].id;
  });
});

async function handleUpdateConfig() {
  // 验证：当代理模式为 custom 时，proxyUrl 必须填写
  if (configStore.config.proxyMode === 'custom' && !configStore.config.proxyUrl?.trim()) {
    toast({
      text: t('config.proxyUrlRequired'),
      type: 'error',
    });
    return;
  }

  const result = await configStore.updateConfig();
  toast({
    text: result.message || t('config.configUpdated'),
    type: result.code ? 'error' : 'success',
  });
  void refreshFfmpegSources();
}

async function handleUpdateLocalConfig() {
  const isUpdated = token.value !== configStore.token;
  if (!isUpdated) return;

  let finalToken = token.value;
  if (finalToken) {
    // 使用全局的 md5 函数（通过 CDN 加载）
    if (typeof window !== 'undefined' && (window as any).md5) {
      finalToken = (window as any).md5(finalToken).slice(0, 8);
    } else {
      // 如果没有 md5，使用简单的 base64 编码
      finalToken = btoa(finalToken).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
    }
  }

  configStore.token = finalToken;
  if (finalToken) {
    localStorage.setItem('token', finalToken);
    const configLoaded = await configStore.loadConfig();
    if (configLoaded) {
      connect();
    }
  } else {
    localStorage.removeItem('token');
  }
  toast({ text: t('config.localConfigUpdated'), type: 'success' });
}
</script>

<style scoped>
input[type="checkbox"] {
  min-width: 20px;
}
</style>
