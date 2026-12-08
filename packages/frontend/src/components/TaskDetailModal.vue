<template>
  <div v-if="visible" class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-2 md:p-4"
    @click.self="close">
    <div class="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[98vh] overflow-hidden flex flex-col">
      <div class="flex justify-between items-center p-2 md:p-4 border-b">
        <h2 class="text-lg md:text-xl font-semibold">{{ $t('taskDetail.title') }}</h2>
        <button @click="close"
          class="text-gray-500 hover:text-gray-700 transition-colors p-1.5 md:p-2 rounded-lg hover:bg-gray-100 inline-flex items-center">
          <AppIcon icon="fa-times" />
        </button>
      </div>
      <div class="overflow-y-auto p-2 md:p-4 flex-1">
        <div v-if="task" class="flex flex-col w-full text-left space-y-2 md:space-y-3">
          <div class="flex items-start">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.name') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 break-words flex-1 text-sm md:text-base">{{ task.filename ||
              task.localVideo || '-' }}</span>
          </div>
          <div class="flex items-center">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.status') }}:</label>
            <span :class="getStatusClass(task.status)" class="ml-1 md:ml-2 text-xs md:text-sm">{{
              getStatusText(task.status) }}</span>
          </div>
          <div class="flex items-center">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.progress') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ task.progress || 0 }}%</span>
          </div>
          <div class="flex items-center" v-if="task.threadNum">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.threadNum') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ task.threadNum }}</span>
          </div>
          <div class="flex items-center">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.avgSpeed') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ task.avgSpeedDesc || '-' }}/s</span>
          </div>
          <div class="flex items-center" v-if="task.tsCount">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.segments') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">
              <span class="text-green-600">{{ task.tsSuccess || 0 }}</span> /
              <span class="text-red-500">{{ task.tsFailed || 0 }}</span> /
              {{ task.tsCount }}
            </span>
          </div>
          <div class="flex items-center">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.size') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">
              {{ formatSize(task.downloadedSize || 0) }}
              <!-- <span v-if="task.size"> / {{ formatSize(task.size) }}</span> -->
            </span>
          </div>
          <div class="flex items-center" v-if="(task as any).duration">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.duration') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ formatTimeCost((task as any).duration *
              1000) }}</span>
          </div>
          <div class="flex items-center" v-if="task.startTime">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.startTime') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ new Date(task.startTime).toLocaleString()
            }}</span>
          </div>
          <div class="flex items-center" v-if="task.endTime && task.status !== 'resume'">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.endTime') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ new Date(task.endTime).toLocaleString()
            }}</span>
          </div>
          <div class="flex items-center" v-if="task.status === 'resume' && task.remainingTime">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.remainingTime') }}:</label>
            <span class="ml-1 md:ml-2 text-gray-800 text-sm md:text-base">{{ formatTimeCost(task.remainingTime)
            }}</span>
          </div>
          <div class="flex items-start">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.downloadUrl') }}:</label>
            <div class="ml-1 md:ml-2 flex-1 flex items-center gap-1 md:gap-2">
              <div class="flex-1 p-1.5 md:p-2 bg-gray-50 rounded border text-xs md:text-sm text-gray-700 break-all">
                {{ task.url }}
              </div>
              <button @click="copy(task.url)"
                class="px-2 py-1.5 md:px-3 md:py-2 bg-blue-500 hover:bg-blue-600 text-white rounded transition-colors flex-shrink-0 text-sm inline-flex items-center"
                :title="$t('taskDetail.copy')">
                <AppIcon icon="fa-copy" />
              </button>
            </div>
          </div>
          <div class="flex items-start" v-if="task.localVideo || task.options?.saveDir">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.saveLocation') }}:</label>
            <div class="ml-1 md:ml-2 flex-1 flex items-center gap-1 md:gap-2">
              <div class="flex-1 p-1.5 md:p-2 bg-gray-50 rounded border text-xs md:text-sm text-gray-700 break-all">
                {{ task.localVideo || task.options?.saveDir || '-' }}
              </div>
              <button v-if="task.localVideo || task.options?.saveDir"
                @click="copy(task.localVideo || task.options?.saveDir || '')"
                class="px-2 py-1.5 md:px-3 md:py-2 bg-blue-500 hover:bg-blue-600 text-white rounded transition-colors flex-shrink-0 text-sm inline-flex items-center"
                :title="$t('taskDetail.copy')">
                <AppIcon icon="fa-copy" />
              </button>
            </div>
          </div>
          <div class="flex items-start" v-if="task.cacheDir">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.cacheDir') }}:</label>
            <div class="ml-1 md:ml-2 flex-1 flex items-center gap-1 md:gap-2">
              <div class="flex-1 p-1.5 md:p-2 bg-gray-50 rounded border text-xs md:text-sm text-gray-700 break-all">
                {{ task.cacheDir }}
              </div>
              <button @click="copy(task.cacheDir || '')"
                class="px-2 py-1.5 md:px-3 md:py-2 bg-blue-500 hover:bg-blue-600 text-white rounded transition-colors flex-shrink-0 text-sm inline-flex items-center"
                :title="$t('taskDetail.copy')">
                <AppIcon icon="fa-copy" />
              </button>
              <button v-if="isNativeApp"
                @click="openFolder(task.cacheDir || '')"
                class="px-2 py-1.5 md:px-3 md:py-2 bg-green-500 hover:bg-green-600 text-white rounded transition-colors flex-shrink-0 text-sm inline-flex items-center"
                :title="$t('taskDetail.openFolder')">
                <AppIcon icon="fa-folder-open" />
              </button>
            </div>
          </div>
          <div class="flex items-start" v-if="task.errmsg">
            <label class="font-bold text-right inline-block text-sm md:text-base"
              style="min-width: 80px; max-width: 80px;">{{ $t('taskDetail.relatedInfo') }}:</label>
            <span class="ml-1 md:ml-2 text-red-600 break-words flex-1 text-sm md:text-base">{{ task.errmsg }}</span>
          </div>
        </div>
      </div>
      <div class="flex justify-end gap-2 p-2 md:p-4 border-t">
        <button @click="close"
          class="px-3 py-1.5 md:px-4 md:py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm md:text-base">
          {{ $t('taskDetail.close') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { DownloadTask } from '@/types/task';
import { formatSize, formatTimeCost } from '@/utils/format';
import { toast } from '@/utils/toast';
import { copyToClipboard } from '@/utils/clipboard';
import { useOpenFolder } from '@/composables/useOpenFolder';

const { t } = useI18n();
const { openFolder, isNativeApp } = useOpenFolder();

defineProps<{
  visible: boolean;
  task: DownloadTask | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

function close() {
  emit('close');
}

function getStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    resume: t('download.status.resume'),
    pending: t('download.status.pending'),
    pause: t('download.status.pause'),
    error: t('download.status.error'),
    done: t('download.status.done'),
  };
  return statusMap[status] || status;
}

function getStatusClass(status: string): string {
  const classMap: Record<string, string> = {
    resume: 'px-2 py-1 bg-green-100 text-green-800 rounded text-sm inline-block',
    pending: 'px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-sm inline-block',
    pause: 'px-2 py-1 bg-gray-100 text-gray-800 rounded text-sm inline-block',
    error: 'px-2 py-1 bg-red-100 text-red-600 rounded text-sm inline-block',
    done: 'px-2 py-1 bg-blue-100 text-blue-800 rounded text-sm inline-block',
  };
  return classMap[status] || 'px-2 py-1 bg-gray-100 text-gray-800 rounded text-sm inline-block';
}

function copy(text: string) {
  return copyToClipboard(text)
    .then(() => toast({ text: t('toast.copySuccess'), type: 'success' }))
    .catch(error => {
      console.error('复制失败:', error);
      toast({ text: t('toast.copyFailed'), type: 'error' });
    });
}
</script>
