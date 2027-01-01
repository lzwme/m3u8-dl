<template>
  <div v-if="visible" class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-2 sm:p-4" @click.self="close">
    <div
      ref="panelRef"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      class="modal-panel flex flex-col p-0 max-w-4xl w-full max-h-[94vh] overflow-hidden outline-none"
    >
      <!-- 头部与底部固定，中间滚动：长表单时标题和提交按钮始终可见 -->
      <div class="dialog-head shrink-0 px-3 sm:px-6 pt-3 sm:pt-6">
        <h2 class="text-base font-semibold">{{ $t('newDownload.title') }}</h2>
        <button class="btn btn-icon" :title="$t('common.close')" :aria-label="$t('common.close')" @click="close">
          <AppIcon icon="fa-times" />
        </button>
      </div>

      <div class="dialog-body min-h-0 flex-1 overflow-y-auto px-3 sm:px-6 pb-3 sm:pb-6 text-left space-y-2 sm:space-y-6">
        <!-- 主要下载区域 -->
        <div class="space-y-4">
          <!-- 视频链接输入 - 核心功能区域 -->
          <div class="relative">
            <div class="input-surface">
              <div class="flex items-center mb-2 sm:mb-3">
                <div
                  class="w-7 h-7 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center mr-2 sm:mr-3 shadow-md"
                >
                  <AppIcon icon="fa-link" class="text-white text-xs sm:text-base" />
                </div>
                <div class="flex-1">
                  <label class="block text-sm font-semibold text-gray-800">
                    {{ $t('newDownload.videoLinksLabel') }}
                  </label>
                  <p class="text-xs text-gray-500 mt-0.5">{{ $t('newDownload.videoLinksDesc') }}</p>
                </div>
              </div>
              <textarea
                v-model="downloadUrls"
                class="field font-mono text-sm leading-relaxed"
                rows="3"
                style="min-height: 84px"
                :placeholder="$t('newDownload.videoLinksPlaceholder')"
              ></textarea>
              <div class="mt-1.5 sm:mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-0">
                <div class="flex items-center space-x-1.5 sm:space-x-3">
                  <span v-if="parsedCount" class="badge badge-brand tnum">
                    {{ $t('newDownload.detectedCount', { count: parsedCount }) }}
                  </span>
                  <p class="text-xs text-gray-600 flex items-center">
                    <AppIcon icon="fa-info-circle" class="text-blue-500 mr-1" />
                    <span class="sm:inline">{{ $t('newDownload.videoLinksHint') }}</span>
                  </p>
                  <button @click="showUrlHelp = !showUrlHelp" class="text-xs text-blue-500 hover:text-blue-700 transition-colors p-1 inline-flex items-center" :title="$t('newDownload.formatHelp')">
                    <AppIcon icon="fa-question-circle" />
                    <span class="hidden sm:inline ml-1">{{ $t('newDownload.formatHelp') }}</span>
                  </button>
                </div>
                <div class="flex items-center space-x-1 sm:space-x-2">
                  <button
                    v-if="downloadUrls.trim()"
                    @click="smartFormatUrls"
                    class="text-xs text-green-600 hover:text-green-800 transition-colors whitespace-nowrap p-1 inline-flex items-center"
                    :title="$t('newDownload.formatButton')"
                  >
                    <AppIcon icon="fa-magic" />
                    <span class="sm:inline ml-1">{{ $t('newDownload.formatButton') }}</span>
                  </button>
                  <button
                    v-if="downloadUrls.trim()"
                    @click="downloadUrls = ''"
                    class="text-xs text-red-500 hover:text-red-700 transition-colors whitespace-nowrap p-1 inline-flex items-center"
                    :title="$t('newDownload.clearButton')"
                  >
                    <AppIcon icon="fa-times-circle" />
                    <span class="sm:inline ml-1">{{ $t('newDownload.clearButton') }}</span>
                  </button>
                </div>
              </div>

              <!-- 格式帮助提示 -->
            <transition
              enter-active-class="transition-all duration-300 ease-out"
              enter-from-class="opacity-0 transform -translate-y-4"
              enter-to-class="opacity-100 transform translate-y-0"
              leave-active-class="transition-all duration-200 ease-in"
              leave-from-class="opacity-100 transform translate-y-0"
              leave-to-class="opacity-0 transform -translate-y-4"
            >
                <div v-if="showUrlHelp" class="mt-1.5 p-1.5 sm:p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <p class="text-[10px] sm:text-xs text-blue-800 font-medium mb-1 sm:mb-2">
                    <AppIcon icon="fa-info-circle" class="mr-1" />
                    {{ $t('newDownload.urlHelpTitle') }}
                  </p>
                  <ul class="text-[10px] sm:text-xs text-blue-700 space-y-0.5 sm:space-y-1 ml-2 sm:ml-4">
                    <li>{{ $t('newDownload.urlHelpM3u8') }}</li>
                    <li>{{ $t('newDownload.urlHelpUrlName') }}</li>
                    <li>{{ $t('newDownload.urlHelpShare') }}</li>
                  </ul>
                </div>
              </transition>

              <!-- 逐行预览：让用户看到哪一行写错了，而不是只给一个总数 -->
              <BatchUrlPreview v-if="downloadUrls.trim()" :text="downloadUrls" />
            </div>
          </div>

          <!-- 基本配置区域 -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4">
            <!-- 视频信息 -->
            <div class="sub-card">
              <div class="flex items-center mb-1.5 sm:mb-3">
                <div class="w-5 h-5 sm:w-8 sm:h-8 bg-green-100 rounded-lg flex items-center justify-center mr-1.5 sm:mr-3">
                  <AppIcon icon="fa-video" class="text-green-600 text-[10px] sm:text-sm" />
                </div>
                <h3 class="text-[10px] sm:text-sm font-bold text-gray-700">{{ $t('newDownload.videoName') }}</h3>
              </div>
              <div class="space-y-1.5 sm:space-y-3">
                <div>
                  <!-- <label class="block text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">{{ $t('newDownload.videoName') }}</label> -->
                  <input
                    v-model="filename"
                    class="field"
                    :placeholder="$t('newDownload.videoNamePlaceholder')"
                  />
                </div>
              </div>
              <p class="mt-1 sm:mt-2 text-xs text-gray-500 bg-green-50 p-1 sm:p-2 rounded border border-green-100">
                <AppIcon icon="fa-lightbulb" class="text-green-500 mr-1 text-[10px]" />
                <span class="sm:inline">{{ $t('newDownload.videoNameHint') }}</span>
              </p>
            </div>

            <!-- 存储设置 -->
            <div class="sub-card">
              <div class="flex items-center mb-1.5 sm:mb-3">
                <div class="w-5 h-5 sm:w-8 sm:h-8 bg-yellow-100 rounded-lg flex items-center justify-center mr-1.5 sm:mr-3">
                  <AppIcon icon="fa-folder" class="text-yellow-600 text-[10px] sm:text-sm" />
                </div>
                <h3 class="text-[10px] sm:text-sm font-bold text-gray-700">{{ $t('newDownload.storageSettings') }}</h3>
              </div>
              <div class="space-y-1.5 sm:space-y-3">
                <div>
                  <div class="flex items-center justify-between mb-0.5 sm:mb-1">
                    <label class="block text-xs font-medium text-gray-600">{{ $t('newDownload.saveDir') }}</label>
                    <button
                      @click="saveDir = configStore.config.saveDir || ''"
                      class="text-xs text-blue-500 hover:text-blue-700 transition-colors p-1 inline-flex items-center"
                      :title="$t('newDownload.resetToDefault')"
                    >
                      <AppIcon icon="fa-undo" />
                      <span class="sm:inline ml-1">{{ $t('newDownload.reset') }}</span>
                    </button>
                  </div>
                  <input
                    v-model="saveDir"
                    class="field"
                    :placeholder="$t('newDownload.saveDirPlaceholder')"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- 基本设置区域 - 可折叠 -->
          <Collapse
            :title="$t('newDownload.basicSettings')"
            icon="fa-sliders-h"
            icon-bg-class="bg-gray-600"
            wrapper-class=""
            button-class="hover:bg-white/50"
            content-class="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mt-2"
            :default-expanded="true"
            section-key="basic_settings"
            v-model:expanded="showBasicSettings"
          >
            <div>
              <div class="flex items-center justify-between mb-0.5 sm:mb-1">
                <label class="block text-xs font-medium text-gray-600">{{ $t('newDownload.headers') }}</label>
                <div class="flex items-center space-x-1.5 sm:space-x-2">
                  <select
                    @change="applyQuickHeader($event)"
                    class="text-xs border border-gray-300 rounded px-1.5 sm:px-2 py-1 focus:ring-2 focus:ring-gray-500"
                  >
                    <option value="">{{ $t('newDownload.quickTemplate') }}</option>
                    <option v-for="template in quickHeaders" :key="template.name" :value="template.value">
                      {{ template.name }}
                    </option>
                  </select>
                </div>
              </div>
              <textarea
                v-model="headers"
                class="field font-mono text-xs leading-relaxed"
                rows="3"
                :placeholder="$t('newDownload.headersPlaceholder')"
              ></textarea>
              <div class="flex items-center justify-between mt-1 gap-2">
                <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600">
                  {{ $t('newDownload.headers') }}
                  <InfoTip :text="$t('newDownload.headersHint')" />
                </label>
                <button
                  @click="saveAsDefaultHeaders"
                  class="text-xs text-blue-500 hover:text-blue-700 transition-colors whitespace-nowrap p-1 inline-flex items-center"
                  :title="$t('newDownload.saveAsDefaultHint')"
                >
                  <AppIcon icon="fa-save" />
                  <span class="sm:inline ml-1">{{ $t('newDownload.saveAsDefault') }}</span>
                </button>
              </div>
            </div>
            <div>
              <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">
                {{ $t('newDownload.account') }}
                <InfoTip :text="$t('newDownload.accountHint')" />
              </label>
              <select v-model="accountId" class="field">
                <option value="">{{ $t('newDownload.accountAuto') }}</option>
                <option v-for="account in accountsStore.accounts" :key="account.id" :value="account.id">
                  {{ $t('account.displayName', { label: account.label, site: account.site }) }} · {{ $t(`account.status.${account.status}`)
                  }}{{ account.isDefault ? ` · ${$t('account.defaultBadge')}` : '' }}
                </option>
              </select>
            </div>
            <div>
              <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">
                {{ $t('newDownload.bilibiliPages') }}
                <InfoTip :text="$t('newDownload.bilibiliPagesHint')" />
              </label>
              <input v-model="bilibiliPages" class="field font-mono" :placeholder="$t('newDownload.bilibiliPagesPlaceholder')" />
            </div>
            <div>
              <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">
                {{ $t('newDownload.ignoreSegments') }}
                <InfoTip :text="$t('newDownload.ignoreSegmentsHint')" />
              </label>
              <input
                v-model="ignoreSegments"
                class="field"
                :placeholder="$t('newDownload.ignoreSegmentsPlaceholder')"
              />
            </div>
            <div>
              <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">
                {{ $t('newDownload.filterAds') }}
                <InfoTip :text="$t('newDownload.filterAdsHint')" />
              </label>
              <label class="flex items-center h-9 text-xs text-gray-600">
                <input v-model="filterAds" type="checkbox" />
                <span class="ml-2">{{ $t('newDownload.filterAdsLabel') }}</span>
              </label>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">{{ $t('newDownload.quality') }}</label>
              <select v-model="quality" class="field" @change="writeFormMemory('quality', quality)">
                <option value="best">Best</option>
                <option value="2160">2160p</option>
                <option value="1440">1440p</option>
                <option value="1080">1080p</option>
                <option value="720">720p</option>
                <option value="480">480p</option>
                <option value="360">360p</option>
                <option value="worst">Worst</option>
              </select>
            </div>
            <div>
              <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">
                {{ $t('newDownload.audioTrack') }}
                <InfoTip :text="$t('newDownload.audioTrackHint')" />
              </label>
              <input v-model="audioTrack" class="field" :placeholder="$t('newDownload.audioTrackPlaceholder')" />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">{{ $t('newDownload.subtitle') }}</label>
              <input v-model="subtitle" class="field" :placeholder="$t('newDownload.subtitlePlaceholder')" />
              <label class="mt-2 inline-flex items-center text-xs text-gray-600">
                <input v-model="embedSubtitle" type="checkbox" :disabled="!subtitle" />
                <span class="ml-2">{{ $t('newDownload.embedSubtitle') }}</span>
              </label>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-0.5 sm:mb-1">{{ $t('newDownload.live') }}</label>
              <label class="flex items-center h-9 text-xs text-gray-600">
                <input v-model="live" type="checkbox" />
                <span class="ml-2">{{ $t('newDownload.liveLabel') }}</span>
              </label>
              <input v-model.number="liveDuration" type="number" min="0" class="field" :disabled="!live"
                :placeholder="$t('newDownload.liveDurationPlaceholder')" />
            </div>
          </Collapse>
        </div>

        <div class="mt-3 sm:mt-4">
          <Collapse
            :title="$t('newDownload.mediaLibrary')"
            icon="fa-folder-open"
            icon-bg-class="bg-purple-600"
            wrapper-class=""
            button-class="hover:bg-white/50"
            content-class="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mt-2"
            :default-expanded="false"
            section-key="media_library"
            v-model:expanded="showMediaLibrary"
          >
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.series') }}</label>
              <input v-model="series" class="field" :placeholder="$t('newDownload.seriesPlaceholder')" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.season') }}</label>
                <input v-model.number="season" type="number" min="1" class="field" :placeholder="$t('newDownload.auto')" />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.episode') }}</label>
                <input v-model.number="episode" type="number" min="1" class="field" :placeholder="$t('newDownload.autoIncrement')" />
              </div>
            </div>
            <div class="sm:col-span-2">
              <label class="inline-flex items-center gap-1 text-xs font-medium text-gray-600 mb-1">
                {{ $t('newDownload.nameTemplate') }}
                <InfoTip :text="$t('newDownload.nameTemplateHint')" />
              </label>
              <input v-model="nameTemplate" class="field font-mono text-xs" :placeholder="$t('newDownload.nameTemplatePlaceholder')" />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.episodeTitle') }}</label>
              <input v-model="episodeTitle" class="field" :placeholder="$t('newDownload.episodeTitlePlaceholder')" />
            </div>
            <div class="flex items-end pb-2">
              <label class="inline-flex items-center text-xs text-gray-600">
                <input v-model="nfo" type="checkbox" />
                <span class="ml-2">{{ $t('newDownload.generateNfo') }}</span>
              </label>
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.plot') }}</label>
              <textarea v-model="plot" class="field" rows="2" :placeholder="$t('newDownload.plotPlaceholder')"></textarea>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.year') }}</label>
              <input v-model.number="year" type="number" min="0" class="field" />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.author') }}</label>
              <input v-model="author" class="field" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-medium text-gray-600 mb-1">{{ $t('newDownload.cover') }}</label>
              <input v-model="cover" type="url" class="field" :placeholder="$t('newDownload.coverPlaceholder')" />
            </div>
          </Collapse>
        </div>

        <!-- 高级选项区域 - 可折叠 -->
        <div class="mt-3 sm:mt-4">
          <Collapse
            :title="$t('newDownload.advancedOptions')"
            icon="fa-sliders-h"
            icon-bg-class="bg-gray-600"
            wrapper-class=""
            button-class="hover:bg-white/50"
            content-class="grid grid-cols-1 sm:grid-cols-1 gap-3 sm:gap-4 mt-2"
            :default-expanded="false"
            section-key="advanced_options"
            v-model:expanded="showAdvanced"
          >
            <!-- URL 抓取功能 -->
            <div class="sub-card extract-card">
              <div class="flex items-center mb-1.5 sm:mb-3">
                <div class="extract-icon w-5 h-5 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center mr-1.5 sm:mr-3">
                  <AppIcon icon="fa-search" class="text-[10px] sm:text-sm" />
                </div>
                <h4 class="text-[10px] sm:text-sm font-bold text-gray-700">{{ $t('newDownload.urlExtraction') }}</h4>
              </div>

              <div class="space-y-2.5 sm:space-y-3">
                <div class="flex flex-col sm:flex-row gap-2">
                  <input
                    v-model="playUrl"
                    type="text"
                    :placeholder="$t('newDownload.playUrl')"
                    autocomplete="off"
                    class="field sm:flex-1"
                  />
                  <button @click="extractUrls" :disabled="extracting" class="btn btn-primary extract-btn">
                    <AppIcon icon="fa-download" />
                    {{ extracting ? $t('newDownload.extracting') : $t('newDownload.extract') }}
                  </button>
                </div>
                <div>
                  <input v-model="subUrlRegex" class="field" :placeholder="$t('newDownload.subUrlRegex')" />
                  <p class="field-hint extract-hint">
                    <AppIcon icon="fa-lightbulb" class="extract-hint-icon" />
                    <span>{{ $t('newDownload.subUrlRegexHint') }}</span>
                  </p>
                </div>
              </div>
            </div>
          </Collapse>
        </div>
      </div>

      <!-- 提交结果：存在失败项时保留弹窗，展示明细并支持只重试失败项 -->
      <div v-if="submitFailures.length" class="submit-failures shrink-0 px-3 sm:px-6 pb-3">
        <div class="submit-failures-head">
          <span class="text-xs font-medium text-status-error">
            {{ $t('newDownload.submitFailedTitle', { count: submitFailures.length }) }}
          </span>
          <div class="flex gap-2">
            <button class="btn btn-secondary btn-sm" :disabled="submitting" @click="handleRetryFailed">
              {{ $t('newDownload.retryFailed') }}
            </button>
            <button class="btn btn-secondary btn-sm" @click="submitFailures = []">{{ $t('newDownload.dismissFailed') }}</button>
          </div>
        </div>
        <ul class="submit-failures-list">
          <li v-for="failure in submitFailures" :key="failure.url">
            <code class="font-mono">{{ failure.url }}</code>
            <span>{{ failure.error }}</span>
          </li>
        </ul>
      </div>

      <div class="dialog-foot shrink-0 px-3 sm:px-6">
        <span v-if="parsedCount" class="foot-hint tnum">
          {{ $t('newDownload.detectedCount', { count: parsedCount }) }}
        </span>
        <div class="foot-actions">
          <button class="btn btn-secondary" @click="close">{{ $t('common.cancel') }}</button>
          <button class="btn btn-primary" :disabled="submitting || !parsedCount" @click="handleSubmit">
            {{ submitting ? $t('newDownload.submitting') : $t('newDownload.startDownload') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { getM3u8Urls, startDownload } from '@/utils/request';
import { toast } from '@/utils/toast';
import { optimizeTitle, urlsTextFormat } from '@lzwme/m3u8-dl/shared';
import { getHeaderTemplates, mergeHeaderText, readHeaderTemplateValue } from '@/utils/headers';
import { useAccountsStore } from '@/stores/accounts';
import { useConfigStore } from '@/stores/config';
import { useTasksStore } from '@/stores/tasks';
import { useModalClose } from '@/composables/useModal';
import { readFormMemory, writeFormMemory } from '@/utils/form-memory';
import type { DownloadTaskOptions } from '@/types/task';
import BatchUrlPreview from './BatchUrlPreview.vue';
import Collapse from './Collapse.vue';
import InfoTip from './InfoTip.vue';

const { t } = useI18n();

const props = defineProps<{
  visible: boolean;
  initialData?: DownloadTaskOptions;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const configStore = useConfigStore();
const tasksStore = useTasksStore();
const accountsStore = useAccountsStore();

const playUrl = ref('');
const downloadUrls = ref('');
const filename = ref('');
const saveDir = ref(configStore.config.saveDir || '');
const ignoreSegments = ref('');
const filterAds = ref(configStore.config.filterAds ?? true);
const bilibiliPages = ref('');
// 记住上次选择，避免每次打开都要重选
const quality = ref(readFormMemory('quality', 'best'));
const audioTrack = ref('');
const subtitle = ref('');
const embedSubtitle = ref(false);
const live = ref(false);
const liveDuration = ref(0);
const series = ref('');
const season = ref<number | null>(null);
const episode = ref<number | null>(null);
const episodeTitle = ref('');
const nameTemplate = ref('');
const nfo = ref(false);
const plot = ref('');
const year = ref<number | null>(null);
const cover = ref('');
const author = ref('');
const headers = ref(configStore.config.headers || '');
/** 站点账号（登录态）引用；留空表示按域名自动匹配账号库 */
const accountId = ref('');
const subUrlRegex = ref('');
const extracting = ref(false);
const submitting = ref(false);
const showAdvanced = ref(false);
const showBasicSettings = ref(true);
const showMediaLibrary = ref(false);

// 智能提示相关
const showUrlHelp = ref(false);
const panelRef = ref<HTMLElement | null>(null);
const quickHeaders = computed(() => getHeaderTemplates(t));

/** 全局默认请求头（保存在服务端配置中） */
const defaultHeaders = computed(() => configStore.config.headers || '');

/** 实时解析出的有效链接数，用于即时校验与计数 */
const parsedCount = computed(() => (downloadUrls.value.trim() ? urlsTextFormat(downloadUrls.value).length : 0));

// 重置表单
const resetToDefault = () => {
  playUrl.value = '';
  downloadUrls.value = '';
  filename.value = '';
  ignoreSegments.value = '';
  filterAds.value = configStore.config.filterAds ?? true;
  bilibiliPages.value = '';
  quality.value = 'best';
  audioTrack.value = '';
  subtitle.value = '';
  embedSubtitle.value = false;
  live.value = false;
  liveDuration.value = 0;
  series.value = '';
  season.value = null;
  episode.value = null;
  episodeTitle.value = '';
  nameTemplate.value = '';
  nfo.value = false;
  plot.value = '';
  year.value = null;
  cover.value = '';
  author.value = '';
  // 恢复为全局默认请求头，避免每次都要重新填写
  headers.value = defaultHeaders.value;
  accountId.value = '';
  submitFailures.value = [];
  subUrlRegex.value = '';
  saveDir.value = configStore.config.saveDir || '';
  showAdvanced.value = false;
  showMediaLibrary.value = false;
  // showBasicSettings 不重置，保持用户偏好
};

watch(
  () => props.visible,
  visible => {
    if (visible) {
      // 账号列表可能已被其它页面更新，打开时重新拉取
      void accountsStore.load();
      // 如果有初始数据，填充表单
      if (props.initialData) {
        if (props.initialData.url) {
          // 处理 URL，如果包含 title，则优化 title
          const urlText = props.initialData.url;
          // 检查是否包含 | 分隔符（格式：url | title），兼容全角竖线 ｜
          if (/[|｜]/.test(urlText)) {
            const lines = urlsTextFormat(urlText).map(({ url, name }) => {
              return name ? `${url} | ${optimizeTitle(name)}` : url;
            });
            downloadUrls.value = lines.join('\n');
          } else {
            downloadUrls.value = urlText;
          }
        }
        if (props.initialData.title) {
          filename.value = props.initialData.title;
        }
        if (props.initialData.saveDir) {
          saveDir.value = props.initialData.saveDir;
        } else {
          // 如果 initialData 中没有 saveDir，使用配置中的默认值
          saveDir.value = configStore.config.saveDir || '';
        }
        if (props.initialData.ignoreSegments) {
          ignoreSegments.value = props.initialData.ignoreSegments;
        }
        filterAds.value = props.initialData.filterAds ?? (configStore.config.filterAds ?? true);
        bilibiliPages.value = props.initialData.bilibiliPages || '';
        quality.value = String(props.initialData.quality || 'best');
        audioTrack.value = props.initialData.audioTrack || '';
        subtitle.value = props.initialData.subtitle || '';
        embedSubtitle.value = props.initialData.embedSubtitle || false;
        live.value = props.initialData.live || false;
        liveDuration.value = props.initialData.liveDuration || 0;
        const library = props.initialData.library;
        series.value = library?.series || '';
        season.value = library?.season ?? null;
        episode.value = library?.episode ?? null;
        episodeTitle.value = library?.episodeTitle || '';
        nameTemplate.value = library?.template || '';
        nfo.value = library?.nfo || false;
        plot.value = library?.plot || '';
        year.value = library?.year ?? null;
        cover.value = library?.cover || '';
        author.value = library?.author || '';
        showMediaLibrary.value = Boolean(library);
        // 请求头：以全局默认请求头为基础，任务自带请求头覆盖同名项
        headers.value = mergeHeaderText(defaultHeaders.value, props.initialData.headers);
        accountId.value = props.initialData.accountId || '';
      } else {
        resetToDefault()
      }
    } else {
      resetToDefault()
    }
  }
);

async function extractUrls() {
  const url = playUrl.value.trim();
  if (!/^https?:/.test(url)) {
    toast({ text: t('toast.enterValidUrl'), type: 'error' });
    return;
  }

  extracting.value = true;
  try {
    const result = await getM3u8Urls(url, headers.value.trim(), subUrlRegex.value.trim() || undefined, accountId.value || undefined);
    if (result.code === 0 && Array.isArray(result.data) && result.data.length > 0) {
      downloadUrls.value = result.data.map((d: [string, string]) => d.join(' | ')).join('\n');
      toast({ text: result.message || t('toast.extractSuccess', { count: result.data.length }), type: 'success' });
    } else {
      toast({ text: result.message || t('toast.extractFailed'), type: 'error' });
    }
  } catch (error) {
    toast({ text: t('toast.extractError', { error: error instanceof Error ? error.message : t('error.unknownError') }), type: 'error' });
  } finally {
    extracting.value = false;
  }
}

function close() {
  emit('close');
}


function smartFormatUrls() {
  const urls = downloadUrls.value.trim();
  if (!urls) return;

  try {
    const lines = urls
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.includes('http'));
    const formatted = lines.map(line => {
      // 如果已经包含分隔符，保持原样
      if (line.includes('|')) return line;

      // 尝试识别URL格式并添加合理的名称
      if (line.includes('m3u8')) {
        const match = line.match(/\/([^\/]+)\.m3u8/);
        if (match) return `${line} | ${match[1]}`;
      }
      return line;
    });

    downloadUrls.value = formatted.join('\n');
    toast({ text: t('newDownload.formatSuccess'), type: 'success' });
  } catch (error) {
    toast({ text: t('newDownload.formatFailed'), type: 'error' });
  }
}

function applyQuickHeader(event: Event) {
  const value = readHeaderTemplateValue(event);
  if (value) {
    // 只覆盖模板里的同名请求头：直接整体替换会丢掉默认头里的登录态等条目
    headers.value = mergeHeaderText(headers.value, value);
    toast({ text: t('newDownload.templateApplied'), type: 'success' });
  }
}

/** 将当前请求头保存为全局默认请求头 */
async function saveAsDefaultHeaders() {
  const value = headers.value.trim();
  if (!window.confirm(t('newDownload.saveAsDefaultConfirm'))) return;
  const prev = configStore.config.headers;
  configStore.config.headers = value;
  const result = await configStore.updateConfig();
  if (result.code) {
    // 保存失败时回滚，避免界面与服务端配置不一致
    configStore.config.headers = prev;
    toast({ text: result.message || t('newDownload.saveAsDefaultFailed'), type: 'error' });
    return;
  }
  toast({ text: t('newDownload.saveAsDefaultSuccess'), type: 'success' });
}

async function handleSubmit() {
  const urlsText = downloadUrls.value.trim();
  if (!urlsText) {
    toast({ text: t('newDownload.enterM3u8Link'), type: 'error' });
    return;
  }

  // 解析链接和文件名
  const urls = urlsTextFormat(urlsText);

  // 验证链接格式
  if (!urls.length) {
    toast({ text: t('newDownload.enterValidM3u8Link'), type: 'error' });
    return;
  }

  const hasLibrary = Boolean(
    series.value.trim() ||
      nameTemplate.value.trim() ||
      nfo.value ||
      episodeTitle.value.trim() ||
      plot.value.trim() ||
      year.value ||
      cover.value.trim() ||
      author.value.trim() ||
      season.value ||
      episode.value
  );
  const structuredNaming = Boolean(series.value.trim() || nameTemplate.value.trim());

  let finalSaveDir = saveDir.value;
  if (urls.length > 1 && filename.value && !structuredNaming && !finalSaveDir.includes(filename.value)) {
    if (!finalSaveDir) finalSaveDir = configStore.config.saveDir;
    finalSaveDir = finalSaveDir.replace(/\/?$/, '') + '/' + filename.value;
  }

  const downloadList = urls.map((item, idx) => ({
    url: item.url,
    filename: item.name || (filename.value ? `${filename.value}${urls.length > 1 ? t('taskItem.episode', { index: idx + 1 }) : ''}` : ''),
    saveDir: finalSaveDir,
    // 提交空串以表示「不使用默认请求头」；服务端据此与「未填写」区分
    headers: headers.value.trim(),
    // 留空表示按域名自动匹配账号库
    accountId: accountId.value || undefined,
    ignoreSegments: ignoreSegments.value.trim() || undefined,
    filterAds: filterAds.value,
    bilibiliPages: bilibiliPages.value.trim() || undefined,
    quality: quality.value || 'best',
    audioTrack: audioTrack.value.trim() || undefined,
    subtitle: subtitle.value.trim() || undefined,
    embedSubtitle: subtitle.value ? embedSubtitle.value : undefined,
    live: live.value || undefined,
    liveDuration: live.value ? Math.max(0, liveDuration.value || 0) : undefined,
    library: hasLibrary
      ? {
          series: series.value.trim() || undefined,
          season: structuredNaming ? season.value || 1 : season.value || undefined,
          episode: structuredNaming ? (episode.value || 1) + idx : episode.value != null ? episode.value + idx : undefined,
          episodeTitle: item.name || episodeTitle.value.trim() || undefined,
          template: nameTemplate.value.trim() || undefined,
          nfo: nfo.value || undefined,
          plot: plot.value.trim() || undefined,
          year: year.value || undefined,
          cover: cover.value.trim() || undefined,
          author: author.value.trim() || undefined,
        }
      : undefined,
  }));

  await submitList(downloadList);
}

/** 本次提交中失败的项：保留原始参数，便于只重试失败项 */
interface SubmitFailure {
  url: string;
  error: string;
  item: DownloadTaskOptions & { url: string };
}

const submitFailures = ref<SubmitFailure[]>([]);

/**
 * 提交一批任务。
 *
 * 服务端会返回逐项结果：全部成功则关闭弹窗；存在失败项时保留弹窗并展示失败明细，
 * 用户可以只重试失败项，而不必整批重来。
 */
async function submitList(list: Array<DownloadTaskOptions & { url: string }>) {
  submitting.value = true;
  // 仅回滚本次新插入的乐观任务，避免误删已存在任务
  const optimisticUrls: string[] = [];
  try {
    // 乐观更新：立即在列表中展示新任务（此前 updateTask 会忽略不存在的 url）
    list.forEach(item => {
      if (!/\.html?$/.test(item.url)) {
        if (!tasksStore.tasks[item.url]) {
          optimisticUrls.push(item.url);
        }
        tasksStore.updateTask(item.url, {
          url: item.url,
          filename: item.filename,
          status: 'pending',
          progress: 0,
          speed: 0,
          remainingTime: 0,
          size: 0,
          dlOptions: item,
        });
      }
    });

    const result = await startDownload(list);
    if (!Array.isArray(result.results)) {
      // 网络错误/鉴权失败没有逐项结果：回滚乐观任务并保留弹窗，不能当成功关闭
      if (optimisticUrls.length) tasksStore.deleteTasks(optimisticUrls);
      toast({ text: result.message || t('toast.downloadFailed'), type: 'error' });
      return;
    }
    // 部分成功项也会带 error（该提交项下部分任务未启动），同样视为失败需要展示与重试
    const failed = result.results.filter(item => !item.ok || Boolean(item.error));
    submitFailures.value = failed
      .map(entry => ({
        url: entry.url,
        error: entry.error || t('error.unknownError'),
        item: list.find(item => item.url === entry.url),
      }))
      .filter((item): item is SubmitFailure => Boolean(item.item));

    // 失败项的乐观任务必须撤回，否则列表里会留下永远 pending 的假任务
    if (submitFailures.value.length && optimisticUrls.length) {
      const failedUrls = new Set(submitFailures.value.map(item => item.url));
      tasksStore.deleteTasks(optimisticUrls.filter(url => failedUrls.has(url)));
    }

    if (!submitFailures.value.length) {
      toast({ text: result.message || t('toast.downloadStarted'), type: result.code ? 'error' : 'success' });
      close();
      return;
    }

    toast({ text: result.message || t('toast.downloadFailed'), type: 'error' });
  } catch (error) {
    if (optimisticUrls.length) tasksStore.deleteTasks(optimisticUrls);
    console.error('批量下载失败:', error);
    toast({ text: `${t('toast.downloadFailed')}: ${error instanceof Error ? error.message : t('error.unknownError')}`, type: 'error' });
  } finally {
    submitting.value = false;
  }
}

/** 只重试上次失败的项 */
async function handleRetryFailed() {
  const items = submitFailures.value.map(item => item.item);
  if (!items.length) return;
  await submitList(items);
}

useModalClose(
  () => props.visible,
  close,
  panelRef,
);

// 暴露方法供外部调用（用于自动开始下载）
defineExpose({
  handleSubmit,
});
</script>

<style scoped>
.dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.input-surface {
  padding: 14px 16px;
  background-color: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 14px;
}

.sub-card {
  padding: 12px 14px;
  background-color: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
}

/* 内边距由头/主体/页脚各自承担，panel 本身不再留白 */
.modal-panel {
  padding-bottom: 0;
}

/* URL 抓取：用琥珀色强调，但不引入硬编码浅色底，保证暗色可读 */
.extract-card {
  margin-bottom: 12px;
  border-color: color-mix(in srgb, var(--accent-amber) 34%, var(--line));
  background-color: color-mix(in srgb, var(--accent-amber) 8%, transparent);
}

.extract-icon {
  background-color: color-mix(in srgb, var(--accent-amber) 16%, transparent);
  color: var(--accent-amber);
}

/* 与 .field 同高，避免输入框与按钮在同行时错位 */
.extract-btn {
  flex: none;
  height: 2.375rem;
}

.extract-hint {
  display: flex;
  align-items: flex-start;
  gap: 0.25rem;
}

.extract-hint-icon {
  flex: none;
  margin-top: 0.15rem;
  font-size: 10px;
  color: var(--accent-amber);
}

.dialog-foot {
  /* 作为 flex 子项固定，不再 sticky：中间区域自己滚，页脚始终可见 */
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 12px;
  padding-bottom: 14px;
  background-color: var(--surface);
  border-top: 1px solid var(--line);
}

/* 提交失败明细：与页脚同层，失败项需要可见但不能挤掉表单 */
.submit-failures {
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.submit-failures-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.submit-failures-list {
  max-height: 132px;
  margin-top: 8px;
  overflow-y: auto;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink-2);
}

.submit-failures-list li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0;
}

.submit-failures-list code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-3);
}

.foot-hint {
  font-size: 12px;
  color: var(--ink-3);
}

.foot-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

@media (min-width: 640px) {
  .dialog-foot {
    margin-top: 20px;
    padding: 14px 24px 18px;
  }
}

@media (max-width: 640px) {
  .foot-hint {
    display: none;
  }

  .foot-actions {
    width: 100%;
  }

  .foot-actions .btn {
    flex: 1;
  }
}
</style>
