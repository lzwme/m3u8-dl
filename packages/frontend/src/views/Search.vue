<template>
  <Layout>
    <PageHeader :title="$t('search.title')" :description="$t('search.subtitle')" />

    <div class="space-y-5">
      <!-- 1. 采集源管理（紧凑可折叠） -->
      <div class="card p-4 sm:p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            class="flex items-center gap-2 text-left"
            :aria-expanded="sourcesExpanded"
            @click="sourcesExpanded = !sourcesExpanded"
          >
            <AppIcon :icon="sourcesExpanded ? 'fa-chevron-down' : 'fa-chevron-right'" class="text-xs text-hint" />
            <h2 class="text-base font-semibold">{{ $t('search.sources.title') }}</h2>
            <span class="badge badge-neutral">{{ enabledSiteCount }}/{{ apiSites.length }}</span>
            <span class="hidden sm:inline text-xs text-hint">{{ $t('search.sources.summaryHint') }}</span>
          </button>
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="!hasHongniuSite"
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="importingPreset"
              @click="addPresetSites"
            >
              <AppIcon icon="fa-bolt" />
              {{ importingPreset ? $t('search.sources.importing') : $t('search.sources.addPreset') }}
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="checkingSites || !apiSites.length"
              :title="$t('search.sources.checkTitle')"
              @click="checkSites"
            >
              <AppIcon icon="fa-heart-pulse" />
              {{ checkingSites ? $t('search.sources.checking') : $t('search.sources.checkSites') }}
            </button>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              @click="openAddEditor"
            >
              <AppIcon icon="fa-plus" />
              {{ $t('search.sources.add') }}
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              @click="openImportDialog"
            >
              <AppIcon icon="fa-file-import" />
              {{ $t('search.importDialog.open') }}
            </button>
          </div>
        </div>

        <div v-if="sourcesExpanded" class="mt-4 pt-4 border-t border-gray-100">
          <p class="text-xs text-hint mb-3">{{ $t('search.sources.desc') }}</p>
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span class="text-xs text-hint">{{ $t('search.sources.selectedHint', { count: selectedIds.length }) }}</span>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="!enabledSiteCount"
              @click="toggleSelectAll"
            >
              {{ allEnabledSelected ? $t('search.sources.clearSelection') : $t('search.sources.selectAll') }}
            </button>
          </div>

          <p v-if="apisLoading" class="text-sm text-hint py-4 text-center">{{ $t('common.loading') }}</p>
          <div v-else-if="!apiSites.length" class="rounded-lg border border-dashed px-4 py-6 text-center">
            <p class="text-sm text-hint">{{ $t('search.sources.empty') }}</p>
          </div>
          <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <div
              v-for="site in apiSites"
              :key="site.id"
              class="rounded-xl border p-3 transition-colors flex flex-col gap-2"
              :class="[
                browseSiteId === site.id ? 'border-blue-400 bg-blue-50/30' : 'border-gray-100',
                !site.enabled ? 'opacity-60' : '',
              ]"
            >
              <div class="flex items-start justify-between gap-2">
                <label class="flex min-w-0 flex-1 items-start gap-2 cursor-pointer" :class="{ 'cursor-not-allowed': !site.enabled }">
                  <input
                    type="checkbox"
                    class="mt-0.5"
                    :checked="selectedIds.includes(site.id)"
                    :disabled="!site.enabled"
                    @change="toggleSource(site.id, $event)"
                  />
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-medium text-gray-900">{{ site.name }}</span>
                    <span class="block truncate font-mono text-[11px] text-hint mt-0.5" :title="site.api">{{ site.api }}</span>
                  </span>
                </label>
                <div class="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    class="btn btn-secondary btn-xs"
                    :disabled="!site.enabled || !site.supportsCollection"
                    :title="$t(site.supportsCollection ? 'search.sources.browseHint' : 'search.sources.collectUnsupported')"
                    @click="startBrowseSite(site)"
                  >
                    <AppIcon icon="fa-list-ul" />
                    {{ $t('search.sources.browseList') }}
                  </button>
                  <button type="button" class="btn btn-ghost btn-xs" @click="openEditEditor(site)">
                    {{ $t('common.edit') }}
                  </button>
                  <button type="button" class="btn btn-ghost btn-xs is-danger" :title="$t('common.delete')" @click="askDeleteSite(site)">
                    <AppIcon icon="fa-trash-alt" />
                  </button>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5 pl-[25px]">
                <span class="badge badge-neutral">{{ site.apiType.toUpperCase() }}</span>
                <span class="badge" :class="site.supportsSearch ? 'badge-active' : 'badge-warning'">
                  {{ site.supportsSearch ? $t('search.sources.searchable') : $t('search.sources.searchUnsupported') }}
                </span>
                <span class="badge" :class="site.supportsCollection ? 'badge-active' : 'badge-neutral'">
                  {{ site.supportsCollection ? $t('search.sources.collectable') : $t('search.sources.collectUnsupported') }}
                </span>
                <span v-if="!site.enabled" class="badge badge-neutral">{{ $t('search.sources.disabled') }}</span>
                <span v-if="browseSiteId === site.id" class="badge badge-active">{{ $t('search.sources.currentBrowsing') }}</span>
              </div>
              <!-- 一键检测结果：异常信息显示在项底部 -->
              <div
                v-if="siteCheckResults[site.id]"
                class="flex items-start gap-1.5 pl-[25px] text-xs leading-relaxed break-all"
                :class="siteCheckResults[site.id].ok ? 'text-green-600' : 'text-red-600'"
              >
                <AppIcon :icon="siteCheckResults[site.id].ok ? 'fa-circle-check' : 'fa-circle-exclamation'" class="mt-0.5 shrink-0" />
                <span v-if="siteCheckResults[site.id].ok">{{ $t('search.sources.checkOk', { latency: siteCheckResults[site.id].latencyMs }) }}</span>
                <span v-else>{{ $t('search.sources.checkFailedPrefix') }}{{ siteCheckResults[site.id].error }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. 模式切换与查询条件 -->
      <div class="card p-4 sm:p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="inline-flex rounded-xl bg-gray-100 p-1" role="tablist" :aria-label="$t('search.modes.ariaLabel')">
            <button
              type="button"
              role="tab"
              :aria-selected="mode === 'search'"
              class="px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5"
              :class="mode === 'search' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'"
              @click="switchMode('search')"
            >
              <AppIcon icon="fa-search" />
              {{ $t('search.modes.search') }}
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="mode === 'browse'"
              class="px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5"
              :class="mode === 'browse' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'"
              @click="switchMode('browse')"
            >
              <AppIcon icon="fa-th-large" />
              {{ $t('search.modes.browse') }}
            </button>
          </div>

          <!-- 浏览模式下选择站点 -->
          <div v-if="mode === 'browse'" class="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:max-w-[60%] justify-start sm:justify-end">
            <label for="browse-site-select" class="text-xs text-hint shrink-0">{{ $t('search.modes.currentSite') }}</label>
            <select
              id="browse-site-select"
              v-model="browseSiteId"
              class="field text-xs py-1.5 min-w-0 max-w-full flex-1 sm:w-44 sm:flex-none"
              @change="onBrowseSiteChange"
            >
              <option v-if="!browseSites.length" value="">{{ $t('search.sources.emptyShort') }}</option>
              <option v-for="site in browseSites" :key="site.id" :value="site.id">{{ site.name }}</option>
            </select>
          </div>
        </div>

        <!-- 搜索表单 -->
        <form v-if="mode === 'search'" class="space-y-3" @submit.prevent="onSearchSubmit">
          <div class="flex flex-col gap-2 sm:flex-row">
            <div class="relative flex-1">
              <input
                v-model="keyword"
                class="field w-full pr-10"
                :placeholder="$t('search.keywordPlaceholder')"
                :aria-label="$t('search.search')"
              />
              <button
                v-if="keyword"
                type="button"
                class="absolute right-2 top-1/2 -translate-y-1/2 btn btn-icon text-xs text-hint"
                :title="$t('common.close')"
                @click="keyword = ''"
              >
                <AppIcon icon="fa-times" />
              </button>
            </div>
            <button
              type="submit"
              class="btn btn-primary shrink-0"
              :disabled="searching || !keyword.trim() || !selectedIds.length"
            >
              <AppIcon icon="fa-search" />
              {{ searching ? $t('search.searching') : $t('search.search') }}
            </button>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-hint">
            <span>{{ $t('search.sources.selectedHint', { count: selectedIds.length }) }}</span>
            <div v-if="searchHistory.length" class="flex flex-wrap items-center gap-1.5">
              <span>{{ $t('search.historyLabel') }}</span>
              <button
                v-for="item in searchHistory"
                :key="item"
                type="button"
                class="px-2 py-0.5 rounded-md bg-gray-100 hover:bg-blue-50 hover:text-blue-600 text-gray-700 transition-colors"
                @click="quickSearch(item)"
              >
                {{ item }}
              </button>
              <button type="button" class="hover:text-red-500 ml-1" @click="clearSearchHistory">
                {{ $t('search.clearHistory') }}
              </button>
            </div>
          </div>
        </form>

        <!-- 浏览模式下的关键字筛选（可选） -->
        <form v-else class="space-y-3" @submit.prevent="onBrowseKeywordSubmit">
          <div class="flex flex-col gap-2 sm:flex-row">
            <input
              v-model="browseKeyword"
              class="field sm:flex-1"
              :placeholder="$t('search.browseFilterPlaceholder')"
              :aria-label="$t('search.browseFilterPlaceholder')"
            />
            <div class="flex gap-2">
              <button type="submit" class="btn btn-primary shrink-0" :disabled="!browseSiteId || browsing">
                <AppIcon icon="fa-search" />
                {{ $t('search.search') }}
              </button>
              <button
                v-if="appliedBrowseKeyword"
                type="button"
                class="btn btn-secondary shrink-0"
                :disabled="browsing"
                @click="clearBrowseKeyword"
              >
                {{ $t('search.showAllInSite') }}
              </button>
            </div>
          </div>
        </form>
      </div>

      <!-- 3. 结果列表区 -->
      <div v-if="showResultPanel" class="space-y-4">
        <!-- 结果头部与工具栏 -->
        <div class="card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-base font-semibold">
                {{ mode === 'search' ? $t('search.results', { count: displayedItems.length }) : browsePanelTitle }}
              </h2>
              <span v-if="mode === 'browse' && browseTotal > 0" class="text-xs text-hint">
                {{ $t('search.browseTotal', { total: browseTotal, current: browsePage, pages: browsePageCount }) }}
              </span>
            </div>

            <!-- 字段/视图工具条 -->
            <div class="relative flex flex-nowrap items-center gap-2 shrink-0" ref="toolbarRef">
              <select v-model="sortBy" class="field text-xs py-1.5 w-auto" :aria-label="$t('search.sort.label')">
                <option value="default">{{ $t('search.sort.default') }}</option>
                <option value="time">{{ $t('search.sort.time') }}</option>
                <option value="year">{{ $t('search.sort.year') }}</option>
                <option value="name">{{ $t('search.sort.name') }}</option>
              </select>

              <button
                type="button"
                class="btn btn-secondary btn-sm shrink-0 whitespace-nowrap"
                :class="{ 'ring-2 ring-blue-200': fieldPanelOpen }"
                :aria-expanded="fieldPanelOpen"
                @click="fieldPanelOpen = !fieldPanelOpen"
              >
                <AppIcon icon="fa-sliders-h" />
                {{ $t('search.fields.title') }}
              </button>

              <div class="inline-flex rounded-lg bg-gray-100 p-0.5" role="group" :aria-label="$t('search.view.label')">
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5"
                  :class="viewMode === 'list' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-800'"
                  :title="$t('search.view.list')"
                  :aria-label="$t('search.view.list')"
                  :aria-pressed="viewMode === 'list'"
                  @click="viewMode = 'list'"
                >
                  <AppIcon icon="fa-list-ul" />
                  <span class="hidden md:inline">{{ $t('search.view.list') }}</span>
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5"
                  :class="viewMode === 'poster' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-800'"
                  :title="$t('search.view.poster')"
                  :aria-label="$t('search.view.poster')"
                  :aria-pressed="viewMode === 'poster'"
                  @click="viewMode = 'poster'"
                >
                  <AppIcon icon="fa-th-large" />
                  <span class="hidden md:inline">{{ $t('search.view.poster') }}</span>
                </button>
              </div>

              <!-- 字段显示下拉面板 -->
              <div
                v-if="fieldPanelOpen"
                class="absolute right-0 top-full mt-2 z-30 w-72 rounded-xl border border-gray-200 bg-white shadow-xl p-4 space-y-3"
              >
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold">{{ $t('search.fields.panelTitle') }}</span>
                  <button type="button" class="text-xs text-blue-600 hover:underline" @click="resetFields">
                    {{ $t('search.fields.reset') }}
                  </button>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <label
                    v-for="field in COLLECTION_FIELDS"
                    :key="field.key"
                    class="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      :checked="visibleFields.includes(field.key)"
                      @change="toggleField(field.key)"
                    />
                    <span>{{ $t(field.labelKey) }}</span>
                  </label>
                  <label class="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                    <input type="checkbox" :checked="showCover" @change="showCover = ($event.target as HTMLInputElement).checked" />
                    <span>{{ $t('search.fields.cover') }}</span>
                  </label>
                </div>
                <p v-if="mode === 'browse' && viewMode === 'poster'" class="text-[11px] text-blue-600">
                  {{ $t('search.fields.coverPosterHint') }}
                </p>
                <p class="text-[11px] text-hint">{{ $t('search.fields.persistHint') }}</p>
              </div>
            </div>
          </div>

          <!-- 分类筛选（浏览模式） -->
          <div v-if="mode === 'browse' && categories.length" class="space-y-2 pt-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors"
                :class="activeTypeId === '' ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-white text-gray-600 border-gray-200 hover:border-blue-200'"
                @click="selectCategory('')"
              >
                {{ $t('search.categoryAll') }}
              </button>
              <button
                v-for="cat in visibleTopCategories"
                :key="String(cat.type_id)"
                type="button"
                class="px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors"
                :class="isCategoryActive(cat.type_id) ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-white text-gray-700 border-gray-200 hover:border-blue-200'"
                @click="selectCategory(String(cat.type_id))"
              >
                {{ cat.type_name }}
              </button>
              <button
                v-if="categories.length > CATEGORY_COLLAPSE_LIMIT"
                type="button"
                class="px-2.5 py-1 rounded-lg text-xs text-blue-600 hover:bg-blue-50 transition-colors"
                @click="categoriesExpanded = !categoriesExpanded"
              >
                {{
                  categoriesExpanded
                    ? $t('search.collapseCategories')
                    : $t('search.expandCategories', { count: categories.length })
                }}
              </button>
            </div>
            <!-- 当前选中分类或顶级分类下的子分类 -->
            <div v-if="subCategories.length" class="flex flex-wrap items-center gap-1.5 pl-2 border-l-2 border-blue-100">
              <button
                v-for="cat in subCategories"
                :key="String(cat.type_id)"
                type="button"
                class="px-2 py-0.5 rounded-md text-xs transition-colors"
                :class="activeTypeId === String(cat.type_id) ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-600 hover:bg-blue-50 hover:text-blue-600'"
                @click="selectCategory(String(cat.type_id))"
              >
                {{ cat.type_name }}
              </button>
            </div>
          </div>

          <!-- 来源标签筛选（多源搜索时） -->
          <div v-if="mode === 'search' && sourceResults.length" class="space-y-2">
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
                :class="activeSourceFilter === '' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'"
                @click="activeSourceFilter = ''"
              >
                {{ $t('search.allSources') }} ({{ results.length }})
              </button>
              <button
                v-for="source in sourceResults"
                :key="source.apiId || source.api"
                type="button"
                class="badge border transition-colors"
                :class="[
                  sourceFilterKey(source) === activeSourceFilter ? 'ring-2 ring-blue-400 ' : '',
                  source.success ? 'badge-active cursor-pointer' : 'badge-danger cursor-default',
                ]"
                :title="source.error || source.api"
                @click="source.success && toggleSourceFilter(source)"
              >
                {{ source.apiName }} · {{
                  source.success
                    ? source.total != null && source.total > source.count
                      ? $t('search.sources.totalCount', { count: source.total })
                      : $t('search.sources.resultCount', { count: source.count })
                    : $t('search.sources.failed')
                }}
              </button>
            </div>
            <p v-for="source in failedSources" :key="`err-${source.apiId || source.api}`" class="text-xs text-status-error break-all">
              {{ $t('search.sources.failedHint', { name: source.apiName, error: source.error || '' }) }}
            </p>
          </div>
        </div>

        <!-- 列表内容 -->
        <div class="relative">
          <!-- 加载遮罩（保留旧列表骨架避免跳动） -->
          <div v-if="isListLoading && items.length" class="absolute inset-0 z-10 bg-white/60 backdrop-blur-[1px] rounded-xl flex items-start justify-center pt-16">
            <span class="rounded-full bg-gray-900 text-white text-xs px-4 py-2 shadow-lg">
              <AppIcon icon="fa-spinner" class="fa-spin mr-1.5" />
              {{ $t('common.loading') }}
            </span>
          </div>

          <p v-if="!items.length && !isListLoading" class="card py-12 text-center text-sm text-hint">
            {{ emptyHint }}
          </p>

          <!-- 海报模式（2:3 竖版海报墙） -->
          <div
            v-else-if="viewMode === 'poster'"
            class="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-4"
          >
            <article
              v-for="(item, index) in displayedItems"
              :key="itemKey(item, index)"
              role="button"
              tabindex="0"
              class="card group overflow-hidden cursor-pointer transition-all hover:shadow-md hover:-translate-y-0.5 hover:border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-400 flex flex-col"
              :class="{ 'ring-2 ring-blue-500 border-blue-500': isItemOpened(item) }"
              :title="item.vod_name"
              @click="openDetail(item)"
              @keydown.enter.prevent="openDetail(item)"
            >
              <!-- 2:3 竖版海报 -->
              <div v-if="coverVisible" class="relative aspect-[2/3] bg-gray-100 overflow-hidden">
                <img
                  v-if="safeImageUrl(item.vod_pic) && !failedCovers.has(itemKey(item, index))"
                  :src="safeImageUrl(item.vod_pic)"
                  :alt="item.vod_name"
                  class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markCoverFailed(itemKey(item, index))"
                />
                <div v-else class="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400 px-2">
                  <AppIcon icon="fa-film" class="text-2xl" />
                  <span class="text-[11px] font-medium text-center line-clamp-2 leading-tight">{{ item.vod_name }}</span>
                </div>
                <span v-if="isVisible('year') && item.vod_year" class="absolute left-1.5 top-1.5 px-1.5 py-0.5 rounded text-[10px] leading-4 bg-black/65 text-white">
                  {{ item.vod_year }}
                </span>
                <span v-if="isVisible('score') && scoreOf(item)" class="absolute right-1.5 top-1.5 px-1.5 py-0.5 rounded text-[10px] leading-4 bg-amber-500/90 text-white font-semibold">
                  ★ {{ scoreOf(item) }}
                </span>
                <span
                  v-if="isVisible('remarks') && item.vod_remarks"
                  class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/60 to-transparent text-white text-[11px] px-2 pt-4 pb-1.5 truncate text-center"
                >
                  {{ item.vod_remarks }}
                </span>
              </div>

              <div class="p-2 sm:p-2.5 flex-1 flex flex-col gap-1.5">
                <h3 class="font-semibold text-xs sm:text-sm text-gray-900 leading-snug line-clamp-1">
                  <template v-for="(part, pIdx) in highlightParts(item.vod_name)" :key="pIdx">
                    <mark v-if="part.matched" class="bg-yellow-200 text-gray-900 rounded px-0.5">{{ part.text }}</mark>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </h3>

                <div class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-hint leading-tight">
                  <span v-if="isVisible('type') && item.type_name" class="text-blue-600 bg-blue-50 px-1 rounded truncate max-w-full">{{ item.type_name }}</span>
                  <span v-if="isVisible('year') && !coverVisible && item.vod_year">{{ item.vod_year }}</span>
                  <span v-if="isVisible('remarks') && item.vod_remarks && !coverVisible" class="text-emerald-600 font-medium">{{ item.vod_remarks }}</span>
                  <span v-if="isVisible('score') && scoreOf(item) && !coverVisible" class="text-amber-600 font-semibold">★ {{ scoreOf(item) }}</span>
                  <span v-if="isVisible('area') && item.vod_area">{{ item.vod_area }}</span>
                  <span v-if="isVisible('lang') && item.vod_lang">{{ item.vod_lang }}</span>
                  <span v-if="isVisible('time') && item.vod_time">{{ formatShortTime(item.vod_time) }}</span>
                  <span v-if="isVisible('source') && item.api_name" class="text-gray-500 bg-gray-100 px-1 rounded truncate max-w-full">{{ item.api_name }}</span>
                </div>

                <p v-if="isVisible('actor') && item.vod_actor" class="text-[11px] text-gray-600 line-clamp-1" :title="item.vod_actor">
                  {{ item.vod_actor }}
                </p>
                <p v-if="isVisible('director') && item.vod_director" class="text-[11px] text-gray-500 line-clamp-1" :title="item.vod_director">
                  {{ $t('search.fields.director') }}：{{ item.vod_director }}
                </p>
                <p v-if="isVisible('tags') && tagsOf(item)" class="text-[11px] text-gray-400 line-clamp-1" :title="tagsOf(item)">
                  {{ tagsOf(item) }}
                </p>
                <p v-if="isVisible('playFrom') && playFromOf(item)" class="text-[10px] text-gray-400 line-clamp-1">
                  {{ playFromOf(item) }}
                </p>
                <p v-if="isVisible('content') && contentOf(item)" class="text-[11px] text-gray-500 leading-relaxed line-clamp-2" :title="contentOf(item)">
                  {{ contentOf(item) }}
                </p>
              </div>
            </article>
          </div>

          <!-- 列表模式（默认：左侧小海报 + 右侧完整字段） -->
          <div v-else class="card divide-y divide-gray-100 overflow-hidden">
            <article
              v-for="(item, index) in displayedItems"
              :key="itemKey(item, index)"
              role="button"
              tabindex="0"
              class="group p-3 sm:px-4 sm:py-3.5 flex items-start gap-3 sm:gap-4 cursor-pointer transition-colors hover:bg-blue-50/40 focus:outline-none focus:bg-blue-50/50"
              :class="{ 'bg-blue-50/70': isItemOpened(item) }"
              @click="openDetail(item)"
              @keydown.enter.prevent="openDetail(item)"
            >
              <!-- 缩略海报（2:3 比例，缺图或加载失败时显示占位） -->
              <div v-if="coverVisible" class="relative w-14 h-20 sm:w-20 sm:h-[7.5rem] rounded-lg overflow-hidden bg-gray-100 shrink-0 ring-1 ring-black/5">
                <img
                  v-if="safeImageUrl(item.vod_pic) && !failedCovers.has(itemKey(item, index))"
                  :src="safeImageUrl(item.vod_pic)"
                  :alt="item.vod_name"
                  class="w-full h-full object-cover"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markCoverFailed(itemKey(item, index))"
                />
                <div v-else class="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400 px-1">
                  <AppIcon icon="fa-film" class="text-lg" />
                  <span v-if="isVisible('year') && item.vod_year" class="text-[10px] font-medium">{{ item.vod_year }}</span>
                </div>
                <span
                  v-if="isVisible('remarks') && item.vod_remarks"
                  class="absolute inset-x-0 bottom-0 bg-black/70 text-white text-[10px] leading-4 text-center px-1 truncate"
                >
                  {{ item.vod_remarks }}
                </span>
              </div>

              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <h3 class="font-semibold text-sm sm:text-base text-gray-900 group-hover:text-blue-600 transition-colors">
                      <template v-for="(part, pIdx) in highlightParts(item.vod_name)" :key="pIdx">
                        <mark v-if="part.matched" class="bg-yellow-200 text-gray-900 rounded px-0.5">{{ part.text }}</mark>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </h3>
                    <span v-if="item.vod_sub" class="text-xs text-hint line-clamp-1">{{ item.vod_sub }}</span>
                  </div>
                  <span v-if="isVisible('source') && item.api_name" class="badge badge-neutral text-[11px] shrink-0 hidden sm:inline-flex">{{ item.api_name }}</span>
                </div>

                <!-- 元数据标签行 -->
                <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-hint">
                  <span v-if="isVisible('year') && item.vod_year" class="text-gray-600 font-medium">{{ item.vod_year }}</span>
                  <span v-if="isVisible('type') && item.type_name" class="text-[11px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">{{ item.type_name }}</span>
                  <span v-if="isVisible('remarks') && item.vod_remarks && !coverVisible" class="text-[11px] text-emerald-600 font-medium">{{ item.vod_remarks }}</span>
                  <span v-if="isVisible('score') && scoreOf(item)" class="text-amber-600 font-semibold">★ {{ scoreOf(item) }}</span>
                  <span v-if="isVisible('area') && item.vod_area">{{ item.vod_area }}</span>
                  <span v-if="isVisible('lang') && item.vod_lang">{{ item.vod_lang }}</span>
                  <span v-if="isVisible('time') && item.vod_time">{{ $t('search.fields.time') }} {{ formatShortTime(item.vod_time) }}</span>
                  <span v-if="isVisible('source') && item.api_name" class="sm:hidden text-gray-500 bg-gray-100 px-1.5 rounded">{{ item.api_name }}</span>
                </div>

                <!-- 主演 / 导演 -->
                <div
                  v-if="(isVisible('actor') && item.vod_actor) || (isVisible('director') && item.vod_director)"
                  class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-gray-600"
                >
                  <p v-if="isVisible('actor') && item.vod_actor" class="line-clamp-1 min-w-0" :title="item.vod_actor">
                    <span class="text-hint">{{ $t('search.fields.actor') }}：</span>{{ item.vod_actor }}
                  </p>
                  <p v-if="isVisible('director') && item.vod_director" class="line-clamp-1 min-w-0" :title="item.vod_director">
                    <span class="text-hint">{{ $t('search.fields.director') }}：</span>{{ item.vod_director }}
                  </p>
                </div>

                <p v-if="isVisible('tags') && tagsOf(item)" class="text-xs text-gray-500 line-clamp-1" :title="tagsOf(item)">
                  <span class="text-hint">{{ $t('search.fields.tags') }}：</span>{{ tagsOf(item) }}
                </p>
                <p v-if="isVisible('playFrom') && playFromOf(item)" class="text-xs text-gray-500 line-clamp-1">
                  <span class="text-hint">{{ $t('search.fields.playFrom') }}：</span>{{ playFromOf(item) }}
                </p>
                <p v-if="isVisible('content') && contentOf(item)" class="text-xs text-gray-500 leading-relaxed line-clamp-2" :title="contentOf(item)">
                  {{ contentOf(item) }}
                </p>
              </div>

              <AppIcon icon="fa-chevron-right" class="self-center text-xs text-gray-300 group-hover:text-blue-500 shrink-0 transition-colors" />
            </article>
          </div>
        </div>

        <!-- 分页器（支持搜索分页与采集列表分页） -->
        <div
          v-if="pageCount > 1 || (mode === 'browse' && browseTotal > 0)"
          class="card px-4 py-3 flex flex-wrap items-center justify-center sm:justify-between gap-3"
        >
          <div class="text-xs text-hint">
            {{ mode === 'browse' ? $t('search.browseTotal', { total: browseTotal, current: browsePage, pages: browsePageCount }) : $t('search.pagination.pageInfo', { current: currentPage, total: pageCount }) }}
            <span v-if="mode === 'search' && selectedIds.length > 1" class="ml-1 text-gray-400">{{ $t('search.pagination.multiSourceNote') }}</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" class="btn btn-secondary btn-sm" :disabled="currentPage <= 1 || isListLoading" @click="goPage(1)">
              {{ $t('search.pagination.firstPage') }}
            </button>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="currentPage <= 1 || isListLoading" @click="goPage(currentPage - 1)">
              {{ $t('completedList.previousPage') }}
            </button>

            <button
              v-for="p in pageWindow"
              :key="p"
              type="button"
              class="btn btn-sm min-w-8"
              :class="p === currentPage ? 'btn-primary' : 'btn-secondary'"
              :disabled="isListLoading"
              @click="goPage(p)"
            >
              {{ p }}
            </button>

            <button type="button" class="btn btn-secondary btn-sm" :disabled="currentPage >= pageCount || isListLoading" @click="goPage(currentPage + 1)">
              {{ $t('completedList.nextPage') }}
            </button>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="currentPage >= pageCount || isListLoading" @click="goPage(pageCount)">
              {{ $t('completedList.lastPage') }}
            </button>

            <form class="flex items-center gap-1 ml-1" @submit.prevent="jumpToInputPage">
              <input
                v-model.number="jumpPageInput"
                type="number"
                min="1"
                :max="pageCount"
                class="field w-16 py-1 px-2 text-xs"
                :placeholder="$t('search.pagination.jumpPlaceholder')"
                :aria-label="$t('completedList.goToPage')"
              />
              <button type="submit" class="btn btn-secondary btn-sm" :disabled="isListLoading">
                {{ $t('completedList.goToPage') }}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>

    <!-- 详情弹窗：点击任意结果项弹出 -->
    <CollectionDetailDialog
      :visible="Boolean(detailItem)"
      :item="detailItem"
      :detail="detail"
      :loading="loadingDetail"
      @close="closeDetail"
    />

    <!-- 源新增/编辑弹窗 -->
    <div
      v-if="editorVisible"
      class="fixed inset-0 modal-overlay flex items-center justify-center z-50 p-4"
      @click.self="closeEditor"
    >
      <div ref="editorPanelRef" tabindex="-1" class="modal-panel w-full max-w-lg p-6 outline-none" role="dialog" aria-modal="true">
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

    <RemoteConfigImportDialog
      :visible="importDialogVisible"
      :mirror-prefix="resolvedMirrorPrefix"
      @close="importDialogVisible = false"
      @imported="onSitesImported"
    />
  </Layout>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type {
  CollectionApiCheckResult,
  CollectionApiProbeResult,
  CollectionApiSite,
  CollectionCategory,
  CollectionDetail,
  CollectionListResult,
  CollectionSearchItem,
  CollectionSearchResponse,
  CollectionSearchSourceResult,
} from '@lzwme/m3u8-dl/contract';
import Layout from '@/components/Layout.vue';
import PageHeader from '@/components/PageHeader.vue';
import AppIcon from '@/components/AppIcon.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import CollectionDetailDialog from '@/components/CollectionDetailDialog.vue';
import RemoteConfigImportDialog from '@/components/RemoteConfigImportDialog.vue';
import { useModalClose } from '@/composables/useModal';
import { useConfigStore } from '@/stores/config';
import {
  COLLECTION_FIELDS,
  type CollectionFieldKey,
  loadVisibleFields,
  safeImageUrl,
  splitHighlight,
} from '@/utils/collection-fields';
import { del, get, patch, post } from '@/utils/request';
import { toast } from '@/utils/toast';

const SELECTED_KEY = 'collectionApiIds';
const FIELDS_KEY = 'collectionVisibleFields';
const VIEW_MODE_KEY = 'collectionViewMode';
const SHOW_COVER_KEY = 'collectionShowCover';
const HISTORY_KEY = 'collectionSearchHistory';
const MODE_KEY = 'collectionSearchMode';
const BROWSE_SITE_KEY = 'collectionBrowseSiteId';
const BROWSE_CATEGORY_KEY = 'collectionBrowseCategories';
const SORT_KEY = 'collectionSortBy';

/** 内置可用测试源（实测支持 ac=list / ac=videolist、分页与分类） */
const PRESET_SITES = [{ name: '红牛', api: 'http://hongniuzy2.com/api.php/provide/vod/' }];

const { t } = useI18n();

// ---------- 源管理 ----------
const apiSites = ref<CollectionApiSite[]>([]);
const apisLoading = ref(false);
const selectedIds = ref<string[]>([]);
const sourcesExpanded = ref(false);
const importingPreset = ref(false);
// 一键检测结果：站点 id → 检测结果
const checkingSites = ref(false);
const siteCheckResults = ref<Record<string, CollectionApiCheckResult>>({});

const editorVisible = ref(false);
const editorPanelRef = ref<HTMLElement | null>(null);
const editingId = ref<string | null>(null);
const editOriginalApi = ref('');
const form = ref({ name: '', api: '', enabled: true });
const probeResult = ref<CollectionApiProbeResult | null>(null);
const editorError = ref('');
const probing = ref(false);
const saving = ref(false);
const deleteTarget = ref<CollectionApiSite | null>(null);
const importDialogVisible = ref(false);

const configStore = useConfigStore();

/** 当前生效的全局 GitHub 加速前缀：内置镜像 id 解析为实际前缀，自定义值原样使用 */
const resolvedMirrorPrefix = computed(() => {
  const raw = (configStore.config.githubMirrorPrefix || configStore.config.ffmpegMirrorPrefix || '').trim();
  if (!raw) return '';
  if (raw === 'gh-proxy') return 'https://gh-proxy.org/';
  if (raw === 'gh-proxy-com') return 'https://gh-proxy.com/';
  if (raw === 'ghfast') return 'https://ghfast.top/';
  return raw;
});

useModalClose(() => editorVisible.value, closeEditor, editorPanelRef);

const enabledSiteCount = computed(() => apiSites.value.filter(s => s.enabled).length);
const allEnabledSelected = computed(() => {
  const enabledIds = apiSites.value.filter(site => site.enabled).map(site => site.id);
  return enabledIds.length > 0 && enabledIds.every(id => selectedIds.value.includes(id));
});
const hasHongniuSite = computed(() => apiSites.value.some(s => s.api.includes('hongniuzy')));
const browseSites = computed(() => apiSites.value.filter(s => s.enabled && s.supportsCollection));

// ---------- 模式与查询状态 ----------
const mode = ref<'search' | 'browse'>(readStored(MODE_KEY, 'search') === 'browse' ? 'browse' : 'search');
const keyword = ref('');
const searchHistory = ref<string[]>(readJsonArray<string>(HISTORY_KEY));
const browseSiteId = ref('');
const browseKeyword = ref('');
const appliedBrowseKeyword = ref('');

// 搜索结果状态
const results = ref<CollectionSearchItem[]>([]);
const sourceResults = ref<CollectionSearchSourceResult[]>([]);
const searched = ref(false);
const searching = ref(false);
const searchPage = ref(1);

// 单源浏览状态
const browseItems = ref<CollectionSearchItem[]>([]);
const categories = ref<CollectionCategory[]>([]);
const browseTotal = ref(0);
const browsePage = ref(1);
const browsePageCount = ref(1);
const browsePageSize = ref(20);
const browsing = ref(false);
const activeTypeId = ref('');

// 列表交互
const activeSourceFilter = ref('');
const SORT_VALUES = ['default', 'time', 'year', 'name'] as const;
type SortValue = (typeof SORT_VALUES)[number];
const storedSortBy = readStored(SORT_KEY, 'default') as SortValue;
const sortBy = ref<SortValue>(SORT_VALUES.includes(storedSortBy) ? storedSortBy : 'default');
const viewMode = ref<'poster' | 'list'>(
  readStored(VIEW_MODE_KEY, 'list') === 'poster' ? 'poster' : 'list'
);
const visibleFields = ref<CollectionFieldKey[]>(loadVisibleFields(FIELDS_KEY));
const showCover = ref(readStored(SHOW_COVER_KEY, 'true') !== 'false');
// 列表浏览的海报模式下封面是主体，始终显示，不受「封面图」字段开关影响
const coverVisible = computed(() => showCover.value || (mode.value === 'browse' && viewMode.value === 'poster'));
const fieldPanelOpen = ref(false);
const toolbarRef = ref<HTMLElement | null>(null);
const failedCovers = ref<Set<string>>(new Set());
const jumpPageInput = ref<number | null>(null);

// 详情弹窗状态
const detail = ref<CollectionDetail | null>(null);
const detailItem = ref<CollectionSearchItem | null>(null);
const loadingDetail = ref(false);
let detailRequestSeq = 0;

const failedSources = computed(() => sourceResults.value.filter(source => !source.success));
const showResultPanel = computed(() => mode.value === 'search' ? searched.value : Boolean(browseSiteId.value));
const isListLoading = computed(() => mode.value === 'search' ? searching.value : browsing.value);

const items = computed(() => (mode.value === 'search' ? results.value : browseItems.value));

const filteredItems = computed(() => {
  let list = items.value;
  if (mode.value === 'search' && activeSourceFilter.value) {
    list = list.filter(
      item => (item.api_id || item.api_url || item.api_name || '') === activeSourceFilter.value
    );
  }
  if (sortBy.value === 'default') return list;
  return [...list].sort((a, b) => {
    if (sortBy.value === 'name') return String(a.vod_name || '').localeCompare(String(b.vod_name || ''), 'zh-CN');
    if (sortBy.value === 'year') return Number(b.vod_year || 0) - Number(a.vod_year || 0);
    const ta = Date.parse(String(a.vod_time || '').replace(/-/g, '/')) || 0;
    const tb = Date.parse(String(b.vod_time || '').replace(/-/g, '/')) || 0;
    return tb - ta;
  });
});

const displayedItems = computed(() => filteredItems.value);

const currentPage = computed(() => (mode.value === 'search' ? searchPage.value : browsePage.value));
const pageCount = computed(() => {
  if (mode.value === 'browse') return Math.max(1, browsePageCount.value);
  // 多源搜索各源分页步长不同：取当前页成功且还有下一页的来源中最大的 pageCount，至少 1
  const maxPageCount = sourceResults.value
    .filter(s => s.success && (s.pageCount || 0) > searchPage.value)
    .reduce((max, s) => Math.max(max, s.pageCount || 1), 1);
  return Math.max(1, maxPageCount);
});

const pageWindow = computed(() => {
  const total = pageCount.value;
  const cur = currentPage.value;
  const pages: number[] = [];
  const start = Math.max(1, Math.min(cur - 2, total - 4));
  const end = Math.min(total, Math.max(cur + 2, 5));
  for (let p = start; p <= end; p++) pages.push(p);
  return pages;
});

const browsePanelTitle = computed(() => {
  const site = browseSites.value.find(s => s.id === browseSiteId.value);
  const siteName = site?.name || '';
  if (appliedBrowseKeyword.value) {
    return t('search.browseKeywordTitle', { site: siteName, keyword: appliedBrowseKeyword.value });
  }
  return t('search.browseListTitle', { site: siteName });
});

const topCategories = computed(() => {
  const explicitRoots = categories.value.filter(c => {
    const pid = String(c.type_pid ?? 0);
    return pid === '0' || pid === '';
  });
  if (explicitRoots.length) return explicitRoots;
  // 扁平列表（如红牛 class 不返回 type_pid）：全部作为顶级分类平铺，超量时支持折叠
  return categories.value;
});

const CATEGORY_COLLAPSE_LIMIT = 16;
const categoriesExpanded = ref(false);

const visibleTopCategories = computed(() => {
  if (categoriesExpanded.value || categories.value.length <= CATEGORY_COLLAPSE_LIMIT) return topCategories.value;
  const limitItems = topCategories.value.slice(0, CATEGORY_COLLAPSE_LIMIT);
  // 若当前选中的分类恰好在折叠区中，保证它仍然可见
  if (activeTypeId.value && !limitItems.some(c => String(c.type_id) === activeTypeId.value)) {
    const activeCat = topCategories.value.find(c => String(c.type_id) === activeTypeId.value);
    if (activeCat) return [...limitItems, activeCat];
  }
  return limitItems;
});

const subCategories = computed(() => {
  if (!activeTypeId.value) return [];
  return categories.value.filter(c => String(c.type_pid ?? '0') === String(activeTypeId.value) && String(c.type_pid) !== '0');
});

const emptyHint = computed(() => {
  if (mode.value === 'search') {
    return sourceResults.value.length && failedSources.value.length === sourceResults.value.length
      ? t('search.allSourcesFailed')
      : t('search.empty');
  }
  return t('search.browseEmpty');
});

watch(selectedIds, ids => {
  localStorage.setItem(SELECTED_KEY, JSON.stringify(ids));
}, { deep: true });

watch(visibleFields, val => {
  localStorage.setItem(FIELDS_KEY, JSON.stringify(val));
}, { deep: true });

watch(viewMode, val => {
  localStorage.setItem(VIEW_MODE_KEY, val);
});

watch(showCover, val => {
  localStorage.setItem(SHOW_COVER_KEY, String(val));
});

watch(mode, val => {
  localStorage.setItem(MODE_KEY, val);
});

watch(browseSiteId, val => {
  try {
    localStorage.setItem(BROWSE_SITE_KEY, val);
  } catch {}
});

watch(sortBy, val => {
  try {
    localStorage.setItem(SORT_KEY, val);
  } catch {}
});

// ---------- 分类按站点记忆 ----------
function readStoredCategories(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(BROWSE_CATEGORY_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

const browseCategories = readStoredCategories();

function restoreCategoryFor(siteId: string) {
  activeTypeId.value = browseCategories[siteId] || '';
}

function persistCategoryFor(siteId: string, typeId: string) {
  if (typeId) browseCategories[siteId] = typeId;
  else delete browseCategories[siteId];
  try {
    localStorage.setItem(BROWSE_CATEGORY_KEY, JSON.stringify(browseCategories));
  } catch {}
}

// ---------- 通用存储工具 ----------
function readStored(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function readJsonArray<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function readStoredSelection(): string[] {
  return readJsonArray<unknown>(SELECTED_KEY).map(String);
}

// ---------- 源管理逻辑 ----------
let initialLoadDone = false;

/** 一键检测：选中项优先，未选中时检测全部 */
async function checkSites() {
  if (checkingSites.value) return;
  const ids = selectedIds.value.length ? [...selectedIds.value] : apiSites.value.map(site => site.id);
  if (!ids.length) return;
  checkingSites.value = true;
  try {
    const result = await post<CollectionApiCheckResult[]>('/api/search/apis/check', { ids });
    if (result.code || !result.data) {
      toast({ text: result.message || t('search.sources.checkRequestFailed'), type: 'error' });
      return;
    }
    siteCheckResults.value = { ...siteCheckResults.value, ...Object.fromEntries(result.data.map(item => [item.id, item])) };
  } finally {
    checkingSites.value = false;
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
    // 清理已不存在站点的检测结果
    const validIds = new Set(result.data.map(site => site.id));
    for (const id of Object.keys(siteCheckResults.value)) {
      if (!validIds.has(id)) delete siteCheckResults.value[id];
    }
    const enabledIds = result.data.filter(site => site.enabled).map(site => site.id);
    const stored = readStoredSelection().filter(id => enabledIds.includes(id));
    if (stored.length) selectedIds.value = stored;
    else if (!selectedIds.value.length || !selectedIds.value.some(id => enabledIds.includes(id))) {
      selectedIds.value = enabledIds;
    }

    // 恢复上次浏览的源；无效时自动选定默认浏览源（优先已存在且支持列表的红牛源）
    if (!browseSiteId.value || !enabledIds.includes(browseSiteId.value)) {
      const browseEnabled = result.data.filter(s => s.enabled && s.supportsCollection);
      const storedSiteId = readStored(BROWSE_SITE_KEY, '');
      const hongniu = browseEnabled.find(s => s.api.includes('hongniuzy'));
      browseSiteId.value =
        (storedSiteId && browseEnabled.some(s => s.id === storedSiteId) ? storedSiteId : '') ||
        hongniu?.id ||
        browseEnabled[0]?.id ||
        '';
      if (browseSiteId.value && !activeTypeId.value && !initialLoadDone) restoreCategoryFor(browseSiteId.value);
    }
    initialLoadDone = true;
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
  selectedIds.value = allEnabledSelected.value ? [] : apiSites.value.filter(site => site.enabled).map(site => site.id);
}

async function addPresetSites() {
  importingPreset.value = true;
  try {
    for (const preset of PRESET_SITES) {
      if (apiSites.value.some(s => s.api.includes('hongniuzy'))) continue;
      const probe = await post<CollectionApiProbeResult>('/api/search/apis/probe', { url: preset.api });
      const meta = probe.code === 0 && probe.data ? probe.data : null;
      const created = await post<CollectionApiSite>('/api/search/apis', {
        name: preset.name,
        api: meta?.api || preset.api,
        apiType: meta?.apiType || 'json',
        supportsSearch: meta?.supportsSearch ?? true,
        supportsCollection: meta?.supportsCollection ?? true,
        enabled: true,
      });
      if (created.code) {
        toast({ text: created.message || t('search.sources.saveFailed'), type: 'error' });
        return;
      }
      if (created.data?.id && !selectedIds.value.includes(created.data.id)) {
        selectedIds.value = [...selectedIds.value, created.data.id];
      }
    }
    await loadApis();
    toast({ text: t('search.sources.presetAdded'), type: 'success' });
    // 添加完直接切到该源浏览，立即可见效果
    const hongniu = apiSites.value.find(s => s.api.includes('hongniuzy'));
    if (hongniu) startBrowseSite(hongniu);
  } finally {
    importingPreset.value = false;
  }
}

function openAddEditor() {
  editingId.value = null;
  editOriginalApi.value = '';
  form.value = { name: '', api: '', enabled: true };
  probeResult.value = null;
  editorError.value = '';
  editorVisible.value = true;
}

function openImportDialog() {
  void configStore.loadConfig();
  importDialogVisible.value = true;
}

/** 导入完成后刷新源列表，默认勾选新导入的源并参与聚合搜索 */
async function onSitesImported(result: { added: { id: string }[] }) {
  await loadApis();
  const newIds = (result.added || []).map(site => site.id).filter(Boolean);
  if (newIds.length) {
    const merged = new Set(selectedIds.value);
    for (const id of newIds) merged.add(id);
    selectedIds.value = [...merged];
    sourcesExpanded.value = true;
  }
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
    if (savedId) delete siteCheckResults.value[savedId];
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
  persistCategoryFor(target.id, '');
  if (browseSiteId.value === target.id) {
    browseItems.value = [];
    categories.value = [];
    browseSiteId.value = '';
  }
  await loadApis();
  toast({ text: t('search.sources.deleted'), type: 'success' });
}

// ---------- 模式切换与查询 ----------
function switchMode(next: 'search' | 'browse') {
  mode.value = next;
  activeSourceFilter.value = '';
  if (next === 'browse') {
    if (!browseSiteId.value) {
      const firstBrowsable = browseSites.value.find(s => s.supportsCollection);
      browseSiteId.value = firstBrowsable?.id || '';
    }
    if (browseSiteId.value && !browseItems.value.length) {
      void fetchBrowseList(1);
    }
  }
}

function onBrowseSiteChange() {
  restoreCategoryFor(browseSiteId.value);
  browseKeyword.value = '';
  appliedBrowseKeyword.value = '';
  categories.value = [];
  browseItems.value = [];
  browsePage.value = 1;
  if (mode.value === 'browse' && browseSiteId.value) void fetchBrowseList(1);
}

function startBrowseSite(site: CollectionApiSite) {
  mode.value = 'browse';
  browseSiteId.value = site.id;
  restoreCategoryFor(site.id);
  browseKeyword.value = '';
  appliedBrowseKeyword.value = '';
  categories.value = [];
  activeSourceFilter.value = '';
  void fetchBrowseList(1);
}

function onSearchSubmit() {
  searchPage.value = 1;
  void doSearch(1);
}

function quickSearch(word: string) {
  keyword.value = word;
  mode.value = 'search';
  onSearchSubmit();
}

function clearSearchHistory() {
  searchHistory.value = [];
  localStorage.removeItem(HISTORY_KEY);
}

function pushSearchHistory(word: string) {
  const next = [word, ...searchHistory.value.filter(item => item !== word)].slice(0, 8);
  searchHistory.value = next;
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

async function doSearch(page: number) {
  const q = keyword.value.trim();
  if (!q || !selectedIds.value.length) {
    if (!selectedIds.value.length) toast({ text: t('search.selectSource'), type: 'error' });
    return;
  }
  searching.value = true;
  searched.value = true;
  mode.value = 'search';
  if (page === 1) pushSearchHistory(q);
  closeDetail();
  try {
    const result = await post<CollectionSearchResponse>('/api/search', {
      keyword: q,
      apiIds: selectedIds.value,
      page,
    });
    if (result.code || !result.data) {
      if (page === 1) {
        results.value = [];
        sourceResults.value = [];
      }
      toast({ text: result.message || t('search.failed'), type: 'error' });
      return;
    }
    results.value = result.data.items || [];
    sourceResults.value = result.data.sources || [];
    searchPage.value = page;
    activeSourceFilter.value = '';
      jumpPageInput.value = null;
  } finally {
    searching.value = false;
  }
}

function onBrowseKeywordSubmit() {
  if (!browseSiteId.value) return;
  appliedBrowseKeyword.value = browseKeyword.value.trim();
  activeTypeId.value = '';
  void fetchBrowseList(1);
}

function clearBrowseKeyword() {
  browseKeyword.value = '';
  appliedBrowseKeyword.value = '';
  activeTypeId.value = '';
  void fetchBrowseList(1);
}

async function fetchBrowseList(page: number) {
  if (!browseSiteId.value) return;
  browsing.value = true;
  closeDetail();
  try {
    const result = await post<CollectionListResult>('/api/search/list', {
      apiId: browseSiteId.value,
      page,
      typeId: activeTypeId.value || undefined,
      keyword: appliedBrowseKeyword.value || undefined,
    });
    if (result.code || !result.data) {
      toast({ text: result.message || t('search.browseFailed'), type: 'error' });
      if (page === 1) {
        browseItems.value = [];
        browseTotal.value = 0;
        browsePageCount.value = 1;
      }
      return;
    }
    const data = result.data;
    browseItems.value = data.items || [];
    browseTotal.value = Number(data.total) || browseItems.value.length;
    browsePage.value = Number(data.page) || page;
    browsePageCount.value = Math.max(1, Number(data.pageCount) || 1);
    browsePageSize.value = Number(data.pageSize) || 20;
    if (data.categories?.length) {
      categories.value = mergeCategories(categories.value, data.categories);
    }
    jumpPageInput.value = null;
  } finally {
    browsing.value = false;
  }
}

function mergeCategories(prev: CollectionCategory[], next: CollectionCategory[]): CollectionCategory[] {
  const map = new Map<string, CollectionCategory>();
  for (const c of [...prev, ...next]) {
    if (c?.type_id != null && c.type_name) map.set(String(c.type_id), c);
  }
  return [...map.values()];
}

function selectCategory(typeId: string) {
  activeTypeId.value = activeTypeId.value === typeId ? '' : typeId;
  persistCategoryFor(browseSiteId.value, activeTypeId.value);
  void fetchBrowseList(1);
}

function isCategoryActive(id: number | string) {
  return activeTypeId.value === String(id);
}

function goPage(page: number) {
  const target = Math.max(1, Math.min(pageCount.value, Math.floor(page)));
  if (!Number.isFinite(target) || target === currentPage.value || isListLoading.value) return;
  jumpPageInput.value = null;
  if (mode.value === 'search') void doSearch(target);
  else void fetchBrowseList(target);
  window.scrollTo({ top: 200, behavior: 'smooth' });
}

function jumpToInputPage() {
  const num = Number(jumpPageInput.value);
  if (!Number.isFinite(num) || num < 1) return;
  goPage(num);
}

// ---------- 字段与排序 ----------
function isVisible(key: CollectionFieldKey): boolean {
  return visibleFields.value.includes(key);
}

function toggleField(key: CollectionFieldKey) {
  if (visibleFields.value.includes(key)) {
    visibleFields.value = visibleFields.value.filter(k => k !== key);
  } else {
    visibleFields.value = [...visibleFields.value, key];
  }
}

function resetFields() {
  visibleFields.value = COLLECTION_FIELDS.filter(f => f.defaultVisible).map(f => f.key);
  showCover.value = true;
}

function scoreOf(item: CollectionSearchItem) {
  const v = item.vod_douban_score ?? item.vod_score;
  return v != null && String(v).trim() ? String(v) : '';
}

function tagsOf(item: CollectionSearchItem) {
  return [item.vod_class, item.vod_tag].filter(Boolean).join(' · ');
}

function playFromOf(item: CollectionSearchItem) {
  return String(item.vod_play_from || '')
    .split('$$$')
    .map(s => s.trim())
    .filter(Boolean)
    .join(' / ');
}

function contentOf(item: CollectionSearchItem) {
  return (item.vod_blurb || item.vod_content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function formatShortTime(time: string) {
  return time.length >= 10 ? time.slice(0, 10) : time;
}

function highlightParts(text: string) {
  return splitHighlight(text, mode.value === 'search' ? keyword.value : appliedBrowseKeyword.value);
}

function itemKey(item: CollectionSearchItem, index: number) {
  return `${item.api_id || item.api_url || ''}-${item.vod_id}-${index}`;
}

function markCoverFailed(key: string) {
  const next = new Set(failedCovers.value);
  next.add(key);
  failedCovers.value = next;
}

function isItemOpened(item: CollectionSearchItem) {
  if (!detailItem.value) return false;
  return detailItem.value.vod_id === item.vod_id && (detailItem.value.api_url || '') === (item.api_url || '');
}

function sourceFilterKey(source: CollectionSearchSourceResult) {
  return source.apiId || source.api || source.apiName;
}

function toggleSourceFilter(source: CollectionSearchSourceResult) {
  const key = sourceFilterKey(source);
  activeSourceFilter.value = activeSourceFilter.value === key ? '' : key;
}



// ---------- 详情弹窗 ----------
async function openDetail(item: CollectionSearchItem) {
  detailItem.value = item;
  detail.value = null;
  loadingDetail.value = true;
  const seq = ++detailRequestSeq;
  try {
    const result = await post<CollectionDetail>('/api/search/detail', {
      apiId: item.api_id,
      api: item.api_url,
      id: item.vod_id,
    });
    if (seq !== detailRequestSeq) return;
    if (result.code || !result.data) {
      toast({ text: result.message || t('search.detailFailed'), type: 'error' });
      // 即使详情失败也保留弹窗（显示基础字段，关闭由用户决定）——这里关闭并提示更清晰
      detailItem.value = null;
      return;
    }
    detail.value = result.data;
  } finally {
    if (seq === detailRequestSeq) loadingDetail.value = false;
  }
}

function closeDetail() {
  detailRequestSeq++;
  detailItem.value = null;
  detail.value = null;
  loadingDetail.value = false;
}

// 点击字段面板外部时关闭下拉
function onDocClick(e: MouseEvent) {
  if (!fieldPanelOpen.value || !toolbarRef.value) return;
  if (!toolbarRef.value.contains(e.target as Node)) fieldPanelOpen.value = false;
}

onMounted(async () => {
  document.addEventListener('click', onDocClick);
  await loadApis();
  // 恢复浏览模式时若已有选中源则加载第一页
  if (mode.value === 'browse' && browseSiteId.value) void fetchBrowseList(1);
});

onUnmounted(() => {
  document.removeEventListener('click', onDocClick);
});
</script>

<style scoped>
.btn-xs {
  padding: 0.25rem 0.55rem;
  font-size: 0.75rem;
}
</style>
