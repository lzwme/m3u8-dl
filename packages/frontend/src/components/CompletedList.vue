<template>
  <div class="card overflow-hidden">
    <!-- 排序控制 -->
    <div class="toolbar">
      <div class="flex flex-wrap items-center gap-2 sm:gap-3">
        <div class="flex items-center gap-2 flex-shrink-0">
          <label class="text-xs text-gray-500 hidden sm:inline whitespace-nowrap">{{ $t('completedList.sortBy') }}</label>
          <select v-model="sortField" class="field field-sm" @change="handleSortChange">
            <option value="startTime">{{ $t('completedList.sortStartTime') }}</option>
            <option value="endTime">{{ $t('completedList.sortEndTime') }}</option>
            <option value="name">{{ $t('completedList.sortName') }}</option>
            <option value="size">{{ $t('completedList.sortSize') }}</option>
            <option value="saveDir">{{ $t('completedList.sortSaveDir') }}</option>
          </select>
        </div>
        <button
          class="btn btn-secondary btn-sm"
          @click="toggleSortOrder"
          :title="sortOrder === 'asc' ? $t('completedList.ascending') : $t('completedList.descending')"
        >
          <AppIcon :icon="sortOrder === 'asc' ? 'fa-sort-up' : 'fa-sort-down'" />
          <span class="hidden sm:inline">{{ sortOrder === 'asc' ? $t('completedList.ascending') : $t('completedList.descending') }}</span>
        </button>
        <button
          @click="toggleFavoriteFilter"
          class="btn btn-sm"
          :class="showFavoritesOnly ? 'btn-primary' : 'btn-secondary'"
          :title="$t('completedList.showFavorites')"
        >
          <AppIcon :icon="showFavoritesOnly ? 'fa-star' : 'far fa-star'" />
          <span class="hidden sm:inline">{{ $t('completedList.favorites') }}</span>
        </button>
      </div>
      <div class="flex items-center gap-3 flex-1 justify-end min-w-0">
        <span class="text-xs text-gray-500 whitespace-nowrap tnum hidden sm:inline">
          {{ $t('completedList.total', { count: completedTasks.length }) }}
        </span>
        <div class="search">
          <AppIcon icon="fa-search" class="search-icon" />
          <input
            type="text"
            v-model="searchInput"
            class="field search-input"
            :placeholder="$t('completedList.searchPlaceholder')"
            @input="handleSearch"
          />
        </div>
      </div>
    </div>

    <!-- 批量操作栏 -->
    <div v-if="selectedTasks.length > 0" class="bulk-bar">
      <span class="bulk-count">{{ $t('completedList.selected', { count: selectedTasks.length }) }}</span>
      <button @click="handleBatchDelete" class="btn btn-sm btn-danger-solid">
        <AppIcon icon="fa-trash" />{{ $t('completedList.deleteSelected') }}
      </button>
    </div>

    <!-- 表格头部 -->
    <div class="overflow-x-auto">
      <table class="w-full">
        <thead class="table-head">
          <tr>
            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12">
              <input
                type="checkbox"
                :checked="isAllSelected"
                :indeterminate="isIndeterminate"
                @change="toggleSelectAll"
              />
            </th>
            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              {{ $t('completedList.action') }}
            </th>
            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              {{ $t('completedList.taskName') }}
            </th>
            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              {{ $t('completedList.fileSize') }}
            </th>
            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              {{ $t('completedList.startTime') }}
            </th>
            <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              {{ $t('completedList.endTime') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-200">
          <tr
            v-for="task in paginatedTasks"
            :key="task.url"
            class="hover:bg-gray-50 transition-colors"
          >
            <td class="px-4 py-3 whitespace-nowrap">
              <input
                type="checkbox"
                :checked="selectedTasks.includes(task.url)"
                @change="toggleTaskSelection(task.url)"
              />
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-sm">
              <div class="flex items-center space-x-2">
                <button
                  v-if="task.localVideo"
                  @click="localPlay(task)"
                  class="btn btn-icon text-green-600"
                  :title="$t('completedList.play')"
                >
                  <AppIcon icon="fa-play-circle" />
                </button>
                <button
                  v-if="task.status === 'error'"
                  @click="emit('resume', task.url)"
                  class="btn btn-icon text-green-600"
                  :title="$t('taskItem.resume')"
                >
                  <AppIcon icon="fa-redo" />
                </button>
                <button
                  @click="toggleTaskFavorite(task.url)"
                  class="btn btn-icon"
                  :class="isTaskFavorite(task.url) ? 'text-yellow-500 hover:text-yellow-600' : 'text-gray-400 hover:text-yellow-500'"
                  :title="isTaskFavorite(task.url) ? $t('completedList.removeFavorite') : $t('completedList.addFavorite')"
                >
                  <AppIcon :icon="isTaskFavorite(task.url) ? 'fa-star' : 'far fa-star'" />
                </button>
                <button
                  @click="showTaskDetail(task)"
                  class="btn btn-icon text-blue-600"
                  :title="$t('completedList.viewDetail')"
                >
                  <AppIcon icon="fa-info-circle" />
                </button>
                <button
                  v-if="task.status === 'done' && !task.errmsg"
                  @click="showRenameDialog(task)"
                  class="btn btn-icon text-purple-600"
                  :title="$t('completedList.rename')"
                >
                  <AppIcon icon="fa-edit" />
                </button>
                <button
                  @click="deleteTask(task.url)"
                  class="btn btn-icon text-red-600"
                  :title="$t('completedList.delete')"
                >
                  <AppIcon icon="fa-trash" />
                </button>
              </div>
            </td>
            <td class="px-4 py-3">
              <div class="flex items-center">
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-medium text-gray-900 truncate max-w-[360px]" :title="task.showName">
                    {{ task.showName }}
                  </p>
                  <p class="text-xs text-gray-500 truncate max-w-[360px]" :title="task.url">
                    {{ task.url }}
                  </p>
                  <p v-if="task.status === 'error' && task.errmsg" class="text-xs text-red-600">{{ task.errmsg }}</p>
                  <span
                    v-if="(task.adFilter?.status === 'filtered' || task.adFilter?.status === 'manual') && task.adFilter.removedDuration > 0"
                    class="badge badge-success"
                    :title="$t('adFilter.title')"
                  >
                    {{ $t('task.adsBadge', { duration: task.adFilter.removedDuration }) }}
                  </span>
                  <ul v-if="taskWarnings(task).length" class="mt-1 space-y-0.5">
                    <li v-for="(warning, index) in taskWarnings(task)" :key="index" class="text-xs text-yellow-600 break-all">
                      <AppIcon icon="fa-exclamation-triangle" class="mr-1" />{{ warning }}
                    </li>
                  </ul>
                </div>
              </div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
              {{ formatSize(task.downloadedSize || task.size || 0) }}
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
              {{ formatDateTime(task.startTime) }}
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
              {{ formatDateTime(task.endTime) }}
            </td>
          </tr>
          <tr v-if="paginatedTasks.length === 0">
            <td colspan="6" class="px-4 py-8 text-center text-gray-500">
              <div class="flex flex-col items-center">
                <AppIcon icon="fa-inbox" class="text-4xl mb-2 text-gray-300" />
                <p>{{ $t('completedList.noCompletedTasks') }}</p>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 分页控件 -->
    <div
      v-if="sortedTasks.length > 0"
      class="pager"
    >
      <div class="flex items-center space-x-2">
        <label class="text-sm text-gray-600 whitespace-nowrap">{{ $t('completedList.pageSize') }}</label>
        <select
          v-model.number="pageSize"
          @change="handlePageSizeChange"
          class="field field-sm"
        >
          <option :value="10">10</option>
          <option :value="20">20</option>
          <option :value="50">50</option>
          <option :value="100">100</option>
        </select>
        <span class="text-sm text-gray-600 whitespace-nowrap">{{ $t('completedList.itemsPerPage') }}</span>
      </div>

      <div class="flex items-center space-x-2">
        <span class="text-sm text-gray-600 whitespace-nowrap">
          {{ $t('completedList.pageInfo', { current: currentPage, total: totalPages }) }}
        </span>
        <div class="flex items-center space-x-1">
          <button
            @click="goToFirstPage"
            :disabled="currentPage === 1"
            class="btn btn-secondary btn-sm"
            :title="$t('completedList.firstPage')"
          >
            <AppIcon icon="fa-angle-double-left" />
          </button>
          <button
            @click="goToPreviousPage"
            :disabled="currentPage === 1"
            class="btn btn-secondary btn-sm"
            :title="$t('completedList.previousPage')"
          >
            <AppIcon icon="fa-angle-left" />
          </button>
          <div class="flex items-center space-x-1">
            <input
              type="number"
              v-model="goToPageInput"
              @keyup.enter="handleGoToPageInput"
              :min="1"
              :max="totalPages"
              class="field field-sm text-center w-16"
              :placeholder="String(currentPage)"
            />
            <button
              @click="handleGoToPageInput"
              class="btn btn-primary btn-sm"
            >
              {{ $t('completedList.goToPage') }}
            </button>
          </div>
          <button
            @click="goToNextPage"
            :disabled="currentPage === totalPages"
            class="btn btn-secondary btn-sm"
            :title="$t('completedList.nextPage')"
          >
            <AppIcon icon="fa-angle-right" />
          </button>
          <button
            @click="goToLastPage"
            :disabled="currentPage === totalPages"
            class="btn btn-secondary btn-sm"
            :title="$t('completedList.lastPage')"
          >
            <AppIcon icon="fa-angle-double-right" />
          </button>
        </div>
      </div>
    </div>

    <!-- 重命名对话框 -->
    <RenameDialog
      :visible="showRenameModal"
      :task="renameTask"
      @close="closeRenameDialog"
      @success="handleRenameSuccess"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTasksStore } from '@/stores/tasks';
// import { useConfigStore } from '@/stores/config';
import { formatSize } from '@/utils/format';
import { useFavoritesStore } from '@/stores/favorites';
import RenameDialog from './RenameDialog.vue';
import type { DownloadTask } from '@/types/task';

const tasksStore = useTasksStore();
const favoritesStore = useFavoritesStore();
// const configStore = useConfigStore();

const sortField = ref<'startTime' | 'endTime' | 'name' | 'size' | 'saveDir'>('endTime');
const sortOrder = ref<'asc' | 'desc'>('desc');
const searchInput = ref('');
const showFavoritesOnly = ref(false);
const currentPage = ref(1);
const pageSize = ref(20);
const goToPageInput = ref('');

// 获取已完成的任务（progress === 100 或 status === 'done'）
const completedTasks = computed(() => {
  const allTasks = Object.values(tasksStore.tasks);
  const completed = allTasks.filter(
    task => (task.status === 'done' || (task.progress !== undefined && task.progress >= 100))
  );
  // 设置 showName，与 tasks store 中的逻辑保持一致
  completed.forEach(task => {
    task.showName = task.filename || task.dlOptions?.filename || task.localVideo || task.url;
  });
  return completed;
});

// 搜索和收藏过滤
const filteredTasks = computed(() => {
  let tasks = completedTasks.value;

  // 收藏过滤
  if (showFavoritesOnly.value) {
    tasks = tasks.filter(task => favoritesStore.isFavorite(task.url));
  }

  // 搜索过滤
  if (searchInput.value.trim()) {
    const query = searchInput.value.toLowerCase();
    tasks = tasks.filter(task => {
      const name = (task.showName || task.filename || task.url || '').toLowerCase();
      const url = (task.url || '').toLowerCase();
      // 支持按任务名称或URL地址搜索
      return name.includes(query) || url.includes(query);
    });
  }

  return tasks;
});

// 排序后的任务列表（所有数据）
const sortedTasks = computed(() => {
  const tasks = [...filteredTasks.value];

  tasks.sort((a, b) => {
    let aValue: any;
    let bValue: any;

    switch (sortField.value) {
      case 'startTime':
        aValue = a.startTime || 0;
        bValue = b.startTime || 0;
        break;
      case 'endTime':
        aValue = a.endTime || 0;
        bValue = b.endTime || 0;
        break;
      case 'name':
        aValue = (a.showName || a.filename || a.url || '').toLowerCase();
        bValue = (b.showName || b.filename || b.url || '').toLowerCase();
        break;
      case 'size':
        aValue = a.downloadedSize || a.size || 0;
        bValue = b.downloadedSize || b.size || 0;
        break;
      case 'saveDir':
        aValue = (a.dlOptions?.saveDir || a.options?.saveDir || '').toLowerCase();
        bValue = (b.dlOptions?.saveDir || b.options?.saveDir || '').toLowerCase();
        break;
      default:
        return 0;
    }

    if (aValue < bValue) {
      return sortOrder.value === 'asc' ? -1 : 1;
    }
    if (aValue > bValue) {
      return sortOrder.value === 'asc' ? 1 : -1;
    }
    return 0;
  });

  return tasks;
});

// 总页数
const totalPages = computed(() => {
  return Math.max(1, Math.ceil(sortedTasks.value.length / pageSize.value));
});

// 当前页显示的任务列表
const paginatedTasks = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  const end = start + pageSize.value;
  return sortedTasks.value.slice(start, end);
});

const selectedTasks = ref<string[]>([]);

const isAllSelected = computed(
  () => paginatedTasks.value.length > 0 && selectedTasks.value.length === paginatedTasks.value.length &&
    paginatedTasks.value.every(task => selectedTasks.value.includes(task.url))
);

const isIndeterminate = computed(
  () => {
    const pageSelectedCount = paginatedTasks.value.filter(task => selectedTasks.value.includes(task.url)).length;
    return pageSelectedCount > 0 && pageSelectedCount < paginatedTasks.value.length;
  }
);

function handleSortChange() {
  // 排序字段改变时，重置到第一页
  currentPage.value = 1;
}

function toggleSortOrder() {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  // 排序顺序改变时，重置到第一页
  currentPage.value = 1;
}

function handleSearch() {
  // 搜索已通过 computed 自动处理，重置到第一页
  currentPage.value = 1;
}

function toggleFavoriteFilter() {
  showFavoritesOnly.value = !showFavoritesOnly.value;
  currentPage.value = 1;
}

function isTaskFavorite(url: string): boolean {
  return favoritesStore.isFavorite(url);
}

/** 非致命告警：任务本身成功，仅可选步骤未完成 */
function taskWarnings(task: DownloadTask): string[] {
  return task.warnings || [];
}

function toggleTaskFavorite(url: string) {
  favoritesStore.toggleFavorite(url);
}

function toggleSelectAll() {
  const pageTaskUrls = paginatedTasks.value.map(task => task.url);
  const allPageSelected = pageTaskUrls.every(url => selectedTasks.value.includes(url));

  if (allPageSelected) {
    // 取消选择当前页的所有任务
    selectedTasks.value = selectedTasks.value.filter(url => !pageTaskUrls.includes(url));
  } else {
    // 选择当前页的所有任务（保留已选择的其他任务）
    pageTaskUrls.forEach(url => {
      if (!selectedTasks.value.includes(url)) {
        selectedTasks.value.push(url);
      }
    });
  }
}

function toggleTaskSelection(url: string) {
  const index = selectedTasks.value.indexOf(url);
  if (index === -1) {
    selectedTasks.value.push(url);
  } else {
    selectedTasks.value.splice(index, 1);
  }
}

function formatDateTime(timestamp?: number): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  // Use locale from i18n
  const { locale } = useI18n();
  const dateLocale = locale.value === 'zh-CN' ? 'zh-CN' : 'en-US';
  return date.toLocaleString(dateLocale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

// 为了类型安全，使用 computed 来访问
// const config = computed(() => configStore.config);

const emit = defineEmits<{
  (e: 'show-detail', task: DownloadTask): void;
  (e: 'local-play', data: { task: DownloadTask; url: string }): void;
  (e: 'resume', url: string): void;
  (e: 'delete', urls: string[]): void;
}>();

const showRenameModal = ref(false);
const renameTask = ref<DownloadTask | null>(null);

function showRenameDialog(task: DownloadTask) {
  renameTask.value = task;
  showRenameModal.value = true;
}

function closeRenameDialog() {
  showRenameModal.value = false;
  renameTask.value = null;
}

function handleRenameSuccess() {
  // 重命名成功，关闭对话框
  closeRenameDialog();
}

function showTaskDetail(task: DownloadTask) {
  emit('show-detail', task);
}

function localPlay(task: DownloadTask) {
  const url =
    location.origin +
    `/localplay/${encodeURIComponent(task.localVideo || '') || task.localM3u8}`;
  emit('local-play', { task, url });
}

function deleteTask(url: string) {
  emit('delete', [url]);
}

function handleBatchDelete() {
  if (selectedTasks.value.length > 0) {
    emit('delete', selectedTasks.value);
    selectedTasks.value = [];
  }
}

// 分页相关方法
function goToPage(page: number) {
  const targetPage = Math.max(1, Math.min(page, totalPages.value));
  currentPage.value = targetPage;
  goToPageInput.value = '';
}

function goToFirstPage() {
  currentPage.value = 1;
}

function goToLastPage() {
  currentPage.value = totalPages.value;
}

function goToPreviousPage() {
  if (currentPage.value > 1) {
    currentPage.value--;
  }
}

function goToNextPage() {
  if (currentPage.value < totalPages.value) {
    currentPage.value++;
  }
}

function handlePageSizeChange() {
  // 每页数量改变时，重新计算当前页
  const maxPage = totalPages.value;
  if (currentPage.value > maxPage) {
    currentPage.value = maxPage;
  }
}

function handleGoToPageInput() {
  const page = parseInt(goToPageInput.value);
  if (!isNaN(page) && page > 0) {
    goToPage(page);
  }
}

// 监听搜索、排序和收藏过滤变化，重置到第一页
watch([searchInput, sortField, sortOrder, showFavoritesOnly], () => {
  currentPage.value = 1;
});

// 暴露方法供父组件调用
defineExpose({
  closeRenameDialog,
});
</script>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}

.search {
  position: relative;
  width: 220px;
  max-width: 100%;
}

.search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  color: var(--ink-3);
  pointer-events: none;
}

.search-input {
  padding-left: 30px;
  height: 2rem;
  background-color: var(--surface-2);
  border-color: transparent;
}

.search-input:focus {
  background-color: var(--surface);
}

:deep(.field-sm) {
  height: 2rem;
  font-size: 12px;
}

.bulk-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 16px;
  background-color: var(--brand-soft);
  border-bottom: 1px solid var(--line);
}

.bulk-count {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--brand);
}

.table-head {
  background-color: var(--surface-2);
  border-bottom: 1px solid var(--line);
}

.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 16px;
  border-top: 1px solid var(--line);
}

@media (max-width: 640px) {
  .toolbar {
    padding: 10px 12px;
  }

  .search {
    width: 100%;
  }
}
</style>
