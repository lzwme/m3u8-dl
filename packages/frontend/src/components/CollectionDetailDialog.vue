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
      class="modal-panel flex flex-col w-full max-w-4xl max-h-[92vh] overflow-hidden outline-none"
    >
      <!-- 头部 -->
      <div class="dialog-head shrink-0 px-4 sm:px-6 pt-4 sm:pt-5 pb-3 flex items-center justify-between gap-3 border-b border-gray-100">
        <div class="flex min-w-0 items-center gap-2">
          <h2 class="truncate text-base font-semibold text-gray-900">{{ infoTitle }}</h2>
          <span v-if="sourceLabel" class="badge badge-neutral shrink-0">{{ sourceLabel }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            :title="$t('search.detail.openOriginal')"
            @click="openOriginalPage"
          >
            <AppIcon icon="fa-external-link-alt" />
            <span class="hidden sm:inline">{{ $t('search.detail.openOriginal') }}</span>
          </button>
          <button
            type="button"
            class="btn btn-icon"
            :title="$t('common.close')"
            :aria-label="$t('common.close')"
            @click="close"
          >
            <AppIcon icon="fa-times" />
          </button>
        </div>
      </div>

      <!-- 主体滚动区 -->
      <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-5">
        <!-- 加载中 -->
        <div v-if="loading && !detail" class="py-12 text-center text-sm text-hint">
          <AppIcon icon="fa-spinner" class="fa-spin mr-2" />
          {{ $t('search.loadingDetail') }}
        </div>

        <template v-else>
          <!-- 概要信息 -->
          <div class="flex flex-col gap-4 sm:flex-row">
            <div class="shrink-0 mx-auto sm:mx-0 w-32 sm:w-36 aspect-[3/4] rounded-xl overflow-hidden bg-gray-100 flex items-center justify-center border border-gray-100">
              <img
                v-if="posterUrl && !posterFailed"
                :src="posterUrl"
                :alt="infoTitle"
                class="w-full h-full object-cover"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="posterFailed = true"
              />
              <div v-else class="flex flex-col items-center text-hint text-xs gap-2 px-2 text-center">
                <AppIcon icon="fa-film" class="text-2xl text-gray-300" />
                <span>{{ infoTitle }}</span>
              </div>
            </div>

            <div class="min-w-0 flex-1 space-y-3">
              <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 class="text-lg font-bold text-gray-900">{{ infoTitle }}</h3>
                <span v-if="displayInfo?.vod_sub" class="text-xs text-hint">{{ displayInfo.vod_sub }}</span>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
                <div v-if="displayInfo?.vod_year">
                  <span class="text-hint">{{ $t('search.fields.year') }}：</span>
                  <span class="font-medium text-gray-800">{{ displayInfo.vod_year }}</span>
                </div>
                <div v-if="displayInfo?.type_name">
                  <span class="text-hint">{{ $t('search.fields.type') }}：</span>
                  <span class="font-medium text-gray-800">{{ displayInfo.type_name }}</span>
                </div>
                <div v-if="displayInfo?.vod_remarks">
                  <span class="text-hint">{{ $t('search.fields.remarks') }}：</span>
                  <span class="font-medium text-status-active">{{ displayInfo.vod_remarks }}</span>
                </div>
                <div v-if="scoreText">
                  <span class="text-hint">{{ $t('search.fields.score') }}：</span>
                  <span class="font-medium text-amber-600">{{ scoreText }}</span>
                </div>
                <div v-if="displayInfo?.vod_area">
                  <span class="text-hint">{{ $t('search.fields.area') }}：</span>
                  <span class="font-medium text-gray-800">{{ displayInfo.vod_area }}</span>
                </div>
                <div v-if="displayInfo?.vod_lang">
                  <span class="text-hint">{{ $t('search.fields.lang') }}：</span>
                  <span class="font-medium text-gray-800">{{ displayInfo.vod_lang }}</span>
                </div>
                <div v-if="displayInfo?.vod_time" class="col-span-2">
                  <span class="text-hint">{{ $t('search.fields.time') }}：</span>
                  <span class="font-medium text-gray-800">{{ displayInfo.vod_time }}</span>
                </div>
              </div>

              <p v-if="displayInfo?.vod_director" class="text-xs text-gray-600 line-clamp-2">
                <span class="text-hint">{{ $t('search.fields.director') }}：</span>{{ displayInfo.vod_director }}
              </p>
              <p v-if="displayInfo?.vod_actor" class="text-xs text-gray-600 line-clamp-2">
                <span class="text-hint">{{ $t('search.fields.actor') }}：</span>{{ displayInfo.vod_actor }}
              </p>

              <div v-if="contentText" class="rounded-lg bg-gray-50 p-3 text-xs leading-relaxed text-gray-700">
                <div class="flex items-center justify-between mb-1 text-hint">
                  <span>{{ $t('search.fields.content') }}</span>
                  <button
                    v-if="contentText.length > 90"
                    type="button"
                    class="text-blue-600 hover:underline"
                    @click="contentExpanded = !contentExpanded"
                  >
                    {{ contentExpanded ? $t('search.detail.collapse') : $t('search.detail.expand') }}
                  </button>
                </div>
                <p :class="contentExpanded ? '' : 'line-clamp-3'">{{ contentText }}</p>
              </div>

              <p v-else-if="!loading && !detail" class="text-xs text-hint">{{ $t('search.detail.basicOnly') }}</p>
            </div>
          </div>

          <!-- 预览播放器（内嵌） -->
          <div v-if="previewUrl" class="rounded-xl overflow-hidden bg-black border border-gray-200">
            <div class="flex items-center justify-between px-3 py-2 bg-gray-900 text-xs text-gray-200 gap-2">
              <span class="truncate">
                <AppIcon icon="fa-play-circle" class="mr-1 text-blue-400" />
                {{ previewTitle }}
              </span>
              <div class="flex items-center gap-2 shrink-0">
                <button type="button" class="hover:text-white" @click="openInExternalPlayer(previewUrl)">
                  {{ $t('search.detail.openPlayerTab') }}
                </button>
                <button type="button" class="hover:text-white" @click="previewUrl = ''">
                  {{ $t('search.detail.closePlayer') }}
                </button>
              </div>
            </div>
            <iframe
              :src="previewIframeSrc"
              class="w-full aspect-video max-h-[50vh] border-0"
              allowfullscreen
            ></iframe>
          </div>

          <!-- 下载地址与剧集选择 -->
          <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <h4 class="text-sm font-semibold">{{ $t('search.detail.addressList') }}</h4>
                <span class="badge badge-neutral">{{ $t('search.episodeCount', { count: episodes.length }) }}</span>
                <span v-if="loading" class="text-xs text-hint">{{ $t('search.refreshingDetail') }}</span>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  :disabled="!episodes.length"
                  @click="allSelected ? clearSelection() : selectAll()"
                >
                  {{ allSelected ? $t('search.clearSelection') : $t('search.selectAll') }}
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  :disabled="!visibleEpisodes.length || copying"
                  @click="copyAllLinks"
                >
                  <AppIcon icon="fa-copy" />
                  {{ $t('search.detail.copyAllLinks') }}
                </button>
              </div>
            </div>

            <!-- 线路筛选标签 -->
            <div v-if="playGroups.length > 1" class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="tab in groupTabs"
                :key="tab.key"
                type="button"
                class="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border"
                :class="
                  activeGroup === tab.key
                    ? 'bg-blue-50 text-blue-600 border-blue-200'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-blue-200'
                "
                @click="activeGroup = tab.key"
              >
                {{ tab.label }} ({{ tab.count }})
              </button>
            </div>

            <p v-if="!loading && !episodes.length" class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
              {{ $t('search.noPlayUrls') }}
            </p>

            <div v-else class="space-y-1.5 max-h-[40vh] overflow-y-auto pr-1">
              <div
                v-for="episode in visibleEpisodes"
                :key="`${episode.source}-${episode.url}`"
                class="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors"
                :class="isEpisodeSelected(episode) ? 'border-blue-200 bg-blue-50/40' : 'border-gray-100 hover:border-gray-200'"
              >
                <input
                  type="checkbox"
                  class="shrink-0"
                  :checked="isEpisodeSelected(episode)"
                  :aria-label="episode.name"
                  @change="toggleEpisode(episode)"
                />
                <span class="font-medium text-gray-800 shrink-0 min-w-14">{{ episode.name }}</span>
                <button
                  type="button"
                  class="font-mono text-[11px] text-blue-600 hover:underline truncate text-left flex-1 min-w-0"
                  :title="episode.url"
                  @click="playEpisode(episode)"
                >
                  {{ episode.url }}
                </button>
                <div class="flex items-center gap-1 ml-auto shrink-0">
                  <button
                    v-if="M3U8_URL_RE.test(episode.url)"
                    type="button"
                    class="btn btn-ghost btn-xs"
                    :disabled="adPreviewLoading === episode.url"
                    :title="$t('adFilter.detect')"
                    @click="detectAds(episode)"
                  >
                    <AppIcon :icon="adPreviewLoading === episode.url ? 'fa-spinner fa-spin' : 'fa-ad'" />
                    {{ adPreviewLoading === episode.url ? $t('adFilter.detecting') : $t('adFilter.detect') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-xs"
                    :title="$t('search.detail.previewInline')"
                    @click="playEpisode(episode)"
                  >
                    <AppIcon icon="fa-play" />
                    {{ $t('search.detail.previewShort') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-xs"
                    :title="$t('search.detail.copyLink')"
                    @click="copyLink(episode.url)"
                  >
                    <AppIcon icon="fa-copy" />
                    {{ $t('taskDetail.copy') }}
                  </button>
                  <a
                    :href="episode.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-ghost btn-xs inline-flex items-center gap-1"
                    :title="$t('search.detail.openRawLink')"
                  >
                    <AppIcon icon="fa-external-link-alt" />
                  </a>
                </div>
                <div v-if="adPreview[episode.url]" class="w-full pt-1">
                  <AdFilterSummary
                    :stats="adPreview[episode.url]"
                    :selected="selectedAdRanges[episode.url]"
                    @update:selected="selectedAdRanges[episode.url] = $event"
                  />
                </div>
                <p v-else-if="adPreviewError[episode.url]" class="w-full text-red-600">
                  {{ $t('adFilter.detectFailed') }}：{{ adPreviewError[episode.url] }}
                </p>
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- 底部操作栏：固定可见，方便直接下载 -->
      <div class="dialog-foot shrink-0 px-4 py-3 sm:px-6 sm:py-4 border-t border-gray-100 bg-white flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs text-hint">
          {{ $t('search.selectedEpisodes', { count: selectedEpisodes.length }) }}
          <span class="hidden sm:inline ml-1 text-gray-400">· {{ $t('search.detail.hintTip') }}</span>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class="btn btn-secondary" @click="close">{{ $t('common.close') }}</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="downloading || !selectedEpisodes.length"
            @click="downloadSelected"
          >
            <AppIcon icon="fa-download" />
            {{ downloading ? $t('newDownload.submitting') : $t('search.downloadSelected', { count: selectedEpisodes.length }) }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  adRangesToIgnoreSegments,
  type AdFilterStats,
  type CollectionDetail,
  type CollectionEpisode,
  type CollectionPlayGroup,
  type CollectionSearchItem,
} from '@lzwme/m3u8-dl/contract';
import AdFilterSummary from '@/components/AdFilterSummary.vue';
import AppIcon from '@/components/AppIcon.vue';
import { useConfigStore } from '@/stores/config';
import { useModalClose } from '@/composables/useModal';
import { copyToClipboard } from '@/utils/clipboard';
import { previewAdFilter, startDownload } from '@/utils/request';
import { safeImageUrl } from '@/utils/collection-fields';
import { toast } from '@/utils/toast';

const props = defineProps<{
  visible: boolean;
  /** 列表项（可能只有基础字段，弹窗会异步补全完整详情） */
  item: CollectionSearchItem | null;
  detail: CollectionDetail | null;
  loading: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();
const configStore = useConfigStore();

/** m3u8 直链（支持带查询参数或片段） */
const M3U8_URL_RE = /\.m3u8(?:[?#]|$)/i;
/** 可直接交由内置播放器播放的媒体直链 */
const DIRECT_MEDIA_URL_RE = /\.(m3u8|mp4|mkv|flv|ts)(?:[?#]|$)/i;

const panelRef = ref<HTMLElement | null>(null);
const selectedEpisodes = ref<CollectionEpisode[]>([]);
const activeGroup = ref<string>('__all__');
const contentExpanded = ref(false);
const posterFailed = ref(false);
const previewUrl = ref('');
const previewTitle = ref('');
const downloading = ref(false);
const copying = ref(false);
/** 下载前广告预检结果，按剧集 URL 缓存 */
const adPreview = ref<Record<string, AdFilterStats>>({});
const selectedAdRanges = ref<Record<string, number[]>>({});
const adPreviewLoading = ref('');
const adPreviewError = ref<Record<string, string>>({});

watch(
  () => [props.visible, props.item] as const,
  ([visible]) => {
    if (visible) {
      activeGroup.value = '__all__';
      contentExpanded.value = false;
      posterFailed.value = false;
      previewUrl.value = '';
      previewTitle.value = '';
      selectedEpisodes.value = [];
      adPreview.value = {};
      selectedAdRanges.value = {};
      adPreviewError.value = {};
      adPreviewLoading.value = '';
    }
  },
  { immediate: true }
);

function buildPlayGroups(detail: CollectionDetail | null): CollectionPlayGroup[] {
  if (detail?.playGroups?.length) return detail.playGroups;
  const map = new Map<string, CollectionEpisode[]>();
  for (const ep of detail?.episodes || []) {
    const key = ep.source || t('search.playGroupFallback', { index: 1 });
    const list = map.get(key) || [];
    list.push(ep);
    map.set(key, list);
  }
  return [...map.entries()].map(([source, episodes]) => ({ source, episodes }));
}

// 详情加载完成后默认选中 m3u8 线路（无 m3u8 时回退第一条线路），避免多线路重复下载同一剧集
watch(
  () => props.detail,
  detail => {
    if (!detail) return;
    const groups = buildPlayGroups(detail);
    const preferredGroup = groups.find(group => group.episodes.some(ep => M3U8_URL_RE.test(ep.url))) || groups[0];
    activeGroup.value = preferredGroup?.source || '__all__';
    selectedEpisodes.value = preferredGroup?.episodes.length ? [...preferredGroup.episodes] : [...detail.episodes];
  },
  { immediate: true }
);

const displayInfo = computed<CollectionSearchItem | null>(() => {
  if (!props.detail?.info) return props.item;
  return { ...(props.item || {}), ...props.detail.info };
});

const infoTitle = computed(() => displayInfo.value?.vod_name || props.item?.vod_name || '');
const sourceLabel = computed(() => displayInfo.value?.api_name || '');
const posterUrl = computed(() => safeImageUrl(displayInfo.value?.vod_pic));
const scoreText = computed(() => {
  const info = displayInfo.value;
  if (!info) return '';
  const v = info.vod_douban_score ?? info.vod_score;
  return v != null && String(v).trim() ? String(v) : '';
});
const contentText = computed(() => displayInfo.value?.vod_blurb || displayInfo.value?.vod_content || '');

const playGroups = computed(() => buildPlayGroups(props.detail));

/** 媒体直链走内置 m3u8 播放器；云播放网页地址直接用 iframe 内嵌原页面 */
const previewIframeSrc = computed(() =>
  DIRECT_MEDIA_URL_RE.test(previewUrl.value)
    ? `/play.html?url=${encodeURIComponent(previewUrl.value)}`
    : previewUrl.value
);

const episodes = computed<CollectionEpisode[]>(() => props.detail?.episodes || []);

const groupTabs = computed(() => {
  const total = episodes.value.length;
  return [
    { key: '__all__', label: t('search.detail.allGroups'), count: total },
    ...playGroups.value.map(group => ({ key: group.source, label: group.source, count: group.episodes.length })),
  ];
});

const visibleEpisodes = computed(() => {
  if (activeGroup.value === '__all__') return episodes.value;
  return playGroups.value.find(g => g.source === activeGroup.value)?.episodes || episodes.value;
});

const allSelected = computed(
  () => visibleEpisodes.value.length > 0 && visibleEpisodes.value.every(ep => isEpisodeSelected(ep))
);

function isEpisodeSelected(ep: CollectionEpisode) {
  return selectedEpisodes.value.some(item => item.url === ep.url);
}

function toggleEpisode(ep: CollectionEpisode) {
  if (isEpisodeSelected(ep)) {
    selectedEpisodes.value = selectedEpisodes.value.filter(item => item.url !== ep.url);
  } else {
    selectedEpisodes.value = [...selectedEpisodes.value, ep];
  }
}

function selectAll() {
  const merged = new Map(selectedEpisodes.value.map(item => [item.url, item]));
  for (const ep of visibleEpisodes.value) merged.set(ep.url, ep);
  selectedEpisodes.value = [...merged.values()];
}

function clearSelection() {
  if (activeGroup.value === '__all__') {
    selectedEpisodes.value = [];
    return;
  }
  const urls = new Set(visibleEpisodes.value.map(ep => ep.url));
  selectedEpisodes.value = selectedEpisodes.value.filter(item => !urls.has(item.url));
}

function close() {
  emit('close');
}

useModalClose(
  () => props.visible,
  close,
  panelRef
);

async function copyLink(url: string) {
  try {
    await copyToClipboard(url);
    toast({ text: t('toast.copySuccess'), type: 'success' });
  } catch {
    toast({ text: t('toast.copyFailed'), type: 'error' });
  }
}

async function copyAllLinks() {
  copying.value = true;
  try {
    const text = visibleEpisodes.value.map(ep => `${ep.name} $${ep.url}`).join('\n');
    await copyToClipboard(text);
    toast({ text: t('toast.copySuccess'), type: 'success' });
  } catch {
    toast({ text: t('toast.copyFailed'), type: 'error' });
  } finally {
    copying.value = false;
  }
}

/** 播放预览：媒体直链交给内置播放器，云播放网页地址以 iframe 内嵌原页面 */
function playEpisode(ep: CollectionEpisode) {
  previewUrl.value = ep.url;
  previewTitle.value = `${infoTitle.value} ${ep.name}`;
}

function openInExternalPlayer(url: string) {
  const isDirectMedia = /\.(m3u8|mp4)(?:[?#]|$)/i.test(url);
  const target = isDirectMedia
    ? `https://m3u8-player.lzw.me?url=${encodeURIComponent(url)}`
    : url;
  window.open(target, '_blank', 'noopener,noreferrer');
}

function openOriginalPage() {
  // 优先打开第一条播放页链接（未含媒体直链后缀的原始播放页），便于在官网查看
  const firstPageUrl = episodes.value.find(ep => !DIRECT_MEDIA_URL_RE.test(ep.url))?.url;
  if (firstPageUrl) window.open(firstPageUrl, '_blank', 'noopener,noreferrer');
}

/** 下载前预检：只解析播放列表，不下载分片 */
async function detectAds(ep: CollectionEpisode) {
  if (adPreviewLoading.value) return;
  adPreviewLoading.value = ep.url;
  delete adPreviewError.value[ep.url];
  try {
    const res = await previewAdFilter(ep.url, configStore.config.headers || '');
    if (res.code || !res.data) {
      adPreviewError.value = { ...adPreviewError.value, [ep.url]: res.message || '' };
      return;
    }
    adPreview.value = { ...adPreview.value, [ep.url]: res.data };
    selectedAdRanges.value = {
      ...selectedAdRanges.value,
      [ep.url]: res.data.ranges.map((_, index) => index),
    };
  } finally {
    adPreviewLoading.value = '';
  }
}

async function downloadSelected() {
  if (!selectedEpisodes.value.length) return;
  const title = infoTitle.value;
  const info = displayInfo.value;
  downloading.value = true;
  try {
    const list = selectedEpisodes.value.map(ep => {
      const preview = adPreview.value[ep.url];
      const chosen = (selectedAdRanges.value[ep.url] || []).slice().sort((a, b) => a - b);
      // 用户已预检过该集：按勾选区间跳过广告并关闭自动过滤，避免二次删片与时间轴错位；
      // 若未勾选任何区间，则视为保留广告。
      const customIgnore = preview ? adRangesToIgnoreSegments(chosen.map(i => preview.ranges[i]).filter(Boolean)) : '';
      return {
        url: ep.url,
        filename: `${title} ${ep.name}`,
        saveDir: configStore.config.saveDir || undefined,
        headers: configStore.config.headers || '',
        quality: 'best',
        ...(preview ? { filterAds: false, ...(customIgnore ? { ignoreSegments: customIgnore } : {}) } : {}),
        library: {
          series: title,
          episodeTitle: ep.name,
          cover: info?.vod_pic || undefined,
          year: info?.vod_year ? Number(info.vod_year) || undefined : undefined,
          plot: info?.vod_blurb || info?.vod_content || undefined,
        },
      };
    });
    const result = await startDownload(list);
    toast({
      text: result.message || t(result.code ? 'search.downloadFailed' : 'toast.downloadStarted'),
      type: result.code ? 'error' : 'success',
    });
  } finally {
    downloading.value = false;
  }
}
</script>

<style scoped>
.btn-xs {
  padding: 0.2rem 0.45rem;
  font-size: 0.75rem;
}
</style>
