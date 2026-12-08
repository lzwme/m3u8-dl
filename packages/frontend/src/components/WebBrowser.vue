<template>
  <div v-if="isNativeApp" class="web-browser-container border border-gray-300 rounded-lg p-4 bg-white">
    <div class="flex items-center justify-between mb-3">
      <h3 class="text-lg font-semibold text-gray-800">
        <AppIcon icon="fa-globe" class="mr-2" />{{ $t('webBrowser.title') }}
      </h3>
      <div class="flex gap-2">
        <button v-if="browserVisible" @click="hideBrowser"
          class="px-3 py-1 bg-gray-500 text-white rounded hover:bg-gray-600 text-sm inline-flex items-center">
          <AppIcon icon="fa-eye-slash" class="mr-1" />{{ $t('webBrowser.hideBrowser') }}
        </button>
        <button v-else-if="currentUrl" @click="showBrowser"
          class="px-3 py-1 bg-green-500 text-white rounded hover:bg-green-600 text-sm inline-flex items-center">
          <AppIcon icon="fa-eye" class="mr-1" />{{ $t('webBrowser.showBrowser') }}
        </button>
        <button v-if="loading" @click="stopLoading"
          class="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600 text-sm inline-flex items-center">
          <AppIcon icon="fa-stop" class="mr-1" />{{ $t('webBrowser.stop') }}
        </button>
      </div>
    </div>

    <div class="flex gap-2 mb-3">
      <input v-model="url" type="text" :placeholder="$t('webBrowser.urlPlaceholder')"
        class="flex-1 border border-gray-300 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
        :disabled="loading" @keyup.enter="loadUrl" />
      <button @click="loadUrl" :disabled="loading || !url.trim()"
        class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed">
        {{ loading ? $t('webBrowser.loading') : $t('webBrowser.load') }}
      </button>
    </div>

    <!-- 导航控制 -->
    <div v-if="currentUrl" class="mb-3 p-2 bg-gray-50 rounded border border-gray-200">
      <div class="flex items-center gap-2 mb-2">
        <button @click="goBack" :disabled="!canGoBack"
          class="px-2 py-1 bg-white border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center"
          :title="$t('common.back')">
          <AppIcon icon="fa-arrow-left" />
        </button>
        <button @click="goForward" :disabled="!canGoForward"
          class="px-2 py-1 bg-white border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center"
          :title="$t('common.forward')">
          <AppIcon icon="fa-arrow-right" />
        </button>
        <button @click="reload" class="px-2 py-1 bg-white border border-gray-300 rounded hover:bg-gray-50 inline-flex items-center"
          :title="$t('common.refresh')">
          <AppIcon icon="fa-sync-alt" />
        </button>
        <div class="flex-1 text-xs text-gray-600 truncate ml-2" :title="currentUrl">
          <AppIcon icon="fa-link" class="mr-1" />{{ currentUrl }}
        </div>
      </div>
      <div v-if="pageTitle" class="text-xs text-gray-500">
        <AppIcon icon="fa-file-alt" class="mr-1" />{{ pageTitle }}
      </div>
    </div>

    <div v-if="error" class="mb-3 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
      <AppIcon icon="fa-exclamation-circle" class="mr-2" />{{ error }}
    </div>

    <div v-if="m3u8List.length > 0" class="mt-4">
      <div class="flex items-center justify-between mb-2">
        <div class="flex items-center gap-3">
          <h4 class="text-sm font-semibold text-gray-700">
            {{ $t('webBrowser.foundVideos', { count: m3u8List.length }) }}
          </h4>
          <label class="flex items-center gap-1 text-sm text-gray-600 cursor-pointer">
            <input type="checkbox" :checked="allSelected" @change="toggleSelectAll"
              class="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
            <span>{{ $t('download.selectAll') }}</span>
          </label>
          <span v-if="selectedCount > 0" class="text-sm text-blue-600 font-medium">
            {{ $t('download.selected') }} {{ selectedCount }}
          </span>
        </div>
        <div class="flex gap-2">
          <button v-if="selectedCount > 0" @click="batchDownload"
            class="px-3 py-1 bg-green-500 text-white rounded hover:bg-green-600 text-sm">
            {{ $t('download.batchDownload') }} ({{ selectedCount }})
          </button>
          <button @click="clearList" class="text-sm text-gray-500 hover:text-gray-700">
            {{ $t('webBrowser.clearList') }}
          </button>
        </div>
      </div>
      <div class="m3u8-list-container border border-gray-200 rounded-lg overflow-hidden overflow-y-auto">
        <div v-for="(item, index) in m3u8List" :key="index"
          class="p-3 border-b border-gray-100 hover:bg-gray-50 transition-colors"
          :class="{ 'bg-blue-50': isSelected(index) }">
          <div class="flex items-start gap-3">
            <input type="checkbox" :checked="isSelected(index)" @change="toggleSelect(index)" @click.stop
              class="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
            <div class="flex-1 min-w-0 cursor-pointer" @click="selectM3u8(item)">
              <div class="flex items-center gap-2 mb-1">
                <div class="text-sm font-medium text-gray-800 truncate" :title="item.title">
                  {{ item.title || $t('webBrowser.unnamedVideo') }}
                </div>
                <span class="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded" :title="getFileType(item.url)">
                  {{ getFileType(item.url).toUpperCase() }}
                </span>
              </div>
              <div class="text-xs text-gray-500 truncate" :title="item.url">
                {{ item.url }}
              </div>
              <div v-if="item.pageUrl && item.pageUrl !== currentUrl" class="text-xs text-gray-400 mt-1 truncate"
                :title="item.pageUrl">
                {{ $t('webBrowser.source') }}: {{ item.pageUrl }}
              </div>
            </div>
            <div class="flex flex-col gap-2 ml-2">
              <button @click.stop="selectM3u8(item)"
                class="px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm whitespace-nowrap">
                {{ $t('webBrowser.download') }}
              </button>
              <button @click.stop="deleteItem(index)"
                class="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600 text-sm whitespace-nowrap inline-flex items-center"
                :title="$t('common.delete')">
                <AppIcon icon="fa-trash" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="!loading && url" class="text-sm text-gray-500 text-center py-4">
      {{ $t('webBrowser.noVideos') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { toast } from '@/utils/toast';
import { extractMediaUrlFromParams, getFileType, normalizeUrl } from '@/utils/media';
import { envConfig } from '@/utils/env';

const { t } = useI18n();

defineProps<{
  visible?: boolean;
}>();

export interface M3u8CaptureItem {
  url: string;
  title: string;
  headers?: string;
  pageUrl?: string;
}

const emit = defineEmits<{
  (e: 'batch-download', data: Array<M3u8CaptureItem>): void;
}>();

const isNativeApp = computed(() => envConfig.isNativeApp);
const url = ref('');
const loading = ref(false);
const error = ref('');
const pageTitle = ref('');
const currentUrl = ref('');
const browserVisible = ref(false);
const canGoBack = ref(false);
const canGoForward = ref(false);
const m3u8List = ref<Array<M3u8CaptureItem>>([]);
const selectedIndices = ref<Set<number>>(new Set());

function loadUrl() {
  const targetUrl = url.value.trim();
  if (!targetUrl) {
    toast({ text: t('webBrowser.enterUrl'), type: 'error' });
    return;
  }

  if (!/^https?:\/\//.test(targetUrl)) {
    toast({ text: t('webBrowser.enterValidUrl'), type: 'error' });
    return;
  }

  if (!isNativeApp.value) {
    toast({ text: t('webBrowser.electronOnly'), type: 'error' });
    return;
  }

  loading.value = true;
  error.value = '';
  pageTitle.value = '';
  // 注意：不清空 m3u8List，保留之前收集的链接
  currentUrl.value = targetUrl;
  browserVisible.value = true;

  window.electron?.ipc.send('web-browser:load', targetUrl);
}

function stopLoading() {
  if (isNativeApp.value) {
    window.electron?.ipc.send('web-browser:stop');
  }
  loading.value = false;
}

function clearList() {
  m3u8List.value = [];
  selectedIndices.value.clear();
}

function deleteItem(index: number) {
  if (index < 0 || index >= m3u8List.value.length) return;

  // 删除列表项
  m3u8List.value.splice(index, 1);

  // 更新选中索引：删除后，所有大于被删除索引的项，索引都要减1
  const newSelectedIndices = new Set<number>();
  selectedIndices.value.forEach(selectedIndex => {
    if (selectedIndex < index) {
      // 在被删除项之前的索引保持不变
      newSelectedIndices.add(selectedIndex);
    } else if (selectedIndex > index) {
      // 在被删除项之后的索引减1
      newSelectedIndices.add(selectedIndex - 1);
    }
    // 等于被删除索引的项不添加（已被删除）
  });
  selectedIndices.value = newSelectedIndices;
}

function selectM3u8(item: M3u8CaptureItem) {
  // 统一使用 batch-download 事件，即使是单个视频也作为数组传递
  emit('batch-download', [item]);
}

function isSelected(index: number): boolean {
  return selectedIndices.value.has(index);
}

function toggleSelect(index: number) {
  if (selectedIndices.value.has(index)) {
    selectedIndices.value.delete(index);
  } else {
    selectedIndices.value.add(index);
  }
}

function toggleSelectAll(event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  if (checked) {
    // 全选
    selectedIndices.value = new Set(m3u8List.value.map((_, index) => index));
  } else {
    // 取消全选
    selectedIndices.value.clear();
  }
}

const allSelected = computed(() => {
  return m3u8List.value.length > 0 && selectedIndices.value.size === m3u8List.value.length;
});

const selectedCount = computed(() => {
  return selectedIndices.value.size;
});

function batchDownload() {
  if (selectedIndices.value.size === 0) {
    toast({ text: t('webBrowser.selectAtLeastOne'), type: 'error' });
    return;
  }

  const selectedItems = Array.from(selectedIndices.value)
    .map(index => m3u8List.value[index]);

  emit('batch-download', selectedItems);
  // 下载后清空选择
  selectedIndices.value.clear();
}

function handleM3u8Found(data: M3u8CaptureItem) {
  data.url = extractMediaUrlFromParams(data.url) || data.url;

  // 规范化 URL 进行比较，实现去重
  const normalizedUrl = normalizeUrl(data.url);
  const item = m3u8List.value.find(item => normalizeUrl(item.url) === normalizedUrl);

  const newItem = {
    url: data.url,
    title: data.title || pageTitle.value || '',
    pageUrl: data.pageUrl || currentUrl.value,
    headers: data.headers,
  };

  if (item) {
    Object.assign(item, newItem);
    return;
  }

  // 检查是否需要替换已存在的链接
  // 对于已存在的 .m3u8 链接，如果去掉文件名后的前缀包含在新链接中，则替换
  let replaced = false;
  for (let i = 0; i < m3u8List.value.length; i++) {
    const item = m3u8List.value[i];
    if (item.url.toLowerCase().endsWith('.m3u8')) {
      // 提取前缀：去掉最后一个 / 之后的部分（文件名）
      const lastSlashIndex = item.url.lastIndexOf('/');
      if (lastSlashIndex !== -1) {
        const prefix = item.url.substring(0, lastSlashIndex + 1); // 包含最后的 /
        if (data.url.includes(prefix)) {
          // 新链接包含旧链接的前缀，说明新链接更具体，替换它
          Object.assign(item, newItem);
          replaced = true;
          break;

        }
      }
    }
  }

  if (!replaced) m3u8List.value.push(newItem);

  toast({ text: t('webBrowser.newVideoFound', { title: data.title || t('webBrowser.unnamedVideo') }), type: 'success' });
  // 注意：新添加的链接不会自动选中，需要用户手动选择
}

function handlePageTitle(title: string) {
  pageTitle.value = title;
  // 更新已存在的 m3u8 项的标题（如果标题为空）
  m3u8List.value.forEach(item => {
    if (!item.title) item.title = title;
  });
}

function handleUrlChanged(url: string) {
  currentUrl.value = url;
}

function handleNavigation(data: { url: string }) {
  currentUrl.value = data.url;
}

function handleBrowserClosed() {
  browserVisible.value = false;
  currentUrl.value = '';
  pageTitle.value = '';
  canGoBack.value = false;
  canGoForward.value = false;
}

function handleNavigationState(data: { canGoBack: boolean; canGoForward: boolean }) {
  canGoBack.value = data.canGoBack;
  canGoForward.value = data.canGoForward;
}

function showBrowser() {
  if (isNativeApp.value) {
    window.electron?.ipc.send('web-browser:show');
    browserVisible.value = true;
  }
}

function hideBrowser() {
  if (isNativeApp.value) {
    window.electron?.ipc.send('web-browser:hide');
    browserVisible.value = false;
  }
}

function goBack() {
  if (isNativeApp.value) {
    window.electron?.ipc.send('web-browser:go-back');
  }
}

function goForward() {
  if (isNativeApp.value) {
    window.electron?.ipc.send('web-browser:go-forward');
  }
}

function reload() {
  if (isNativeApp.value) {
    window.electron?.ipc.send('web-browser:reload');
  }
}

function handleLoading(data: { loading: boolean }) {
  loading.value = data.loading;
  if (!data.loading) {
    // 加载完成
    if (m3u8List.value.length === 0) {
      toast({ text: t('webBrowser.pageLoadCompleteNoVideos'), type: 'info' });
    } else {
      toast({ text: t('webBrowser.pageLoadComplete', { count: m3u8List.value.length }), type: 'success' });
    }
  }
}

function handleError(data: { code: number; description: string }) {
  error.value = `${t('error.requestFailed')}: ${data.description || `${t('error.unknownError')} ${data.code}`}`;
  loading.value = false;
  toast({ text: error.value, type: 'error' });
}

onMounted(() => {
  if (isNativeApp.value && window.electron) {
    const ipc = window.electron.ipc;
    ipc.on('web-browser:m3u8-found', handleM3u8Found);
    ipc.on('web-browser:page-title', handlePageTitle);
    ipc.on('web-browser:loading', handleLoading);
    ipc.on('web-browser:error', handleError);
    ipc.on('web-browser:url-changed', handleUrlChanged);
    ipc.on('web-browser:navigation', handleNavigation);
    ipc.on('web-browser:closed', handleBrowserClosed);
    ipc.on('web-browser:navigation-state', handleNavigationState);
  }
});

onUnmounted(() => {
  if (isNativeApp.value && window.electron) {
    const ipc = window.electron.ipc;
    ipc.removeAllListeners('web-browser:m3u8-found');
    ipc.removeAllListeners('web-browser:page-title');
    ipc.removeAllListeners('web-browser:loading');
    ipc.removeAllListeners('web-browser:error');
    ipc.removeAllListeners('web-browser:url-changed');
    ipc.removeAllListeners('web-browser:navigation');
    ipc.removeAllListeners('web-browser:closed');
    ipc.removeAllListeners('web-browser:navigation-state');
  }
});
</script>

<style scoped>
.web-browser-container {
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.m3u8-list-container {
  max-height: calc(100vh - 280px);
}
</style>
