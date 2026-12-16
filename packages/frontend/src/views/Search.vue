<template>
  <Layout>
    <PageHeader :title="$t('search.title')" :description="$t('search.subtitle')" />
    <div class="space-y-6">
      <div class="card p-6">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 class="text-base font-semibold">{{ $t('search.sources.title') }}</h2>
            <p class="text-xs text-hint mt-1">{{ $t('search.sources.desc') }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="!apiSites.length"
              @click="toggleSelectAll"
            >
              {{ allEnabledSelected ? $t('search.sources.clearSelection') : $t('search.sources.selectAll') }}
            </button>
            <button type="button" class="btn btn-primary" @click="openAddEditor">
              <AppIcon icon="fa-plus" />
              {{ $t('search.sources.add') }}
            </button>
          </div>
        </div>

        <p v-if="apisLoading" class="text-sm text-hint py-6 text-center">{{ $t('common.loading') }}</p>
        <div v-else-if="!apiSites.length" class="rounded-lg border border-dashed px-4 py-6 text-center">
          <p class="text-sm text-hint">{{ $t('search.sources.empty') }}</p>
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="site in apiSites"
            :key="site.id"
            class="flex flex-col gap-2 rounded-lg border border-gray-100 px-3 py-2 sm:flex-row sm:items-center"
          >
            <label class="flex min-w-0 flex-1 items-center gap-2" :class="{ 'opacity-60': !site.enabled }">
              <input
                type="checkbox"
                :checked="selectedIds.includes(site.id)"
                :disabled="!site.enabled"
                @change="toggleSource(site.id, $event)"
              />
              <span class="truncate text-sm font-medium">{{ site.name }}</span>
              <span class="badge badge-neutral shrink-0">{{ site.apiType.toUpperCase() }}</span>
              <span
                class="badge shrink-0"
                :class="site.supportsSearch ? 'badge-active' : 'badge-warning'"
              >
                {{ site.supportsSearch ? $t('search.sources.searchable') : $t('search.sources.searchUnsupported') }}
              </span>
              <span
                class="badge shrink-0"
                :class="site.supportsCollection ? 'badge-active' : 'badge-neutral'"
              >
                {{ site.supportsCollection ? $t('search.sources.collectable') : $t('search.sources.collectUnsupported') }}
              </span>
              <span v-if="!site.enabled" class="badge badge-neutral shrink-0">{{ $t('search.sources.disabled') }}</span>
            </label>
            <div class="truncate font-mono text-xs text-hint sm:max-w-sm" :title="site.api">{{ site.api }}</div>
            <div class="flex shrink-0 gap-1">
              <button type="button" class="btn btn-ghost btn-sm" @click="openEditEditor(site)">
                {{ $t('common.edit') }}
              </button>
              <button type="button" class="btn btn-ghost btn-sm is-danger" @click="askDeleteSite(site)">
                {{ $t('common.delete') }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="card p-6">
        <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="search">
          <input v-model="keyword" required class="field flex-1" :placeholder="$t('search.keywordPlaceholder')" />
          <button
            type="submit"
            class="btn btn-primary shrink-0"
            :disabled="searching || !keyword.trim() || !selectedIds.length"
          >
            <AppIcon icon="fa-search" />
            {{ searching ? $t('search.searching') : $t('search.search') }}
          </button>
        </form>
        <p class="field-hint mt-2">{{ $t('search.sources.selectedHint', { count: selectedIds.length }) }}</p>
      </div>

      <div v-if="searched" class="card p-6">
        <h2 class="text-base font-semibold mb-3">{{ $t('search.results', { count: results.length }) }}</h2>
        <div v-if="sourceResults.length" class="mb-3 flex flex-wrap gap-2">
          <span
            v-for="source in sourceResults"
            :key="source.apiId || source.api"
            class="badge"
            :class="source.success ? 'badge-active' : 'badge-danger'"
            :title="source.error || source.api"
          >
            {{ source.apiName }} · {{ source.success ? $t('search.sources.resultCount', { count: source.count }) : $t('search.sources.failed') }}
          </span>
        </div>
        <div v-if="failedSources.length" class="mb-4 space-y-1">
          <p v-for="source in failedSources" :key="source.apiId || source.api" class="text-xs text-status-error break-all">
            {{ $t('search.sources.failedHint', { name: source.apiName, error: source.error || '' }) }}
          </p>
        </div>
        <p v-if="!results.length" class="py-8 text-center text-sm text-hint">{{ $t('search.empty') }}</p>
        <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <button
            v-for="(item, index) in results"
            :key="`${item.api_id || item.api_url || ''}-${item.vod_id}-${index}`"
            type="button"
            class="rounded-lg border border-gray-100 p-4 text-left transition-colors hover:border-blue-300"
            @click="openDetail(item)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 font-medium">{{ item.vod_name }}</div>
              <span v-if="item.api_name" class="badge badge-neutral shrink-0">{{ item.api_name }}</span>
            </div>
            <div class="mt-2 text-xs text-hint">
              {{ [item.type_name, item.vod_remarks, item.vod_time].filter(Boolean).join(' · ') }}
            </div>
          </button>
        </div>
      </div>

      <div v-if="detail || loadingDetail" class="card p-6">
        <div v-if="loadingDetail" class="py-4 text-center text-sm text-hint">{{ $t('search.loadingDetail') }}</div>
        <template v-else-if="detail">
          <div class="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-base font-semibold">{{ detail.info.vod_name }}</h2>
                <span v-if="detailSource?.api_name" class="badge badge-neutral">{{ detailSource.api_name }}</span>
              </div>
              <p class="mt-1 text-xs text-hint">{{ $t('search.episodeCount', { count: detail.episodes.length }) }}</p>
            </div>
            <div class="flex gap-2">
              <button type="button" class="btn btn-secondary" @click="selectedEpisodes = [...detail.episodes]">
                {{ $t('search.selectAll') }}
              </button>
              <button type="button" class="btn btn-secondary" @click="selectedEpisodes = []">
                {{ $t('search.clearSelection') }}
              </button>
              <button
                type="button"
                class="btn btn-primary"
                :disabled="downloading || !selectedEpisodes.length"
                @click="downloadSelected"
              >
                {{ downloading ? $t('newDownload.submitting') : $t('search.downloadSelected', { count: selectedEpisodes.length }) }}
              </button>
            </div>
          </div>
          <p v-if="!detail.episodes.length" class="text-sm text-status-error">{{ $t('search.noPlayUrls') }}</p>
          <div v-else class="grid max-h-96 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            <label
              v-for="(episode, index) in detail.episodes"
              :key="`${episode.source}-${episode.url}-${index}`"
              class="flex cursor-pointer items-center gap-2 rounded border border-gray-100 px-3 py-2 text-sm"
            >
              <input v-model="selectedEpisodes" type="checkbox" :value="episode" />
              <span class="truncate">{{ episode.name }}</span>
              <span v-if="episode.source" class="ml-auto text-xs text-hint">{{ episode.source }}</span>
            </label>
          </div>
        </template>
      </div>
    </div>

    <div
      v-if="editorVisible"
      class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-4"
      @click.self="closeEditor"
    >
      <div class="modal-panel w-full max-w-lg p-6 outline-none" role="dialog" aria-modal="true">
        <div class="mb-4 flex items-center justify-between gap-2">
          <h2 class="text-base font-semibold">
            {{ editingId ? $t('search.editor.editTitle') : $t('search.editor.addTitle') }}
          </h2>
          <button type="button" class="btn btn-icon" :title="$t('common.close')" :aria-label="$t('common.close')" @click="closeEditor">
            <AppIcon icon="fa-times" />
          </button>
        </div>
        <form class="space-y-4" @submit.prevent="saveSite">
          <div>
            <label class="field-label">{{ $t('search.editor.api') }}</label>
            <div class="flex gap-2">
              <input
                v-model="form.api"
                type="text"
                class="field flex-1 font-mono text-xs"
                :placeholder="$t('search.editor.apiPlaceholder')"
                @input="probeResult = null"
              />
              <button
                type="button"
                class="btn btn-secondary shrink-0"
                :disabled="probing || !form.api.trim()"
                @click="probeCurrent"
              >
                {{ probing ? $t('search.editor.probing') : $t('search.editor.probe') }}
              </button>
            </div>
            <p class="field-hint">{{ $t('search.editor.apiHint') }}</p>
          </div>

          <div>
            <label class="field-label">{{ $t('search.editor.name') }}</label>
            <input v-model="form.name" type="text" class="field" :placeholder="$t('search.editor.namePlaceholder')" />
          </div>

          <div v-if="probeResult" class="space-y-1 rounded-lg bg-gray-50 p-3 text-xs">
            <div class="font-medium">{{ $t('search.editor.detected') }}</div>
            <div class="break-all">
              <span class="text-hint">{{ $t('search.editor.detectedApi') }}：</span>
              <span class="font-mono">{{ probeResult.api }}</span>
            </div>
            <div class="flex flex-wrap gap-2 pt-1">
              <span class="badge badge-neutral">{{ $t('search.editor.apiType') }}: {{ probeResult.apiType.toUpperCase() }}</span>
              <span class="badge" :class="probeResult.supportsSearch ? 'badge-active' : 'badge-warning'">
                {{ probeResult.supportsSearch ? $t('search.sources.searchable') : $t('search.sources.searchUnsupported') }}
              </span>
              <span class="badge" :class="probeResult.supportsCollection ? 'badge-active' : 'badge-neutral'">
                {{ probeResult.supportsCollection ? $t('search.sources.collectable') : $t('search.sources.collectUnsupported') }}
              </span>
            </div>
          </div>

          <p v-if="editorError" class="text-sm text-status-error break-all">{{ editorError }}</p>

          <label class="inline-flex items-center gap-2 text-sm">
            <input v-model="form.enabled" type="checkbox" />
            <span>{{ $t('search.editor.enabled') }}</span>
          </label>

          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-secondary" @click="closeEditor">{{ $t('common.cancel') }}</button>
            <button type="submit" class="btn btn-primary" :disabled="saving || probing">
              {{ saving ? $t('search.editor.saving') : $t('search.editor.save') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <ConfirmDialog
      :visible="Boolean(deleteTarget)"
      danger
      :title="$t('search.sources.deleteConfirmTitle')"
      :message="$t('search.sources.deleteConfirm', { name: deleteTarget?.name || '' })"
      @close="deleteTarget = null"
      @confirm="confirmDeleteSite"
    />
  </Layout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type {
  CollectionApiProbeResult,
  CollectionApiSite,
  CollectionDetail,
  CollectionEpisode,
  CollectionSearchItem,
  CollectionSearchResponse,
  CollectionSearchSourceResult,
} from '@lzwme/m3u8-dl/contract';
import Layout from '@/components/Layout.vue';
import PageHeader from '@/components/PageHeader.vue';
import AppIcon from '@/components/AppIcon.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { useConfigStore } from '@/stores/config';
import { del, get, patch, post, startDownload } from '@/utils/request';
import { toast } from '@/utils/toast';

const SELECTED_KEY = 'collectionApiIds';

const { t } = useI18n();
const configStore = useConfigStore();

const apiSites = ref<CollectionApiSite[]>([]);
const apisLoading = ref(false);
const selectedIds = ref<string[]>([]);
const keyword = ref('');
const results = ref<CollectionSearchItem[]>([]);
const sourceResults = ref<CollectionSearchSourceResult[]>([]);
const failedSources = computed(() => sourceResults.value.filter(source => !source.success));
const detail = ref<CollectionDetail | null>(null);
const detailSource = ref<CollectionSearchItem | null>(null);
const selectedEpisodes = ref<CollectionEpisode[]>([]);
const searching = ref(false);
const searched = ref(false);
const loadingDetail = ref(false);
const downloading = ref(false);

const editorVisible = ref(false);
const editingId = ref<string | null>(null);
const editOriginalApi = ref('');
const form = ref({ name: '', api: '', enabled: true });
const probeResult = ref<CollectionApiProbeResult | null>(null);
const editorError = ref('');
const probing = ref(false);
const saving = ref(false);
const deleteTarget = ref<CollectionApiSite | null>(null);

const allEnabledSelected = computed(() => {
  const enabledIds = apiSites.value.filter(site => site.enabled).map(site => site.id);
  return enabledIds.length > 0 && enabledIds.every(id => selectedIds.value.includes(id));
});

watch(
  selectedIds,
  ids => {
    localStorage.setItem(SELECTED_KEY, JSON.stringify(ids));
  },
  { deep: true }
);

function readStoredSelection(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(SELECTED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

async function loadApis() {
  apisLoading.value = true;
  try {
    const result = await get<CollectionApiSite[]>('/api/search/apis');
    if (result.code || !result.data) {
      toast({ text: result.message || t('search.sources.loadFailed'), type: 'error' });
      return;
    }
    apiSites.value = result.data;
    const enabledIds = result.data.filter(site => site.enabled).map(site => site.id);
    const stored = readStoredSelection().filter(id => enabledIds.includes(id));
    if (stored.length) {
      selectedIds.value = stored;
    } else if (!selectedIds.value.length || !selectedIds.value.some(id => enabledIds.includes(id))) {
      selectedIds.value = enabledIds;
    }
  } finally {
    apisLoading.value = false;
  }
}

function toggleSource(id: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  const next = new Set(selectedIds.value);
  if (checked) next.add(id);
  else next.delete(id);
  selectedIds.value = [...next];
}

function toggleSelectAll() {
  if (allEnabledSelected.value) {
    selectedIds.value = [];
    return;
  }
  selectedIds.value = apiSites.value.filter(site => site.enabled).map(site => site.id);
}

function openAddEditor() {
  editingId.value = null;
  editOriginalApi.value = '';
  form.value = { name: '', api: '', enabled: true };
  probeResult.value = null;
  editorError.value = '';
  editorVisible.value = true;
}

function openEditEditor(site: CollectionApiSite) {
  editingId.value = site.id;
  editOriginalApi.value = site.api;
  form.value = { name: site.name, api: site.api, enabled: site.enabled };
  probeResult.value = {
    api: site.api,
    name: site.name,
    apiType: site.apiType,
    supportsSearch: site.supportsSearch,
    supportsCollection: site.supportsCollection,
  };
  editorError.value = '';
  editorVisible.value = true;
}

function closeEditor() {
  editorVisible.value = false;
  probing.value = false;
  saving.value = false;
}

async function runProbe(input: string): Promise<CollectionApiProbeResult | null> {
  const value = input.trim();
  if (!value) {
    editorError.value = t('search.editor.requiredApi');
    return null;
  }
  probing.value = true;
  editorError.value = '';
  try {
    const result = await post<CollectionApiProbeResult>('/api/search/apis/probe', { url: value });
    if (result.code || !result.data) {
      probeResult.value = null;
      editorError.value = result.message || t('search.editor.probeFailed');
      return null;
    }
    probeResult.value = result.data;
    form.value.api = result.data.api;
    if (!form.value.name.trim()) form.value.name = result.data.name;
    return result.data;
  } finally {
    probing.value = false;
  }
}

async function probeCurrent() {
  const result = await runProbe(form.value.api);
  if (!result) toast({ text: editorError.value || t('search.editor.probeFailed'), type: 'error' });
  else toast({ text: t('search.editor.probeSuccess'), type: 'success' });
}

async function saveSite() {
  const apiText = form.value.api.trim();
  if (!apiText) {
    editorError.value = t('search.editor.requiredApi');
    return;
  }

  saving.value = true;
  editorError.value = '';
  try {
    const probed = probeResult.value && probeResult.value.api === apiText ? probeResult.value : null;
    const editingSameApi = Boolean(editingId.value) && apiText === editOriginalApi.value;
    let metadata = probed;
    if (!metadata && !editingSameApi) metadata = await runProbe(apiText);
    if (!metadata && !editingSameApi) return;

    const payload = {
      name: form.value.name.trim() || metadata?.name || '',
      enabled: form.value.enabled,
      ...(metadata
        ? {
            api: metadata.api,
            apiType: metadata.apiType,
            supportsSearch: metadata.supportsSearch,
            supportsCollection: metadata.supportsCollection,
          }
        : {}),
    };

    const result = editingId.value
      ? await patch<CollectionApiSite>(`/api/search/apis/${editingId.value}`, payload)
      : await post<CollectionApiSite>('/api/search/apis', { ...payload, api: metadata?.api || apiText });
    if (result.code) {
      editorError.value = result.message || t('search.sources.saveFailed');
      toast({ text: editorError.value, type: 'error' });
      return;
    }
    const savedId = result.data?.id;
    closeEditor();
    toast({ text: t('search.sources.saved'), type: 'success' });
    await loadApis();
    if (savedId && !selectedIds.value.includes(savedId)) selectedIds.value = [...selectedIds.value, savedId];
  } finally {
    saving.value = false;
  }
}

function askDeleteSite(site: CollectionApiSite) {
  deleteTarget.value = site;
}

async function confirmDeleteSite() {
  const target = deleteTarget.value;
  deleteTarget.value = null;
  if (!target) return;
  const result = await del(`/api/search/apis/${target.id}`);
  if (result.code) {
    toast({ text: result.message || t('search.sources.deleteFailed'), type: 'error' });
    return;
  }
  selectedIds.value = selectedIds.value.filter(id => id !== target.id);
  await loadApis();
  toast({ text: t('search.sources.deleted'), type: 'success' });
}

async function search() {
  if (!keyword.value.trim()) return;
  if (!selectedIds.value.length) {
    toast({ text: t('search.selectSource'), type: 'error' });
    return;
  }
  searching.value = true;
  searched.value = true;
  detail.value = null;
  detailSource.value = null;
  selectedEpisodes.value = [];
  try {
    const result = await post<CollectionSearchResponse>('/api/search', {
      keyword: keyword.value,
      apiIds: selectedIds.value,
    });
    if (result.code || !result.data) {
      results.value = [];
      sourceResults.value = [];
      toast({ text: result.message || t('search.failed'), type: 'error' });
      return;
    }
    results.value = result.data.items || [];
    sourceResults.value = result.data.sources || [];
    if (!results.value.length && sourceResults.value.length && sourceResults.value.every(source => !source.success)) {
      toast({ text: t('search.allSourcesFailed'), type: 'error' });
    }
  } finally {
    searching.value = false;
  }
}

async function openDetail(item: CollectionSearchItem) {
  loadingDetail.value = true;
  detail.value = null;
  detailSource.value = item;
  selectedEpisodes.value = [];
  try {
    const result = await post<CollectionDetail>('/api/search/detail', {
      apiId: item.api_id,
      api: item.api_url,
      id: item.vod_id,
    });
    if (result.code || !result.data) {
      toast({ text: result.message || t('search.detailFailed'), type: 'error' });
      return;
    }
    detail.value = result.data;
    selectedEpisodes.value = [...result.data.episodes];
  } finally {
    loadingDetail.value = false;
  }
}

async function downloadSelected() {
  if (!detail.value) return;
  const detailValue = detail.value;
  downloading.value = true;
  try {
    const list = selectedEpisodes.value.map(episode => ({
      url: episode.url,
      filename: `${detailValue.info.vod_name} ${episode.name}`,
      saveDir: configStore.config.saveDir,
      headers: configStore.config.headers || '',
      quality: 'best',
    }));
    const result = await startDownload(list);
    toast({ text: result.message || t(result.code ? 'search.downloadFailed' : 'toast.downloadStarted'), type: result.code ? 'error' : 'success' });
  } finally {
    downloading.value = false;
  }
}

onMounted(async () => {
  if (!configStore.config.saveDir) await configStore.loadConfig();
  await loadApis();
});
</script>
