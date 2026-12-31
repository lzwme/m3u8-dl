<template>
  <div
    v-if="visible"
    class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-2 sm:p-4"
    @click.self="close"
  >
    <div
      ref="panelRef"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      class="modal-panel flex flex-col w-full max-w-2xl max-h-[92vh] overflow-hidden outline-none"
    >
      <!-- 头部 -->
      <div class="dialog-head shrink-0 px-4 sm:px-6 pt-4 sm:pt-5 pb-3 flex items-center justify-between gap-3 border-b border-gray-100">
        <div class="flex min-w-0 items-center gap-2">
          <AppIcon icon="fa-file-import" class="text-blue-600" />
          <h2 class="truncate text-base font-semibold text-gray-900">{{ $t('search.importDialog.title') }}</h2>
        </div>
        <button
          type="button"
          class="btn btn-icon shrink-0"
          :title="$t('common.close')"
          :aria-label="$t('common.close')"
          @click="close"
        >
          <AppIcon icon="fa-times" />
        </button>
      </div>

      <!-- 主体 -->
      <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-4">
        <p class="text-xs text-hint leading-relaxed">{{ $t('search.importDialog.desc') }}</p>

        <form class="space-y-2" @submit.prevent="parseUrl">
          <label for="remote-config-url" class="field-label">{{ $t('search.importDialog.urlLabel') }}</label>
          <div class="flex flex-col gap-2 sm:flex-row">
            <input
              id="remote-config-url"
              v-model="url"
              type="text"
              class="field flex-1 font-mono text-xs"
              :placeholder="$t('search.importDialog.urlPlaceholder')"
              autocomplete="off"
              spellcheck="false"
              @input="resetErrors"
            />
            <div class="flex gap-2 shrink-0">
              <div ref="exampleRef" class="relative">
                <div class="inline-flex items-stretch">
                  <button
                    type="button"
                    class="btn btn-secondary whitespace-nowrap rounded-r-none"
                    :title="$t('search.importDialog.exampleTitle')"
                    @click="fillDefaultExample"
                  >
                    <AppIcon icon="fa-lightbulb" />
                    {{ $t('search.importDialog.example') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary px-2 rounded-l-none border-l border-gray-300/70"
                    :aria-expanded="exampleOpen"
                    :aria-label="$t('search.importDialog.moreExamples')"
                    :title="$t('search.importDialog.moreExamples')"
                    @click="toggleExamples"
                  >
                    <AppIcon icon="fa-caret-down" class="text-xs" />
                  </button>
                </div>
              </div>
              <button type="submit" class="btn btn-primary whitespace-nowrap" :disabled="parsing || !url.trim()">
                <AppIcon :icon="parsing ? 'fa-spinner' : 'fa-search'" :class="{ 'fa-spin': parsing }" />
                {{ parsing ? $t('search.importDialog.parsing') : $t('search.importDialog.parse') }}
              </button>
            </div>
          </div>
          <Teleport to="body">
            <div
              v-if="exampleOpen"
              ref="exampleMenuRef"
              class="fixed z-[100] w-[min(92vw,26rem)] rounded-xl border border-gray-200 bg-white shadow-xl p-1.5"
              :style="{ top: `${exampleMenuPos.top}px`, left: `${exampleMenuPos.left}px` }"
            >
              <p class="px-2 py-1 text-[11px] text-hint">{{ $t('search.importDialog.moreExamplesTitle') }}</p>
              <button
                v-for="ex in examples"
                :key="ex.url"
                type="button"
                class="w-full text-left rounded-lg px-2 py-2 hover:bg-blue-50 transition-colors"
                @click="applyExample(ex.url)"
              >
                <span class="block text-xs font-medium text-gray-800">{{ ex.label }}</span>
                <span class="block text-[11px] font-mono text-gray-400 break-all leading-snug">{{ ex.url }}</span>
              </button>
            </div>
          </Teleport>
          <p class="text-[11px] text-hint flex items-start gap-1">
            <AppIcon icon="fa-info-circle" class="mt-0.5 shrink-0" />
            <span>
              {{
                mirrorPrefix
                  ? $t('search.importDialog.mirrorHintEnabled', { mirror: mirrorPrefix })
                  : $t('search.importDialog.mirrorHintDisabled')
              }}
            </span>
          </p>
        </form>

        <p v-if="errorMessage" class="rounded-lg bg-red-50 px-3 py-2 text-xs text-status-error break-all">
          {{ errorMessage }}
        </p>

        <!-- 解析结果 -->
        <div v-if="preview" class="space-y-3">
          <div class="flex flex-wrap items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs">
            <span class="badge badge-active">{{ formatLabel }}</span>
            <span v-if="preview.mirrorApplied" class="badge badge-active">{{ $t('search.importDialog.mirrorAppliedTag') }}</span>
            <span class="text-hint break-all font-mono text-[11px]" :title="preview.requestUrl">{{ preview.requestUrl }}</span>
          </div>

          <div
            v-if="importedSummary"
            class="rounded-lg bg-green-50 px-3 py-2 text-xs text-status-active space-y-0.5"
          >
            <p class="font-medium">{{ importedSummary.title }}</p>
            <p v-if="importedSummary.skipped" class="text-hint">{{ importedSummary.skipped }}</p>
            <p v-if="importedSummary.failed" class="text-status-error">{{ importedSummary.failed }}</p>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs text-hint">
              {{ $t('search.importDialog.summary', { total: preview.total, existing: preview.existingCount, selected: selectedSiteIds.length }) }}
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" class="btn btn-secondary btn-xs" @click="selectAllNew">
                {{ $t('search.importDialog.selectNewBtn') }}
              </button>
              <button type="button" class="btn btn-secondary btn-xs" @click="selectHealthyNew">
                {{ $t('search.importDialog.selectHealthyBtn') }}
              </button>
              <button type="button" class="btn btn-ghost btn-xs" :disabled="!selectedSiteIds.length" @click="selectedSiteIds = []">
                {{ $t('search.importDialog.clearSelection') }}
              </button>
            </div>
          </div>

          <div class="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
            <label
              v-for="site in preview.sites"
              :key="site.api"
              class="flex items-start gap-2.5 px-3 py-2.5 cursor-pointer transition-colors hover:bg-blue-50/40"
              :class="{ 'opacity-60': site.exists }"
            >
              <input
                type="checkbox"
                class="mt-0.5"
                :checked="selectedSiteIds.includes(site.api)"
                :disabled="site.exists"
                @change="toggleSite(site.api, ($event.target as HTMLInputElement).checked)"
              />
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-1.5">
                  <span class="text-sm font-medium text-gray-900 truncate max-w-full">{{ site.name || site.api }}</span>
                  <span v-if="site.exists" class="badge badge-neutral text-[10px]">{{ $t('search.importDialog.alreadyImported') }}</span>
                  <span v-else-if="site.enabled === false" class="badge badge-warning text-[10px]">{{ $t('search.importDialog.disabledByRemote') }}</span>                </span>
                <span class="block truncate font-mono text-[11px] text-hint mt-0.5" :title="site.api">{{ site.api }}</span>
                <span v-if="site.remark && site.remark !== site.name" class="block truncate text-[11px] text-gray-400 mt-0.5" :title="site.remark">{{ site.remark }}</span>
              </span>
            </label>
          </div>
        </div>

        <!-- 加载中 -->
        <div v-if="parsing && !preview" class="py-10 text-center text-sm text-hint">
          <AppIcon icon="fa-spinner" class="fa-spin mr-2" />
          {{ $t('search.importDialog.parsing') }}
        </div>
      </div>

      <!-- 底部 -->
      <div class="shrink-0 border-t border-gray-100 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <span class="text-xs text-hint">
          <template v-if="preview && selectedSiteIds.length">
            {{ $t('search.importDialog.importSelected', { count: selectedSiteIds.length }) }}
          </template>
        </span>
        <div class="flex items-center gap-2 ml-auto">
          <button type="button" class="btn btn-secondary" @click="close">{{ $t('common.cancel') }}</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="importing || !selectedSiteIds.length"
            @click="confirmImport"
          >
            <AppIcon :icon="importing ? 'fa-spinner' : 'fa-file-import'" :class="{ 'fa-spin': importing }" />
            {{ importing ? $t('search.importDialog.importing') : $t('search.importDialog.importSelected', { count: selectedSiteIds.length }) }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type {
  CollectionApiImportPreview,
  CollectionApiImportResult,
  CollectionApiImportSite,
} from '@lzwme/m3u8-dl/contract';
import AppIcon from '@/components/AppIcon.vue';
import { useModalClose } from '@/composables/useModal';
import { post } from '@/utils/request';
import { toast } from '@/utils/toast';

const props = defineProps<{
  visible: boolean;
  /** 当前全局 GitHub 加速前缀（已解析为实际前缀；空串表示未设置） */
  mirrorPrefix?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'imported', result: CollectionApiImportResult): void;
}>();

const { t } = useI18n();

/** 示例远程配置地址（点击「示例」可一键填入） */
const examples = [
  {
    label: 'GitHub 仓库 remote-config.json（lzwme/m3u8-dl）',
    url: 'https://github.com/lzwme/m3u8-dl/raw/main/test/remote-config.json',
  },
  {
    label: 'ziyuanzhan · latest.json（最新站点，示例格式 1）',
    url: 'https://mylazily.github.io/ziyuanzhan/data/latest.json',
  },
  {
    label: 'ziyuanzhan · top-rated.json（评分排行，示例格式 2）',
    url: 'https://mylazily.github.io/ziyuanzhan/data/top-rated.json',
  },
];

const panelRef = ref<HTMLElement | null>(null);
const exampleRef = ref<HTMLElement | null>(null);
const exampleMenuRef = ref<HTMLElement | null>(null);
const exampleMenuPos = ref({ top: 0, left: 0 });
const url = ref('');
const parsing = ref(false);
const importing = ref(false);
const errorMessage = ref('');
const preview = ref<CollectionApiImportPreview | null>(null);
const selectedSiteIds = ref<string[]>([]);
const exampleOpen = ref(false);
const importedSummary = ref<{ title: string; skipped?: string; failed?: string } | null>(null);

const mirrorPrefix = computed(() => {
  const value = (props.mirrorPrefix || '').trim();
  return value.replace(/\/+$/, '');
});

const formatLabel = computed(() => {
  const format = preview.value?.format || 'generic-list';
  if (format === 'remote-config') return t('search.importDialog.formatRemoteConfig');
  if (format === 'ziyuanzhan') return t('search.importDialog.formatZiyuanzhan');
  return t('search.importDialog.formatGenericList');
});

useModalClose(() => props.visible, close, panelRef);

watch(
  () => props.visible,
  visible => {
    if (visible) {
      resetErrors();
      exampleOpen.value = false;
    } else {
      exampleOpen.value = false;
    }
  }
);

watch(exampleOpen, open => {
  if (open) {
    // 计算浮层位置：优先右对齐触发按钮，避免超出视口右缘
    const rect = exampleRef.value?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(window.innerWidth * 0.92, 416);
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      exampleMenuPos.value = { top: Math.round(rect.bottom + 4), left: Math.round(left) };
    }
    setTimeout(() => {
      const handler = (event: MouseEvent) => {
        if (!exampleOpen.value) return;
        const target = event.target as Node;
        const inTrigger = exampleRef.value?.contains(target);
        const inMenu = exampleMenuRef.value?.contains(target);
        if (!inTrigger && !inMenu) {
          exampleOpen.value = false;
          document.removeEventListener('mousedown', handler, true);
        }
      };
      document.addEventListener('mousedown', handler, true);
    }, 0);
  }
});

function close() {
  emit('close');
}

function resetErrors() {
  errorMessage.value = '';
  importedSummary.value = null;
}

function toggleExamples() {
  exampleOpen.value = !exampleOpen.value;
}

/** 单击「示例」：直接填入默认的 remote-config.json 远程地址 */
function fillDefaultExample() {
  applyExample(examples[0].url);
}

function applyExample(value: string) {
  url.value = value;
  exampleOpen.value = false;
  preview.value = null;
  selectedSiteIds.value = [];
  resetErrors();
}

function isSiteSelectable(site: CollectionApiImportSite) {
  return !site.exists;
}

function toggleSite(api: string, checked: boolean) {
  if (checked) {
    if (!selectedSiteIds.value.includes(api)) selectedSiteIds.value = [...selectedSiteIds.value, api];
  } else {
    selectedSiteIds.value = selectedSiteIds.value.filter(item => item !== api);
  }
}

function selectAllNew() {
  if (!preview.value) return;
  selectedSiteIds.value = preview.value.sites.filter(isSiteSelectable).map(site => site.api);
}

function selectHealthyNew() {
  if (!preview.value) return;
  selectedSiteIds.value = preview.value.sites.filter(site => !site.exists && site.enabled !== false).map(site => site.api);
}

async function parseUrl() {
  const value = url.value.trim();
  if (!value) {
    errorMessage.value = t('search.importDialog.urlRequired');
    return;
  }
  parsing.value = true;
  resetErrors();
  preview.value = null;
  selectedSiteIds.value = [];
  try {
    const result = await post<CollectionApiImportPreview>('/api/search/apis/import/preview', { url: value });
    if (result.code || !result.data) {
      errorMessage.value = result.message || t('search.importDialog.parseFailed');
      return;
    }
    preview.value = result.data;
    // 默认勾选：未存在且远程未标记停用的站点
    selectedSiteIds.value = result.data.sites.filter(site => !site.exists && site.enabled !== false).map(site => site.api);
  } catch (error) {
    errorMessage.value = (error as Error).message || t('search.importDialog.parseFailed');
  } finally {
    parsing.value = false;
  }
}

async function confirmImport() {
  if (!preview.value || !selectedSiteIds.value.length) {
    errorMessage.value = t('search.importDialog.noSelection');
    return;
  }
  const selected = preview.value.sites.filter(site => selectedSiteIds.value.includes(site.api) && !site.exists);
  if (!selected.length) {
    errorMessage.value = t('search.importDialog.noSelection');
    return;
  }
  importing.value = true;
  resetErrors();
  try {
    const result = await post<CollectionApiImportResult>('/api/search/apis/import', {
      sites: selected.map(site => ({ api: site.api, name: site.name, enabled: site.enabled !== false })),
    });
    if (result.code || !result.data) {
      errorMessage.value = result.message || t('search.importDialog.importFailed');
      return;
    }
    const data = result.data;
    const added = data.added?.length || 0;
    const skipped = data.skipped?.length || 0;
    const failed = data.failed?.length || 0;
    importedSummary.value = {
      title: t('search.importDialog.importSuccess', { added }),
      skipped: skipped ? t('search.importDialog.importSkippedInfo', { added, skipped }) : undefined,
      failed: failed ? t('search.importDialog.importFailedInfo', { count: failed }) : undefined,
    };
    emit('imported', data);
    // 已导入的站点在预览列表中标记为已存在，避免重复勾选
    if (preview.value) {
      const addedApis = new Set(data.added.map(site => site.api));
      preview.value = {
        ...preview.value,
        sites: preview.value.sites.map(site => (addedApis.has(site.api) ? { ...site, exists: true } : site)),
        existingCount: preview.value.sites.filter(site => site.exists || addedApis.has(site.api)).length,
      };
      selectedSiteIds.value = selectedSiteIds.value.filter(api => !addedApis.has(api));
    }
    toast({ text: t('search.importDialog.importSuccess', { added }), type: 'success' });
  } catch (error) {
    errorMessage.value = (error as Error).message || t('search.importDialog.importFailed');
  } finally {
    importing.value = false;
  }
}
</script>
