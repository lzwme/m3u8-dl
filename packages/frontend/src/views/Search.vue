<template>
  <Layout>
    <PageHeader :title="$t('search.title')" :description="$t('search.subtitle')" />
    <div class="space-y-6">
      <div class="card p-6">
        <form class="space-y-4" @submit.prevent="search">
          <div>
            <label class="field-label">{{ $t('search.api') }}</label>
            <input v-model="api" type="url" required class="field font-mono text-xs" :placeholder="$t('search.apiPlaceholder')" />
            <p class="field-hint">{{ $t('search.apiHint') }}</p>
          </div>
          <div class="flex flex-col sm:flex-row gap-2">
            <input v-model="keyword" required class="field flex-1" :placeholder="$t('search.keywordPlaceholder')" />
            <button type="submit" class="btn btn-primary" :disabled="searching || !keyword.trim()">
              <AppIcon icon="fa-search" /> {{ searching ? $t('search.searching') : $t('search.search') }}
            </button>
          </div>
        </form>
      </div>

      <div v-if="searched" class="card p-6">
        <h2 class="text-base font-semibold mb-4">{{ $t('search.results', { count: results.length }) }}</h2>
        <p v-if="!results.length" class="text-sm text-hint py-8 text-center">{{ $t('search.empty') }}</p>
        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button v-for="(item, index) in results" :key="`${item.vod_id}-${index}`"
            class="text-left border border-gray-100 rounded-lg p-4 hover:border-blue-300 transition-colors"
            @click="openDetail(item)">
            <div class="font-medium">{{ item.vod_name }}</div>
            <div class="text-xs text-hint mt-2">{{ [item.type_name, item.vod_remarks, item.vod_time].filter(Boolean).join(' · ') }}</div>
          </button>
        </div>
      </div>

      <div v-if="detail || loadingDetail" class="card p-6">
        <div v-if="loadingDetail" class="text-sm text-hint py-4 text-center">{{ $t('search.loadingDetail') }}</div>
        <template v-else-if="detail">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 class="text-base font-semibold">{{ detail.info.vod_name }}</h2>
              <p class="text-xs text-hint mt-1">{{ $t('search.episodeCount', { count: detail.episodes.length }) }}</p>
            </div>
            <div class="flex gap-2">
              <button class="btn btn-secondary" @click="selectedEpisodes = [...detail.episodes]">{{ $t('search.selectAll') }}</button>
              <button class="btn btn-secondary" @click="selectedEpisodes = []">{{ $t('search.clearSelection') }}</button>
              <button class="btn btn-primary" :disabled="downloading || !selectedEpisodes.length" @click="downloadSelected">
                {{ downloading ? $t('newDownload.submitting') : $t('search.downloadSelected', { count: selectedEpisodes.length }) }}
              </button>
            </div>
          </div>
          <p v-if="!detail.episodes.length" class="text-sm text-status-error">{{ $t('search.noPlayUrls') }}</p>
          <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-96 overflow-y-auto">
            <label v-for="(episode, index) in detail.episodes" :key="`${episode.source}-${episode.url}-${index}`"
              class="flex items-center gap-2 border border-gray-100 rounded px-3 py-2 text-sm cursor-pointer">
              <input v-model="selectedEpisodes" type="checkbox" :value="episode" />
              <span class="truncate">{{ episode.name }}</span>
              <span v-if="episode.source" class="text-xs text-hint ml-auto">{{ episode.source }}</span>
            </label>
          </div>
        </template>
      </div>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { CollectionDetail, CollectionEpisode, CollectionSearchItem } from '@lzwme/m3u8-dl/contract';
import Layout from '@/components/Layout.vue';
import PageHeader from '@/components/PageHeader.vue';
import AppIcon from '@/components/AppIcon.vue';
import { useConfigStore } from '@/stores/config';
import { post, startDownload } from '@/utils/request';
import { toast } from '@/utils/toast';

const { t } = useI18n();
const configStore = useConfigStore();
const api = ref(localStorage.getItem('collectionApiUrl') || '');
const keyword = ref('');
const results = ref<CollectionSearchItem[]>([]);
const detail = ref<CollectionDetail | null>(null);
const selectedEpisodes = ref<CollectionEpisode[]>([]);
const searching = ref(false);
const searched = ref(false);
const loadingDetail = ref(false);
const downloading = ref(false);

async function search() {
  searching.value = true;
  searched.value = true;
  detail.value = null;
  try {
    localStorage.setItem('collectionApiUrl', api.value.trim());
    const result = await post<CollectionSearchItem[]>('/api/search', { api: api.value, keyword: keyword.value });
    if (result.code) {
      results.value = [];
      toast({ text: result.message || t('search.failed'), type: 'error' });
      return;
    }
    results.value = result.data || [];
  } finally {
    searching.value = false;
  }
}

async function openDetail(item: CollectionSearchItem) {
  loadingDetail.value = true;
  detail.value = null;
  selectedEpisodes.value = [];
  try {
    const result = await post<CollectionDetail>('/api/search/detail', { api: api.value, id: item.vod_id });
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
});
</script>
