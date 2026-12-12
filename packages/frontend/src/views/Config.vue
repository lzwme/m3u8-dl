<template>
  <Layout @new-download="() => { }">
    <PageHeader :title="$t('config.title')" :description="$t('config.subtitle')" />
    <div class="space-y-6">
        <div class="card p-6 mb-6">
          <h2 class="text-base font-semibold mb-6">{{ $t('config.downloadSettings') }}</h2>
          <form @submit.prevent="handleUpdateConfig" class="space-y-6">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label class="field-label">{{ $t('config.threadNum') }}</label>
                <input v-model.number="configStore.config.threadNum" type="number" min="0" max="16"
                  class="field" :placeholder="$t('config.threadNumPlaceholder')" />
                <p class="field-hint">
                  {{ $t('config.threadNumHint') }}
                </p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.maxDownloads') }}</label>
                <input v-model.number="configStore.config.maxDownloads" type="number" min="1" max="10"
                  class="field" :placeholder="$t('config.maxDownloadsPlaceholder')" />
                <p class="field-hint">{{ $t('config.maxDownloadsHint') }}</p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.maxFailedRatio') }}</label>
                <input v-model.number="configStore.config.maxFailedRatio" type="number" min="0" max="1" step="0.05"
                  class="field" :placeholder="$t('config.maxFailedRatioPlaceholder')" />
                <p class="field-hint">{{ $t('config.maxFailedRatioHint') }}</p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.maxSpeed') }}</label>
                <input v-model.number="maxSpeedKB" type="number" min="0" step="128"
                  class="field" :placeholder="$t('config.maxSpeedPlaceholder')" />
                <p class="field-hint">{{ $t('config.maxSpeedHint') }}</p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.downloadBackend') }}</label>
                <select v-model="configStore.config.downloadBackend" class="field">
                  <option value="builtin">{{ $t('config.downloadBackendBuiltin') }}</option>
                  <option value="aria2">{{ $t('config.downloadBackendAria2') }}</option>
                </select>
                <p class="field-hint">{{ $t('config.downloadBackendHint') }}</p>
              </div>

              <template v-if="configStore.config.downloadBackend === 'aria2'">
                <div>
                  <label class="field-label">{{ $t('config.aria2RpcUrl') }}</label>
                  <input v-model="configStore.config.aria2RpcUrl" type="url" class="field font-mono text-xs"
                    :placeholder="$t('config.aria2RpcUrlPlaceholder')" />
                  <p class="field-hint">{{ $t('config.aria2RpcUrlHint') }}</p>
                </div>
                <div>
                  <label class="field-label">{{ $t('config.aria2Secret') }}</label>
                  <input v-model="configStore.config.aria2Secret" type="password" class="field font-mono text-xs"
                    :placeholder="$t('config.aria2SecretPlaceholder')" />
                </div>
              </template>

              <div>
                <label class="field-label">{{ $t('config.ytDlpPath') }}</label>
                <input v-model="configStore.config.ytDlpPath" type="text" class="field font-mono text-xs"
                  :placeholder="$t('config.ytDlpPathPlaceholder')" />
                <p class="field-hint">
                  {{ $t('config.ytDlpPathHint') }}
                  <span :class="ytDlpStatus.available ? 'text-status-active' : 'text-status-pending'">
                    {{ ytDlpStatus.available ? $t('config.ytDlpAvailable', { version: ytDlpStatus.version }) : $t('config.ytDlpMissing') }}
                  </span>
                </p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.saveDir') }}</label>
                <div class="flex">
                  <input v-model="configStore.config.saveDir" type="text"
                    class="field" :placeholder="$t('config.saveDirPlaceholder')" />
                </div>
                <p class="field-hint">{{ $t('config.saveDirHint') }}</p>
              </div>

              <!-- 全局默认请求头 -->
              <div class="md:col-span-2">
                <div class="flex items-center justify-between mb-1">
                  <label class="field-label">{{ $t('config.defaultHeaders') }}</label>
                  <select @change="applyQuickHeader($event)" class="field field-sm" style="width: auto">
                    <option value="">{{ $t('newDownload.quickTemplate') }}</option>
                    <option v-for="template in quickHeaders" :key="template.name" :value="template.value">
                      {{ template.name }}
                    </option>
                  </select>
                </div>
                <textarea v-model="configStore.config.headers" rows="3"
                  class="field font-mono text-xs"
                  :placeholder="$t('config.defaultHeadersPlaceholder')"></textarea>
                <p class="field-hint">{{ $t('config.defaultHeadersHint') }}</p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.delCache') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.delCache" type="checkbox"
                      />
                    <span class="ml-2 text-gray-700">{{ $t('config.delCacheLabel') }}</span>
                  </label>
                </div>
                <p class="field-hint">{{ $t('config.delCacheHint') }}</p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.convert') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.convert" type="checkbox"
                      />
                    <span class="ml-2 text-gray-700">{{ $t('config.convertLabel') }}</span>
                  </label>
                </div>
              </div>

              <div>
                <label class="field-label">{{ $t('config.showPreview') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.showPreview" type="checkbox"
                      />
                    <span class="ml-2 text-gray-700">{{ $t('config.showPreviewLabel') }}</span>
                  </label>
                </div>
              </div>

              <div>
                <label class="field-label">{{ $t('config.showLocalPlay') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.showLocalPlay" type="checkbox"
                      />
                    <span class="ml-2 text-gray-700">{{ $t('config.showLocalPlayLabel') }}</span>
                  </label>
                </div>
              </div>


              <!-- 代理模式选择 -->
              <div>
                <label class="field-label">{{ $t('config.proxyMode') }}</label>
                <select v-model="configStore.config.proxyMode"
                  class="field">
                  <option value="disabled">{{ $t('config.proxyModeDisabled') }}</option>
                  <option value="system">{{ $t('config.proxyModeSystem') }}</option>
                  <option value="custom">{{ $t('config.proxyModeCustom') }}</option>
                </select>
                <p class="field-hint">{{ $t('config.proxyModeHint') }}</p>
              </div>

              <!-- 仅在选择自定义代理时显示代理URL输入框 -->
              <div v-if="configStore.config.proxyMode === 'custom'">
                <label class="field-label">{{ $t('config.proxyUrl') }}</label>
                <input v-model="configStore.config.proxyUrl" type="text"
                  class="field" :placeholder="$t('config.proxyUrlPlaceholder')" />
                <p class="field-hint">{{ $t('config.proxyUrlHint') }}</p>
              </div>

              <!-- 仅在非禁用代理模式时显示 NO_PROXY 输入框 -->
              <div v-if="configStore.config.proxyMode !== 'disabled'">
                <label class="field-label">{{ $t('config.noProxy') }}</label>
                <input v-model="configStore.config.noProxy" type="text"
                  class="field" :placeholder="$t('config.noProxyPlaceholder')" />
                <p class="field-hint">{{ $t('config.noProxyHint') }}</p>
              </div>

            </div>

            <div class="flex justify-end gap-2">
              <button type="submit" class="btn btn-primary">
                {{ $t('config.save') }}
              </button>
            </div>
          </form>
        </div>

        <!-- 磁盘与分片缓存治理 -->
        <div class="card p-6">
          <div class="flex items-center justify-between gap-4 mb-2">
            <h2 class="text-base font-semibold">{{ $t('config.storage.title') }}</h2>
            <button type="button" class="text-sm text-blue-500 hover:underline shrink-0"
              :disabled="storageLoading || cacheCleaning" @click="loadStorage">
              {{ storageLoading ? $t('config.storage.refreshing') : $t('config.storage.refresh') }}
            </button>
          </div>
          <p class="text-sm text-gray-600 mb-6">{{ $t('config.storage.desc') }}</p>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('config.storage.cacheSize') }}</div>
              <div class="text-lg font-semibold tnum">{{ formatSize(storageUsage?.cacheSize || 0) }}</div>
              <div class="text-xs text-hint mt-1">
                {{ $t('config.storage.directories', { count: storageUsage?.cacheDirectoryCount || 0 }) }}
              </div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('config.storage.protectedSize') }}</div>
              <div class="text-lg font-semibold tnum">{{ formatSize(storageUsage?.protectedSize || 0) }}</div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('config.storage.cleanableSize') }}</div>
              <div class="text-lg font-semibold tnum">{{ formatSize(storageUsage?.cleanableSize || 0) }}</div>
              <div class="text-xs text-hint mt-1">
                {{ $t('config.storage.directories', { count: storageUsage?.cleanableDirectoryCount || 0 }) }}
              </div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('config.storage.diskFree') }}</div>
              <div class="text-lg font-semibold tnum">{{ formatSize(storageUsage?.diskFree || 0) }}</div>
              <div class="text-xs text-hint mt-1">
                {{ $t('config.storage.diskTotal', { size: formatSize(storageUsage?.diskTotal || 0) }) }}
              </div>
            </div>
          </div>

          <form @submit.prevent="handleUpdateStorageConfig" class="flex flex-col md:flex-row md:items-end gap-4">
            <div class="flex-1">
              <label class="field-label">{{ $t('config.storage.retentionDays') }}</label>
              <input v-model.number="configStore.config.cacheRetentionDays" type="number" min="0" max="3650" step="1"
                class="field" />
              <p class="field-hint">{{ $t('config.storage.retentionHint') }}</p>
            </div>
            <div class="flex gap-2 shrink-0">
              <button type="submit" class="btn btn-secondary" :disabled="cacheCleaning">
                {{ $t('config.storage.save') }}
              </button>
              <button type="button" class="btn btn-danger-solid" :disabled="cacheCleaning || storageLoading"
                @click="requestCacheCleanup">
                {{ cacheCleaning ? $t('config.storage.cleaning') : $t('config.storage.cleanup') }}
              </button>
            </div>
          </form>
        </div>

        <!-- 任务终态通知 -->
        <div class="card p-6">
          <h2 class="text-base font-semibold mb-2">{{ $t('config.notification.title') }}</h2>
          <p class="text-sm text-gray-600 mb-6">{{ $t('config.notification.desc') }}</p>
          <form @submit.prevent="handleUpdateConfig" class="space-y-6">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label class="field-label">{{ $t('config.notification.channel') }}</label>
                <select v-model="configStore.config.notifyType" class="field">
                  <option value="">{{ $t('config.notification.disabled') }}</option>
                  <option value="webhook">Webhook</option>
                  <option value="bark">Bark</option>
                  <option value="telegram">Telegram</option>
                </select>
              </div>
              <div v-if="configStore.config.notifyType">
                <label class="field-label">{{ $t('config.notification.events') }}</label>
                <select v-model="configStore.config.notifyEvents" class="field">
                  <option value="all">{{ $t('config.notification.eventsAll') }}</option>
                  <option value="success">{{ $t('config.notification.eventsSuccess') }}</option>
                  <option value="error">{{ $t('config.notification.eventsError') }}</option>
                </select>
              </div>
              <div v-if="configStore.config.notifyType === 'webhook'" class="md:col-span-2">
                <label class="field-label">{{ $t('config.notification.webhookUrl') }}</label>
                <input v-model="configStore.config.notifyWebhookUrl" type="url" class="field font-mono text-xs"
                  :placeholder="$t('config.notification.webhookPlaceholder')" />
                <p class="field-hint">{{ $t('config.notification.webhookHint') }}</p>
              </div>
              <div v-if="configStore.config.notifyType === 'bark'" class="md:col-span-2">
                <label class="field-label">{{ $t('config.notification.barkUrl') }}</label>
                <input v-model="configStore.config.notifyBarkUrl" type="url" class="field font-mono text-xs"
                  :placeholder="$t('config.notification.barkPlaceholder')" />
                <p class="field-hint">{{ $t('config.notification.barkHint') }}</p>
              </div>
              <template v-if="configStore.config.notifyType === 'telegram'">
                <div>
                  <label class="field-label">{{ $t('config.notification.telegramToken') }}</label>
                  <input v-model="configStore.config.notifyTelegramToken" type="password" class="field font-mono text-xs"
                    :placeholder="$t('config.notification.telegramTokenPlaceholder')" />
                </div>
                <div>
                  <label class="field-label">{{ $t('config.notification.telegramChatId') }}</label>
                  <input v-model="configStore.config.notifyTelegramChatId" type="text" class="field font-mono text-xs"
                    :placeholder="$t('config.notification.telegramChatIdPlaceholder')" />
                </div>
              </template>
            </div>
            <div class="flex justify-end gap-2">
              <button v-if="configStore.config.notifyType" type="button" class="btn btn-secondary"
                :disabled="testingNotification" @click="handleTestNotification">
                {{ testingNotification ? $t('config.notification.testing') : $t('config.notification.test') }}
              </button>
              <button type="submit" class="btn btn-primary">{{ $t('config.save') }}</button>
            </div>
          </form>
        </div>

        <!-- ffmpeg 按需安装 -->
        <div class="card p-6">
          <div class="flex items-center justify-between gap-4 mb-4">
            <div class="flex items-center gap-3 min-w-0">
              <h2 class="text-base font-semibold shrink-0">{{ $t('config.ffmpeg.title') }}</h2>
              <span class="badge shrink-0" :class="ffmpegStore.status.available ? 'badge-active' : 'badge-warning'">
                {{ statusBadgeLabel }}
              </span>
            </div>
            <button type="button" class="text-sm text-blue-500 hover:underline shrink-0"
              :disabled="ffmpegStore.checking" @click="loadFfmpegStatus">
              {{ ffmpegStore.checking ? $t('config.ffmpeg.detecting') : $t('config.ffmpeg.refresh') }}
            </button>
          </div>

          <p class="text-sm text-gray-600 mb-4">{{ $t('config.ffmpeg.desc') }}</p>

          <div class="space-y-1.5 text-sm mb-4">
            <div>
              <span class="text-hint">{{ $t('config.ffmpeg.statusSource') }}：</span>
              <span>{{ statusSourceLabel }}</span>
            </div>
            <div v-if="ffmpegStore.status.path" class="break-all">
              <span class="text-hint">{{ $t('config.ffmpeg.path') }}：</span>
              <span class="font-mono">{{ ffmpegStore.status.path }}</span>
            </div>
            <div>
              <span class="text-hint">{{ $t('config.ffmpeg.version') }}：</span>
              <span class="font-mono">{{ ffmpegStore.status.version || '-' }}</span>
              <button type="button" class="ml-2 text-blue-500 hover:underline disabled:opacity-60"
                :disabled="ffmpegStore.checkingLatest" @click="checkFfmpegLatest">
                {{ ffmpegStore.checkingLatest ? $t('config.ffmpeg.checkingLatest') : $t('config.ffmpeg.checkUpdate') }}
              </button>
              <span v-if="updateHint" class="ml-2" :class="updateHintClass">{{ updateHint }}</span>
            </div>
          </div>

          <div v-if="primaryAction || ffmpegStore.downloading" class="flex flex-wrap items-center gap-3">
            <button v-if="primaryAction" type="button"
              class="btn btn-primary"
              :disabled="ffmpegStore.downloading" @click="startFfmpegDownload(hasUpdate)">
              {{ primaryActionLabel }}
            </button>
            <button v-if="ffmpegStore.downloading" type="button"
              class="btn btn-secondary" @click="cancelFfmpegDownload">
              {{ $t('config.ffmpeg.cancel') }}
            </button>
          </div>

          <div v-if="ffmpegStore.progress && ffmpegStore.progress.status !== 'error'" class="mt-4">
            <div class="flex justify-between text-xs text-gray-600 mb-1">
              <span>{{ progressLabel }}</span>
              <span>{{ ffmpegStore.progress.percent >= 0 ? `${ffmpegStore.progress.percent}%` : '' }}</span>
            </div>
            <div class="w-full progress-track">
              <div
                class="progress-fill is-active"
                :style="{ transform: `scaleX(${Math.max(0, Math.min(100, ffmpegStore.progress.percent)) / 100})` }"
              ></div>
            </div>
          </div>

          <div v-if="ffmpegStore.progress?.status === 'error'" class="mt-4 text-sm text-status-error">
            <span class="break-all">{{ ffmpegStore.progress.message || $t('config.ffmpeg.downloadFailedShort') }}</span>
            <button type="button" class="ml-2 text-blue-500 hover:underline" @click="startFfmpegDownload(false)">
              {{ $t('config.ffmpeg.retry') }}
            </button>
          </div>

          <details class="mt-4 border-t border-gray-100 pt-4">
            <summary class="cursor-pointer text-sm text-gray-600 select-none">{{ $t('config.ffmpeg.advanced') }}</summary>
            <div class="mt-3 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="field-label">{{ $t('config.ffmpeg.source') }}</label>
                <select v-model="sourceId" class="field">
                  <option v-for="source in ffmpegStore.sources" :key="source.id" :value="source.id">
                    {{ source.label }}
                  </option>
                </select>
              </div>

              <div>
                <label class="field-label">{{ $t('config.ffmpeg.customPrefix') }}</label>
                <input v-model="configStore.config.ffmpegMirrorPrefix" type="text" @change="refreshFfmpegSources"
                  class="field font-mono text-xs"
                  :placeholder="$t('config.ffmpeg.customPrefixPlaceholder')" />
                <p v-if="customPrefixPreview" class="mt-1 text-xs text-green-600 break-all">
                  {{ $t('config.ffmpeg.customPrefixPreview', { url: customPrefixPreview }) }}
                </p>
                <p v-else class="mt-1 text-xs text-hint">{{ $t('config.ffmpeg.customPrefixHint') }}</p>
              </div>

              <div>
                <label class="field-label">{{ $t('config.ffmpeg.customUrl') }}</label>
                <input v-model="customUrl" type="text"
                  class="field font-mono text-xs"
                  :placeholder="$t('config.ffmpeg.customUrlPlaceholder')" />
                <p class="mt-1 text-xs text-hint">{{ $t('config.ffmpeg.downloadHint') }}</p>
              </div>
            </div>

            <div v-if="ffmpegStore.status.available" class="mt-3">
              <button type="button" class="btn btn-secondary"
                :disabled="ffmpegStore.downloading" @click="requestManagedInstall">
                {{ ffmpegStore.status.source === 'managed' ? $t('config.ffmpeg.reinstallManaged') : $t('config.ffmpeg.installManaged') }}
              </button>
            </div>
          </details>

          <details class="mt-4 border-t border-gray-100 pt-4">
            <summary class="cursor-pointer text-sm text-gray-600 select-none">{{ $t('config.ffmpeg.useExisting') }}</summary>
            <div class="mt-3">
              <p v-if="detectedSystemPath" class="text-sm text-hint mb-2 break-all">
                {{ $t('config.ffmpeg.detectedSystem', { path: detectedSystemPath }) }}
                <button type="button" class="ml-1 text-blue-500 hover:underline" @click="fillDetectedPath">
                  {{ $t('config.ffmpeg.fill') }}
                </button>
              </p>
              <div class="flex gap-2">
                <input v-model="manualPath" type="text" class="field flex-1"
                  :placeholder="manualPathPlaceholder" />
                <button type="button" class="btn btn-secondary"
                  :disabled="ffmpegStore.checking || !manualPath.trim()" @click="checkManualPath">
                  {{ $t('config.ffmpeg.detectSave') }}
                </button>
              </div>
              <p class="field-hint">{{ $t('config.ffmpeg.pathHint') }}</p>
            </div>
          </details>
        </div>

        <div class="card p-6">
          <h2 class="text-base font-semibold mb-6">{{ $t('config.localConfig') }}</h2>
          <form @submit.prevent="handleUpdateLocalConfig" class="space-y-6">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label class="field-label">{{ $t('config.token') }}</label>
                <div class="flex">
                  <input v-model="token" type="password" maxlength="256"
                    class="field" :placeholder="$t('config.tokenPlaceholder')" />
                </div>
                <p class="field-hint">{{ $t('config.tokenHint') }}</p>
              </div>
            </div>

            <div class="flex justify-end gap-2">
              <button type="submit" class="btn btn-primary">
                {{ $t('config.save') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    <ConfirmDialog
      :visible="showFfmpegInstallConfirm"
      :title="installConfirmTitle"
      :message="installConfirmMessage"
      @close="showFfmpegInstallConfirm = false"
      @confirm="confirmManagedInstall"
    />
    <ConfirmDialog
      :visible="showCacheCleanupConfirm"
      danger
      :title="$t('config.storage.cleanupConfirmTitle')"
      :message="cacheCleanupConfirmMessage"
      @close="showCacheCleanupConfirm = false"
      @confirm="handleCacheCleanup"
    />
  </Layout>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { CacheCleanupResult, StorageUsage, YtDlpStatus } from '@lzwme/m3u8-dl/contract';
import Layout from '@/components/Layout.vue';
import PageHeader from '@/components/PageHeader.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { useConfigStore } from '@/stores/config';
import { useFfmpegStore } from '@/stores/ffmpeg';
import { useWebSocket } from '@/composables/useWebSocket';
import { formatSize } from '@/utils/format';
import { getHeaderTemplates, readHeaderTemplateValue } from '@/utils/headers';
import { get, post } from '@/utils/request';
import { toast } from '@/utils/toast';

const { t } = useI18n();

const configStore = useConfigStore();
const ffmpegStore = useFfmpegStore();
const token = ref(configStore.token || '');
const testingNotification = ref(false);
const ytDlpStatus = ref<YtDlpStatus>({ available: false, version: '', path: 'yt-dlp' });
const storageUsage = ref<StorageUsage | null>(null);
const storageLoading = ref(false);
const cacheCleaning = ref(false);
const showCacheCleanupConfirm = ref(false);

const { connect } = useWebSocket('');

const quickHeaders = computed(() => getHeaderTemplates(t));
const maxSpeedKB = computed({
  get: () => Math.round((Number(configStore.config.maxSpeed) || 0) / 1024),
  set: (value: number) => {
    configStore.config.maxSpeed = value > 0 ? Math.floor(value * 1024) : 0;
  },
});
const cacheCleanupConfirmMessage = computed(() =>
  t('config.storage.cleanupConfirm', {
    count: storageUsage.value?.cleanableDirectoryCount || 0,
    days: storageUsage.value?.retentionDays || 0,
    size: formatSize(storageUsage.value?.cleanableSize || 0),
  })
);

const manualPath = ref('');
const sourceId = ref('gh-proxy');
const customUrl = ref('');
const sourceInitialized = ref(false);
const showFfmpegInstallConfirm = ref(false);
const latestVersion = computed(() => ffmpegStore.latestRelease.replace(/^b/, ''));
/** 版本比较：a 比 b 新返回 1，相同返回 0，更旧返回 -1；无法比较返回 null */
function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const left = (a.match(/\d+/g) || []).map(Number);
  const right = (b.match(/\d+/g) || []).map(Number);
  if (!left.length || !right.length) return null;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}
const versionCompare = computed(() => compareVersions(latestVersion.value, ffmpegStore.status.version));
const customPrefixPreview = computed(() => ffmpegStore.sources.find(source => source.id === 'custom-prefix')?.url || '');
const statusBadgeLabel = computed(() =>
  ffmpegStore.status.available
    ? `${t('config.ffmpeg.statusAvailable')} · ${ffmpegStore.status.version}`
    : t('config.ffmpeg.statusMissing')
);
const statusSourceLabel = computed(() => {
  const keyMap = {
    configured: 'sourceConfigured',
    managed: 'sourceManaged',
    system: 'sourceSystem',
    none: 'sourceNone',
  };
  return t(`config.ffmpeg.${keyMap[ffmpegStore.status.source] || 'sourceNone'}`);
});
const detectedSystemPath = computed(() => (ffmpegStore.status.source === 'system' ? ffmpegStore.status.path : ''));
// 探测到系统 PATH 中的 ffmpeg 时，直接把其路径作为手动输入框的 placeholder
const manualPathPlaceholder = computed(() => detectedSystemPath.value || t('config.ffmpeg.pathPlaceholder'));
const primaryAction = computed(() => !ffmpegStore.status.available || hasUpdate.value);
const primaryActionLabel = computed(() => {
  if (ffmpegStore.downloading) return t('config.ffmpeg.downloading');
  if (hasUpdate.value) return t('config.ffmpeg.downloadNewVersion', { version: latestVersion.value });
  return t('config.ffmpeg.download');
});

const hasUpdate = computed(() => versionCompare.value === 1);
const updateHint = computed(() => {
  if (ffmpegStore.latestCheckState === 'failed') return t('config.ffmpeg.checkFailed');
  if (versionCompare.value === null) return t('config.ffmpeg.noLocalVersion');
  if (versionCompare.value === 1) return t('config.ffmpeg.updateAvailable', { version: latestVersion.value });
  if (versionCompare.value === -1) return t('config.ffmpeg.localNewer', { version: ffmpegStore.status.version });
  return t('config.ffmpeg.upToDate');
});
const updateHintClass = computed(() => {
  if (ffmpegStore.latestCheckState === 'failed') return 'text-status-error';
  if (versionCompare.value === null) return 'text-hint';
  return hasUpdate.value ? 'text-status-pending' : 'text-status-active';
});
const installConfirmTitle = computed(() =>
  ffmpegStore.status.source === 'managed' ? t('config.ffmpeg.reinstallManaged') : t('config.ffmpeg.installManaged')
);
const shouldConfirmManagedInstall = computed(() => {
  if (!ffmpegStore.status.available) return false;
  if (ffmpegStore.status.source !== 'managed') return true;
  return versionCompare.value !== 1;
});
const installConfirmMessage = computed(() => {
  if (ffmpegStore.status.source !== 'managed') return t('config.ffmpeg.installManagedConfirm');
  if (versionCompare.value === -1) return t('config.ffmpeg.reinstallDowngradeConfirm', { version: latestVersion.value });
  if (versionCompare.value === 0 && ffmpegStore.latestCheckState === 'ok') {
    return t('config.ffmpeg.reinstallSameVersionConfirm', { version: latestVersion.value });
  }
  return t('config.ffmpeg.reinstallConfirm');
});
const progressLabel = computed(() => {
  const status = ffmpegStore.progress?.status;
  if (status === 'decompressing') return t('config.ffmpeg.decompressing');
  if (status === 'done') return t('config.ffmpeg.downloadSuccess');
  if (status === 'error') return t('config.ffmpeg.downloadFailedShort');
  return t('config.ffmpeg.downloading');
});

async function loadYtDlpStatus() {
  const result = await get<YtDlpStatus>('/api/ytdlp/status');
  if (result.code === 0 && result.data) ytDlpStatus.value = result.data;
}

async function loadStorage() {
  if (storageLoading.value) return false;
  storageLoading.value = true;
  try {
    const result = await get<StorageUsage>('/api/storage');
    if (result.code === 0 && result.data) {
      storageUsage.value = result.data;
      return true;
    }
    toast({ text: result.message || t('config.storage.loadFailed'), type: 'error' });
    return false;
  } finally {
    storageLoading.value = false;
  }
}

async function handleUpdateStorageConfig() {
  const result = await handleUpdateConfig();
  if (result?.code === 0) await loadStorage();
}

async function requestCacheCleanup() {
  if (Number(configStore.config.cacheRetentionDays) <= 0) {
    toast({ text: t('config.storage.cleanupDisabled'), type: 'error' });
    return;
  }

  cacheCleaning.value = true;
  try {
    // 手动清理与界面统计必须使用同一份已保存策略
    const saved = await configStore.updateConfig();
    if (saved.code) {
      toast({ text: saved.message || t('config.saveFailed'), type: 'error' });
      return;
    }
    if (!(await loadStorage())) return;
    if (!storageUsage.value?.cleanableDirectoryCount) {
      toast({ text: t('config.storage.noCleanable'), type: 'success' });
      return;
    }
    showCacheCleanupConfirm.value = true;
  } finally {
    cacheCleaning.value = false;
  }
}

async function handleCacheCleanup() {
  cacheCleaning.value = true;
  try {
    const result = await post<CacheCleanupResult>('/api/storage/cleanup');
    if (result.data?.usage) storageUsage.value = result.data.usage;
    toast({
      text: result.message || t(result.code ? 'config.storage.cleanupFailed' : 'config.storage.cleanupSuccess'),
      type: result.code ? 'error' : 'success',
    });
  } finally {
    cacheCleaning.value = false;
  }
}

async function loadFfmpegStatus() {
  await ffmpegStore.loadStatus();
  // 输入框只回填用户显式配置的路径；系统 PATH 检测结果通过 placeholder / 「填入」展示
  manualPath.value = configStore.config.ffmpegPath || '';
}

function fillDetectedPath() {
  manualPath.value = detectedSystemPath.value;
}

async function checkManualPath() {
  const result = await ffmpegStore.checkPath(manualPath.value.trim());
  if (!result.ok) {
    toast({ text: result.message || t('config.ffmpeg.pathInvalid'), type: 'error' });
    return;
  }
  configStore.config.ffmpegPath = manualPath.value.trim();
  const saved = await configStore.updateConfig();
  if (saved.code) {
    toast({ text: saved.message || t('config.ffmpeg.pathInvalid'), type: 'error' });
    return;
  }
  void refreshFfmpegSources();
  toast({ text: t('config.ffmpeg.pathVerified'), type: 'success' });
}

async function checkFfmpegLatest() {
  await ffmpegStore.loadStatus();
  await ffmpegStore.checkLatest();
}

async function refreshFfmpegSources() {
  await ffmpegStore.loadSources();
}

function requestManagedInstall() {
  if (shouldConfirmManagedInstall.value) {
    showFfmpegInstallConfirm.value = true;
    return;
  }
  void startFfmpegDownload(false);
}

function confirmManagedInstall() {
  showFfmpegInstallConfirm.value = false;
  void startFfmpegDownload(false);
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
  void loadYtDlpStatus();
  void loadStorage();
  void ffmpegStore.loadSources().then(list => {
    if (!list.length) return;
    // 首次加载优先选第一个源（配置了自定义前缀时它就是 custom-prefix）
    if (!sourceInitialized.value) {
      sourceId.value = list[0].id;
      sourceInitialized.value = true;
    } else if (!list.some(item => item.id === sourceId.value)) {
      sourceId.value = list[0].id;
    }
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
  void loadYtDlpStatus();
  return result;
}

async function handleTestNotification() {
  testingNotification.value = true;
  try {
    const saved = await configStore.updateConfig();
    if (saved.code) {
      toast({ text: saved.message || t('config.saveFailed'), type: 'error' });
      return;
    }
    const result = await post('/api/notify/test');
    toast({
      text: result.message || t(result.code ? 'config.notification.testFailed' : 'config.notification.testSuccess'),
      type: result.code ? 'error' : 'success',
    });
  } finally {
    testingNotification.value = false;
  }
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
details > summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  font-size: 13px;
  color: var(--ink-3);
  list-style: none;
  cursor: pointer;
  user-select: none;
  transition: color 0.15s ease;
}

details > summary::-webkit-details-marker {
  display: none;
}

details > summary::before {
  content: '';
  width: 5px;
  height: 5px;
  margin-right: 2px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 0.2s var(--ease-soft);
}

details[open] > summary::before {
  transform: rotate(45deg);
}

details > summary:hover {
  color: var(--ink);
}
</style>
