<template>
  <Layout @new-download="() => { }">
    <PageHeader :title="$t('config.title')" :description="$t('config.subtitle')" />

    <nav class="config-tabs" role="tablist" :aria-label="$t('config.tabs.ariaLabel')">
      <button
        v-for="(tab, index) in tabs"
        :id="`config-tab-${tab.key}`"
        :key="tab.key"
        type="button"
        role="tab"
        class="config-tab"
        :class="{ active: activeTab === tab.key }"
        :aria-selected="activeTab === tab.key"
        :aria-controls="`config-panel-${tab.key}`"
        :tabindex="activeTab === tab.key ? 0 : -1"
        @click="selectTab(tab.key)"
        @keydown="handleTabKeydown($event, index)"
      >
        <AppIcon :icon="tab.icon" class="tab-icon" />
        <span>{{ tab.label }}</span>
        <span
          v-if="tab.status"
          class="tab-dot"
          :class="`is-${tab.status}`"
          :title="tab.statusTitle"
          :aria-label="tab.statusTitle"
        />
      </button>
    </nav>

    <div class="space-y-6">
      <div
        v-show="activeTab === 'general'"
        id="config-panel-general"
        role="tabpanel"
        aria-labelledby="config-tab-general"
        class="space-y-6"
      >
        <div class="card p-6">
          <h2 class="text-base font-semibold mb-6">{{ $t('config.downloadSettings') }}</h2>
          <form @submit.prevent="handleUpdateConfig" class="space-y-6">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label class="field-label">{{ $t('config.host') }}</label>
                <select v-model="host" class="field" @change="applyHost">
                  <option value="127.0.0.1">{{ $t('config.hostLocal') }}</option>
                  <option value="0.0.0.0">{{ $t('config.hostLan') }}</option>
                </select>
                <p class="field-hint">
                  {{ $t('config.hostHint') }}
                  <span v-if="host === '0.0.0.0' && !hasToken" class="text-amber-600">{{ $t('config.hostNoTokenWarning') }}</span>
                </p>
              </div>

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
                  <label class="field-label">
                    {{ $t('config.aria2Secret') }}
                    <span v-if="isSensitiveConfigured('aria2Secret')" class="configured-badge">
                      {{ $t('config.configured') }}
                    </span>
                  </label>
                  <input v-model="configStore.config.aria2Secret" type="password" class="field font-mono text-xs"
                    :placeholder="isSensitiveConfigured('aria2Secret') ? $t('config.leaveBlankToKeep') : $t('config.aria2SecretPlaceholder')" />
                </div>
              </template>

              <div>
                <label class="field-label">{{ $t('config.ytDlpPath') }}</label>
                <input v-model="configStore.config.ytDlpPath" type="text" class="field font-mono text-xs"
                  :placeholder="$t('config.ytDlpPathPlaceholder')" />
                <p class="field-hint">
                  {{ $t('config.ytDlpPathHint') }}
                  <span :class="ytDlpStore.status.available ? 'text-status-active' : 'text-status-pending'">
                    {{ ytDlpStore.status.available ? $t('config.ytDlpAvailable', { version: ytDlpStore.status.version }) : $t('config.ytDlpMissing') }}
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
                <label class="field-label">{{ $t('config.filterAds') }}</label>
                <div class="flex items-center mt-2">
                  <label class="inline-flex items-center">
                    <input v-model="configStore.config.filterAds" type="checkbox"
                      />
                    <span class="ml-2 text-gray-700">{{ $t('config.filterAdsLabel') }}</span>
                  </label>
                </div>
                <p class="field-hint">{{ $t('config.filterAdsHint') }}</p>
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

        <!-- 侧栏导航显示项 -->
        <div class="card p-6">
          <h2 class="text-base font-semibold mb-2">{{ $t('config.sidebar.title') }}</h2>
          <p class="text-sm text-gray-600 mb-4">{{ $t('config.sidebar.desc') }}</p>
          <form @submit.prevent="handleUpdateConfig" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label
                v-for="item in sidebarItems"
                :key="item.key"
                class="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                :class="item.fixed ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'"
              >
                <input
                  type="checkbox"
                  :checked="isSidebarItemVisible(item.key)"
                  :disabled="item.fixed"
                  @change="toggleSidebarItem(item.key, $event)"
                />
                <span class="truncate">{{ item.label }}</span>
                <span v-if="item.fixed" class="badge badge-neutral ml-auto shrink-0">{{ $t('config.sidebar.fixed') }}</span>
              </label>
            </div>
            <div class="flex justify-end">
              <button type="submit" class="btn btn-primary">{{ $t('config.save') }}</button>
            </div>
          </form>
        </div>
      </div>

      <!-- 站点账号（登录态） -->
      <div
        v-show="activeTab === 'accounts'"
        id="config-panel-accounts"
        role="tabpanel"
        aria-labelledby="config-tab-accounts"
        class="space-y-6"
      >
        <div class="card p-6">
          <h2 class="text-base font-semibold mb-2">{{ $t('account.title') }}</h2>
          <p class="text-sm text-gray-600 mb-6">{{ $t('account.desc') }}</p>

          <form class="space-y-4" @submit.prevent="handleSaveAccount">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="field-label">{{ $t('account.site') }}</label>
                <select v-model="accountForm.site" class="field">
                  <option v-for="site in accountSites" :key="site" :value="site">{{ site }}</option>
                </select>
              </div>
              <div>
                <label class="field-label">{{ $t('account.label') }}</label>
                <input v-model="accountForm.label" class="field" :placeholder="$t('account.labelPlaceholder')" />
              </div>
              <div class="md:col-span-2">
                <label class="field-label">{{ $t('account.cookie') }}</label>
                <textarea
                  v-model="accountForm.cookie"
                  rows="4"
                  class="field font-mono text-xs"
                  :placeholder="$t('account.cookiePlaceholder')"
                ></textarea>
                <p class="field-hint">{{ $t('account.cookieHint') }}</p>
              </div>
              <div v-if="envConfig.isNativeApp" class="md:col-span-2 flex flex-wrap items-center gap-2">
                <button type="button" class="btn btn-secondary" @click="handleOpenSiteLogin">
                  {{ $t('account.openBrowser') }}
                </button>
                <button type="button" class="btn btn-secondary" :disabled="importing" @click="handleImportFromBrowser">
                  {{ importing ? $t('account.importing') : $t('account.importFromBrowser') }}
                </button>
                <span class="text-xs text-gray-500">{{ $t('account.importHint') }}</span>
              </div>
              <div v-if="accountForm.site === 'bilibili'" class="md:col-span-2 flex flex-wrap items-center gap-2">
                <button type="button" class="btn btn-secondary" :disabled="qrLoading" @click="handleStartQrLogin()">
                  {{ $t('account.qrLogin') }}
                </button>
                <span class="text-xs text-gray-500">{{ $t('account.qrHint') }}</span>
              </div>
            </div>
            <div class="flex items-center justify-end gap-2">
              <span v-if="accountForm.id" class="text-xs text-gray-500 mr-auto">{{ $t('account.editing') }}</span>
              <button v-if="accountForm.id" type="button" class="btn btn-secondary" @click="handleCancelEditAccount">
                {{ $t('account.cancelEdit') }}
              </button>
              <button type="submit" class="btn btn-primary" :disabled="accountsStore.saving">{{ $t('account.save') }}</button>
            </div>
          </form>
        </div>

        <!-- 扫码登录（表单与账号条目「重新登录」共用） -->
        <div v-if="qrCode" id="account-qr-panel" class="card p-6">
          <div class="flex flex-wrap items-center gap-4">
            <QrcodeVue :value="qrCode.url" :size="168" level="M" render-as="svg" :margin="2" />
            <div class="space-y-2">
              <p class="text-sm font-medium">{{ qrTargetLabel }}</p>
              <p class="text-sm">{{ qrStatusText }}</p>
              <button type="button" class="btn btn-secondary" @click="handleCloseQrLogin">{{ $t('account.qrClose') }}</button>
            </div>
          </div>
        </div>

        <div class="card p-6">
          <h2 class="text-base font-semibold mb-2">{{ $t('account.healthTitle') }}</h2>
          <p class="text-sm text-gray-600 mb-4">{{ $t('account.defaultHint') }}</p>
          <div class="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('account.health.total') }}</div>
              <div class="text-lg font-semibold tnum">{{ accountHealth.total }}</div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('account.health.active') }}</div>
              <div class="text-lg font-semibold tnum">{{ accountHealth.active }}</div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('account.health.expiring') }}</div>
              <div class="text-lg font-semibold tnum">{{ accountHealth.expiring }}</div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('account.health.expired') }}</div>
              <div class="text-lg font-semibold tnum">{{ accountHealth.expired }}</div>
            </div>
            <div class="rounded-lg bg-gray-50 p-4">
              <div class="text-xs text-hint mb-1">{{ $t('account.health.unknown') }}</div>
              <div class="text-lg font-semibold tnum">{{ accountHealth.unknown }}</div>
            </div>
          </div>
          <p v-if="accountAlerts.length" class="text-sm text-status-error mb-4">{{ accountAlerts.join(t('account.alertSeparator')) }}</p>
          <p v-if="!accountsStore.accounts.length" class="text-sm text-gray-500">{{ $t('account.empty') }}</p>
          <ul v-else class="space-y-3">
            <li
              v-for="account in accountsStore.accounts"
              :key="account.id"
              class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-50 p-4"
            >
              <div>
                <div class="text-sm font-medium">
                  {{ account.label }}
                  <span class="text-xs text-gray-500 ml-2">{{ account.site }}</span>
                  <span
                    class="text-xs ml-2"
                    :class="
                      displayAccountStatus(account) === 'active'
                        ? 'text-status-active'
                        : displayAccountStatus(account) === 'expired'
                          ? 'text-status-error'
                          : 'text-gray-500'
                    "
                  >
                    {{ $t(`account.status.${displayAccountStatus(account)}`) }}
                  </span>
                  <span v-if="account.isDefault" class="badge badge-active ml-2">{{ $t('account.defaultBadge') }}</span>
                  <span
                    v-if="accountExpiryTag(account)"
                    class="text-xs ml-2"
                    :class="accountExpiryTag(account)?.tone === 'error' ? 'text-status-error' : 'text-status-pending'"
                  >
                    {{ accountExpiryTag(account)?.text }}
                  </span>
                </div>
                <div class="text-xs text-gray-500 mt-1">
                  {{ $t('account.cookieNames', { names: account.cookieNames.join(', ') || '-' }) }}
                  · {{ $t('account.expiresAt') }}: {{ formatTimestamp(account.expiresAt) }}
                  · {{ $t('account.checkedAt') }}: {{ formatTime(account.checkedAt) }}
                </div>
              </div>
              <div class="flex items-center gap-2">
                <button
                  v-if="account.status === 'expired' || displayAccountStatus(account) === 'expired'"
                  type="button"
                  class="btn btn-primary"
                  @click="handleReloginAccount(account)"
                >
                  {{ $t('account.relogin') }}
                </button>
                <button type="button" class="btn btn-secondary" @click="handleToggleDefaultAccount(account)">
                  {{ account.isDefault ? $t('account.unsetDefault') : $t('account.setDefault') }}
                </button>
                <button type="button" class="btn btn-secondary" @click="handleEditAccount(account)">
                  {{ $t('account.edit') }}
                </button>
                <button type="button" class="btn btn-secondary" @click="handleCheckAccount(account.id)">
                  {{ $t('account.check') }}
                </button>
                <button type="button" class="btn btn-secondary" @click="handleRemoveAccount(account.id)">
                  {{ $t('account.remove') }}
                </button>
              </div>
            </li>
          </ul>
        </div>
      </div>

      <!-- 磁盘与分片缓存治理 -->
      <div
        v-show="activeTab === 'storage'"
        id="config-panel-storage"
        role="tabpanel"
        aria-labelledby="config-tab-storage"
        class="space-y-6"
      >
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
      </div>

      <!-- 任务终态通知 -->
      <div
        v-show="activeTab === 'notification'"
        id="config-panel-notification"
        role="tabpanel"
        aria-labelledby="config-tab-notification"
        class="space-y-6"
      >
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
                  <option value="feishu">{{ $t('config.notification.feishu') }}</option>
                  <option value="wecom">{{ $t('config.notification.wecom') }}</option>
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
              <div v-if="configStore.config.notifyType">
                <label class="field-label">{{ $t('config.notification.digest') }}</label>
                <select v-model="configStore.config.notifyDigest" class="field">
                  <option value="off">{{ $t('config.notification.digestOff') }}</option>
                  <option value="daily">{{ $t('config.notification.digestDaily') }}</option>
                </select>
                <p class="field-hint">{{ $t('config.notification.digestHint') }}</p>
              </div>
              <div v-if="configStore.config.notifyType === 'webhook'" class="md:col-span-2">
                <label class="field-label">
                  {{ $t('config.notification.webhookUrl') }}
                  <span v-if="isSensitiveConfigured('notifyWebhookUrl')" class="configured-badge">{{ $t('config.configured') }}</span>
                </label>
                <input v-model="configStore.config.notifyWebhookUrl" type="url" class="field font-mono text-xs"
                  :placeholder="isSensitiveConfigured('notifyWebhookUrl') ? $t('config.leaveBlankToKeep') : $t('config.notification.webhookPlaceholder')" />
                <p class="field-hint">{{ $t('config.notification.webhookHint') }}</p>
              </div>
              <div v-if="configStore.config.notifyType === 'bark'" class="md:col-span-2">
                <label class="field-label">
                  {{ $t('config.notification.barkUrl') }}
                  <span v-if="isSensitiveConfigured('notifyBarkUrl')" class="configured-badge">{{ $t('config.configured') }}</span>
                </label>
                <input v-model="configStore.config.notifyBarkUrl" type="url" class="field font-mono text-xs"
                  :placeholder="isSensitiveConfigured('notifyBarkUrl') ? $t('config.leaveBlankToKeep') : $t('config.notification.barkPlaceholder')" />
                <p class="field-hint">{{ $t('config.notification.barkHint') }}</p>
              </div>
              <div v-if="configStore.config.notifyType === 'feishu'" class="md:col-span-2">
                <label class="field-label">
                  {{ $t('config.notification.feishuUrl') }}
                  <span v-if="isSensitiveConfigured('notifyFeishuUrl')" class="configured-badge">{{ $t('config.configured') }}</span>
                </label>
                <input v-model="configStore.config.notifyFeishuUrl" type="url" class="field font-mono text-xs"
                  :placeholder="isSensitiveConfigured('notifyFeishuUrl') ? $t('config.leaveBlankToKeep') : $t('config.notification.feishuPlaceholder')" />
                <p class="field-hint">{{ $t('config.notification.feishuHint') }}</p>
              </div>
              <div v-if="configStore.config.notifyType === 'wecom'" class="md:col-span-2">
                <label class="field-label">
                  {{ $t('config.notification.wecomUrl') }}
                  <span v-if="isSensitiveConfigured('notifyWecomUrl')" class="configured-badge">{{ $t('config.configured') }}</span>
                </label>
                <input v-model="configStore.config.notifyWecomUrl" type="url" class="field font-mono text-xs"
                  :placeholder="isSensitiveConfigured('notifyWecomUrl') ? $t('config.leaveBlankToKeep') : $t('config.notification.wecomPlaceholder')" />
                <p class="field-hint">{{ $t('config.notification.wecomHint') }}</p>
              </div>
              <template v-if="configStore.config.notifyType === 'telegram'">
                <div>
                  <label class="field-label">
                    {{ $t('config.notification.telegramToken') }}
                    <span v-if="isSensitiveConfigured('notifyTelegramToken')" class="configured-badge">{{ $t('config.configured') }}</span>
                  </label>
                  <input v-model="configStore.config.notifyTelegramToken" type="password" class="field font-mono text-xs"
                    :placeholder="isSensitiveConfigured('notifyTelegramToken') ? $t('config.leaveBlankToKeep') : $t('config.notification.telegramTokenPlaceholder')" />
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
      </div>

      <!-- ffmpeg 按需安装 -->
      <div
        v-show="activeTab === 'components'"
        id="config-panel-components"
        role="tabpanel"
        aria-labelledby="config-tab-components"
        class="space-y-6"
      >
        <!-- 全局：GitHub 下载加速。所有从 GitHub 拉取的组件（ffmpeg、yt-dlp）共用 -->
        <div class="card p-6">
          <div class="flex items-center gap-3 mb-2">
            <AppIcon icon="fa-globe" class="text-blue-500" />
            <h2 class="text-base font-semibold">{{ $t('config.githubMirror.title') }}</h2>
          </div>
          <p class="text-sm text-gray-600 mb-4">{{ $t('config.githubMirror.desc') }}</p>
          <div class="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
            <div class="space-y-3">
              <div>
                <label class="field-label" for="github-mirror-select">{{ $t('config.githubMirror.select') }}</label>
                <select id="github-mirror-select" v-model="mirrorChoice" class="field" @change="refreshAllSources">
                  <option value="">{{ $t('config.githubMirror.direct') }}</option>
                  <option v-for="mirror in githubMirrors" :key="mirror.id" :value="mirror.id">
                    {{ mirror.label }}
                  </option>
                  <option value="__custom__">{{ $t('config.githubMirror.custom') }}</option>
                </select>
              </div>
              <!-- 仅在选择「自定义」时展示输入框；留空等同于不设置 -->
              <div v-if="mirrorChoice === CUSTOM_MIRROR">
                <label class="field-label" for="github-mirror-prefix">{{ $t('config.githubMirror.prefix') }}</label>
                <input
                  id="github-mirror-prefix"
                  v-model="customMirrorInput"
                  type="text"
                  class="field font-mono text-xs"
                  :placeholder="$t('config.githubMirror.prefixPlaceholder')"
                />
                <p class="mt-1 text-xs text-hint">{{ $t('config.githubMirror.prefixHint') }}</p>
              </div>
            </div>
            <div class="flex gap-2">
              <button type="button" class="btn btn-secondary" :disabled="savingMirror" @click="saveMirrorPrefix">
                {{ savingMirror ? $t('common.saving') : $t('common.save') }}
              </button>
              <button type="button" class="btn btn-ghost" :disabled="savingMirror" @click="resetMirrorPrefix">
                {{ $t('config.githubMirror.reset') }}
              </button>
            </div>
          </div>
          <p v-if="mirrorPreview" class="mt-3 text-xs text-green-600 break-all">
            {{ $t('config.githubMirror.preview', { url: mirrorPreview }) }}
          </p>
        </div>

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
            <div class="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="field-label">{{ $t('config.ffmpeg.source') }}</label>
                <select v-model="sourceId" class="field">
                  <option v-for="source in ffmpegStore.sources" :key="source.id" :value="source.id">
                    {{ source.label }}
                  </option>
                </select>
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

        <!-- yt-dlp 按需安装 -->
        <div class="card p-6">
          <div class="flex items-center justify-between gap-4 mb-4">
            <div class="flex items-center gap-3 min-w-0">
              <h2 class="text-base font-semibold shrink-0">{{ $t('config.ytdlp.title') }}</h2>
              <!-- 三态：可用 / 检测中 / 检测失败 / 确认未安装。不能把「检测失败」显示成「未安装」 -->
              <span class="badge shrink-0" :class="ytDlpBadgeClass">
                {{ ytDlpBadgeLabel }}
              </span>
            </div>
            <button type="button" class="text-sm text-blue-500 hover:underline shrink-0"
              :disabled="ytDlpStore.checking" @click="refreshYtDlp">
              {{ ytDlpStore.checking ? $t('config.ffmpeg.detecting') : $t('config.ffmpeg.refresh') }}
            </button>
          </div>

          <p class="text-sm text-gray-600 mb-4">{{ $t('config.ytdlp.desc') }}</p>

          <!-- 检测失败：说明结果不可信，并提供重试 -->
          <div v-if="ytDlpStore.probeFailed" class="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            <p class="mb-1 font-medium">{{ $t('config.ytdlp.probeFailedTitle') }}</p>
            <p class="break-all">{{ ytDlpStore.status.probeError || $t('config.ytdlp.probeFailedHint') }}</p>
            <button type="button" class="mt-2 text-blue-600 hover:underline" @click="refreshYtDlp">
              {{ $t('config.ytdlp.retryProbe') }}
            </button>
          </div>

          <div class="space-y-1.5 text-sm mb-4">
            <div>
              <span class="text-hint">{{ $t('config.ffmpeg.statusSource') }}：</span>
              <span>{{ ytDlpSourceLabel }}</span>
            </div>
            <div v-if="ytDlpStore.status.path" class="break-all">
              <span class="text-hint">{{ $t('config.ffmpeg.path') }}：</span>
              <span class="font-mono">{{ ytDlpStore.status.path }}</span>
            </div>
            <div>
              <span class="text-hint">{{ $t('config.ffmpeg.version') }}：</span>
              <span class="font-mono">{{ ytDlpStore.status.version || '-' }}</span>
              <span v-if="ytDlpStore.status.latestVersion && ytDlpStore.hasUpdate" class="ml-2 text-status-pending">
                {{ $t('config.ytdlp.updateAvailable', { version: ytDlpStore.status.latestVersion }) }}
              </span>
            </div>
          </div>

          <p v-if="!ytDlpStore.status.platformSupported" class="mb-4 text-sm text-status-pending">
            {{ $t('config.ytdlp.platformUnsupported') }}
          </p>

          <!-- 与 FFmpeg 一致：仅在「未安装」或「有更新」时显示主操作；已最新则只给提示与重装入口 -->
          <div class="flex flex-wrap items-center gap-3">
            <button v-if="ytDlpPrimaryAction" type="button" class="btn btn-primary"
              :disabled="ytDlpStore.downloading" @click="requestYtDlpInstall">
              {{ ytDlpPrimaryActionLabel }}
            </button>
            <span v-else class="text-sm text-status-active">{{ $t('config.ytdlp.upToDate') }}</span>
            <button v-if="ytDlpStore.status.available && ytDlpStore.status.platformSupported" type="button"
              class="btn btn-secondary" :disabled="ytDlpStore.downloading" @click="confirmReinstallYtDlp">
              {{ $t('config.ytdlp.reinstallManaged') }}
            </button>
            <button v-if="ytDlpStore.downloading" type="button" class="btn btn-secondary" @click="ytDlpStore.cancel()">
              {{ $t('config.ffmpeg.cancel') }}
            </button>
          </div>

          <div v-if="ytDlpStore.progress && ytDlpStore.progress.status !== 'error'" class="mt-4">
            <div class="flex justify-between text-xs text-gray-600 mb-1">
              <span>{{ ytDlpProgressLabel }}</span>
              <span>{{ ytDlpStore.progress.percent >= 0 ? `${ytDlpStore.progress.percent}%` : '' }}</span>
            </div>
            <div class="w-full progress-track">
              <div class="progress-fill is-active"
                :style="{ transform: `scaleX(${Math.max(0, Math.min(100, ytDlpStore.progress.percent)) / 100})` }"></div>
            </div>
          </div>

          <div v-if="ytDlpStore.progress?.status === 'error'" class="mt-4 text-sm text-status-error">
            <span class="break-all">{{ ytDlpStore.progress.message }}</span>
          </div>

          <p class="mt-4 text-xs text-hint break-all">
            {{ $t('config.ytdlp.managedPath', { path: ytDlpStore.status.managedPath }) }}
          </p>

          <!-- 高级下载设置：与 ffmpeg 相同的下载源、自定义前缀与自定义地址 -->
          <details class="mt-4 border-t border-gray-100 pt-4">
            <summary class="cursor-pointer text-sm text-gray-600 select-none">{{ $t('config.ytdlp.advanced') }}</summary>
            <div class="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="field-label">{{ $t('config.ytdlp.source') }}</label>
                <select v-model="ytdlpSourceId" class="field">
                  <option v-for="source in ytDlpStore.sources" :key="source.id" :value="source.id">
                    {{ source.label }}
                  </option>
                </select>
              </div>

              <div>
                <label class="field-label">{{ $t('config.ytdlp.customUrl') }}</label>
                <input v-model="ytdlpCustomUrl" type="text" class="field font-mono text-xs"
                  :placeholder="$t('config.ytdlp.customUrlPlaceholder')" />
                <p class="mt-1 text-xs text-hint">{{ $t('config.ytdlp.downloadHint') }}</p>
              </div>
            </div>
          </details>

          <!-- 使用已有 yt-dlp：手动指定路径并检测 -->
          <details class="mt-4 border-t border-gray-100 pt-4">
            <summary class="cursor-pointer text-sm text-gray-600 select-none">{{ $t('config.ytdlp.useExisting') }}</summary>
            <div class="mt-3">
              <p v-if="ytDlpDetectedSystemPath" class="text-sm text-hint mb-2 break-all">
                {{ $t('config.ytdlp.detectedSystem', { path: ytDlpDetectedSystemPath }) }}
                <button type="button" class="ml-1 text-blue-500 hover:underline" @click="fillYtDlpDetectedPath">
                  {{ $t('config.ytdlp.fill') }}
                </button>
              </p>
              <div class="flex gap-2">
                <input v-model="ytdlpManualPath" type="text" class="field flex-1"
                  :placeholder="ytdlpManualPathPlaceholder" />
                <button type="button" class="btn btn-secondary"
                  :disabled="ytDlpStore.checking || !ytdlpManualPath.trim()" @click="checkYtDlpManualPath">
                  {{ $t('config.ytdlp.detectSave') }}
                </button>
              </div>
              <p class="field-hint">{{ $t('config.ytdlp.pathHint') }}</p>
            </div>
          </details>
        </div>
      </div>

      <!-- 本地设置 -->
      <div
        v-show="activeTab === 'local'"
        id="config-panel-local"
        role="tabpanel"
        aria-labelledby="config-tab-local"
        class="space-y-6"
      >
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
    </div>
    <ConfirmDialog
      :visible="showFfmpegInstallConfirm"
      :title="installConfirmTitle"
      :message="installConfirmMessage"
      @close="showFfmpegInstallConfirm = false"
      @confirm="confirmManagedInstall"
    />
    <ConfirmDialog
      :visible="showYtDlpInstallConfirm"
      :title="ytDlpInstallConfirmTitle"
      :message="ytDlpInstallConfirmMessage"
      @close="showYtDlpInstallConfirm = false"
      @confirm="confirmYtDlpInstall"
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
import { ACCOUNT_SITE_IDS } from '@lzwme/m3u8-dl/account-sites';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import QrcodeVue from 'qrcode.vue';
import type { CacheCleanupResult, StorageUsage } from '@lzwme/m3u8-dl/contract';
import type { AccountProfile, AccountQrCode, AccountQrStatus, AccountSite, GithubMirrorPrefix } from '@/types/api';
import Layout from '@/components/Layout.vue';
import PageHeader from '@/components/PageHeader.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import AppIcon from '@/components/AppIcon.vue';
import { useAccountsStore } from '@/stores/accounts';
import { useConfigStore } from '@/stores/config';
import { useFfmpegStore } from '@/stores/ffmpeg';
import { useYtDlpStore } from '@/stores/ytdlp';
import { useWebSocket } from '@/composables/useWebSocket';
import { openSiteLogin, readSessionCookies } from '@/utils/electron-account';
import { envConfig } from '@/utils/env';
import { formatSize } from '@/utils/format';
import { getHeaderTemplates, readHeaderTemplateValue } from '@/utils/headers';
import { isNavItemHidden, NAV_ITEMS } from '@/utils/nav-items';
import { createAccountQrCode, get, pollAccountQrCode, post } from '@/utils/request';
import { toast } from '@/utils/toast';

const { t } = useI18n();

const configStore = useConfigStore();
const ffmpegStore = useFfmpegStore();
const accountsStore = useAccountsStore();
/** 支持保存登录态的站点 */
const accountSites = ACCOUNT_SITE_IDS;
const accountForm = ref<{ id: string; site: AccountSite; label: string; cookie: string }>({
  id: '',
  site: 'bilibili',
  label: '',
  cookie: '',
});
/** 正在从内置浏览器会话导入登录态 */
const importing = ref(false);

/** 账号到期预警阈值（天） */
const ACCOUNT_EXPIRING_DAYS = 7;

/** 秒级时间戳（Cookie 过期时间）转本地时间；无值时显示 - */
function formatTimestamp(seconds?: number) {
  return seconds ? new Date(seconds * 1000).toLocaleString() : '-';
}

/** 毫秒级时间戳（校验时间）转本地时间；无值时显示 - */
function formatTime(ms?: number) {
  return ms ? new Date(ms).toLocaleString() : '-';
}

/** 已过期或即将过期的账号提示：巡检与推送负责更新状态，这里只负责展示 */
const accountAlerts = computed(() => {
  const now = Date.now();
  return accountsStore.accounts.flatMap(account => {
    const expiresAt = account.expiresAt ? account.expiresAt * 1000 : 0;
    if (account.status === 'expired' || (expiresAt && expiresAt <= now)) {
      return [t('account.alertExpired', { label: account.label })];
    }
    if (expiresAt && expiresAt - now <= ACCOUNT_EXPIRING_DAYS * 24 * 60 * 60 * 1000) {
      return [t('account.alertExpiring', { label: account.label, days: Math.max(1, Math.ceil((expiresAt - now) / 86400000)) })];
    }
    return [];
  });
});

/** 账号健康看板统计：总数 / 正常 / 即将过期 / 已过期 / 未校验 */
const accountHealth = computed(() => {
  const now = Date.now();
  const expiringWindow = ACCOUNT_EXPIRING_DAYS * 24 * 60 * 60 * 1000;
  let active = 0;
  let expired = 0;
  let unknown = 0;
  let expiring = 0;
  for (const account of accountsStore.accounts) {
    const expiresAt = account.expiresAt ? account.expiresAt * 1000 : 0;
    if (account.status === 'expired' || (expiresAt && expiresAt <= now)) expired++;
    else if (account.status === 'unknown') unknown++;
    else active++;
    if (expiresAt > now && expiresAt - now <= expiringWindow) expiring++;
  }
  return { total: accountsStore.accounts.length, active, expiring, expired, unknown };
});

/** 结合 Cookie 到期时间推导展示状态（巡检尚未落盘时也能准确提示） */
function displayAccountStatus(account: AccountProfile): AccountProfile['status'] {
  const expiresAt = account.expiresAt ? account.expiresAt * 1000 : 0;
  if (account.status === 'expired' || (expiresAt && expiresAt <= Date.now())) return 'expired';
  return account.status;
}

/** 账号到期倒计时标签 */
function accountExpiryTag(account: AccountProfile): { text: string; tone: 'error' | 'warning' } | null {
  if (!account.expiresAt) return null;
  const remaining = account.expiresAt * 1000 - Date.now();
  if (remaining <= 0) return { text: t('account.health.expiredTag'), tone: 'error' };
  if (remaining > ACCOUNT_EXPIRING_DAYS * 24 * 60 * 60 * 1000) return null;
  const days = Math.max(1, Math.ceil(remaining / 86400000));
  return { text: t('account.health.expiringTag', { days }), tone: 'warning' };
}

/** B 站扫码登录 */
const qrCode = ref<AccountQrCode | null>(null);
const qrStatus = ref<AccountQrStatus>('pending');
const qrLoading = ref(false);
/** 从账号条目发起重新登录时，扫码成功后要更新的账号 id */
const qrAccountId = ref<string | null>(null);
let qrTimer: number | null = null;

const qrStatusText = computed(() => t(`account.qrStatus.${qrStatus.value}`));
const qrTargetLabel = computed(() => {
  if (!qrAccountId.value) return t('account.qrLogin');
  const target = accountsStore.accounts.find(account => account.id === qrAccountId.value);
  return target ? t('account.qrReloginTarget', { label: target.label }) : t('account.qrLogin');
});

function stopQrPolling() {
  if (qrTimer !== null) {
    window.clearInterval(qrTimer);
    qrTimer = null;
  }
}

async function handleStartQrLogin(accountId?: string) {
  qrLoading.value = true;
  stopQrPolling();
  try {
    const result = await createAccountQrCode();
    if (result.code !== 0 || !result.data) {
      toast({ text: result.message || t('account.qrFailed'), type: 'error' });
      return;
    }

    qrAccountId.value = accountId || null;
    qrCode.value = result.data;
    qrStatus.value = 'pending';
    qrTimer = window.setInterval(() => void handlePollQrCode(), 2000);
    await nextTick();
    document.getElementById('account-qr-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } finally {
    qrLoading.value = false;
  }
}

async function handlePollQrCode() {
  if (!qrCode.value) return;
  const result = await pollAccountQrCode(qrCode.value.key, qrAccountId.value || undefined);
  if (result.code !== 0 || !result.data) {
    qrStatus.value = 'error';
    stopQrPolling();
    return;
  }

  qrStatus.value = result.data.status;
  if (result.data.status === 'success') {
    // Cookie 由服务端直接写入账号库，前端只刷新账号列表
    stopQrPolling();
    qrCode.value = null;
    qrAccountId.value = null;
    await accountsStore.load();
    toast({ text: t('account.qrSuccess'), type: 'success' });
  } else if (['expired', 'error'].includes(result.data.status)) {
    stopQrPolling();
  }
}

/** 重新登录：B 站走扫码并更新原账号；其他站点切回表单重新粘贴 Cookie */
async function handleReloginAccount(account: AccountProfile) {
  if (account.site === 'bilibili') {
    await handleStartQrLogin(account.id);
    return;
  }
  handleEditAccount(account);
  await nextTick();
  document.getElementById('config-panel-accounts')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function handleCloseQrLogin() {
  stopQrPolling();
  qrCode.value = null;
  qrAccountId.value = null;
}

onUnmounted(() => stopQrPolling());

async function handleSaveAccount() {
  // 编辑已有账号时 Cookie 可留空：仅更新备注名，服务端保留原登录态
  if (!accountForm.value.id && !accountForm.value.cookie.trim()) {
    toast({ text: t('account.cookieRequired'), type: 'error' });
    return;
  }

  const result = await accountsStore.save({
    id: accountForm.value.id || undefined,
    site: accountForm.value.site,
    cookie: accountForm.value.cookie,
    label: accountForm.value.label.trim() || undefined,
  });
  toast({ text: result.message || (result.code ? t('account.saveFailed') : t('account.saved')), type: result.code ? 'error' : 'success' });

  if (!result.code) {
    // 保存成功后立即清空输入：Cookie 明文不应留在表单里
    accountForm.value.id = '';
    accountForm.value.cookie = '';
    accountForm.value.label = '';
  }
}

/** 进入编辑态：更新已有账号的 Cookie 或备注 */
function handleEditAccount(account: AccountProfile) {
  accountForm.value = { id: account.id, site: account.site, label: account.label, cookie: '' };
}

function handleCancelEditAccount() {
  accountForm.value = { id: '', site: accountForm.value.site, label: '', cookie: '' };
}

async function handleCheckAccount(id: string) {
  const result = await accountsStore.check(id);
  toast({ text: result.message || (result.code ? t('account.checkFailed') : t('account.checked')), type: result.code ? 'error' : 'success' });
}

/** 设置或取消站点默认账号：任务未显式指定账号时使用它 */
async function handleToggleDefaultAccount(account: AccountProfile) {
  const result = await accountsStore.setDefault(account.id, !account.isDefault);
  toast({
    text: result.message || (result.code ? t('account.defaultFailed') : t('account.defaultUpdated')),
    type: result.code ? 'error' : 'success',
  });
}

/** 在内置浏览器中打开所选站点的登录页（仅桌面端） */
function handleOpenSiteLogin() {
  openSiteLogin(accountForm.value.site);
}
/** 把内置浏览器会话中的站点 Cookie 导入账号库（仅桌面端） */
async function handleImportFromBrowser() {
  importing.value = true;
  try {
    const cookies = await readSessionCookies(accountForm.value.site);
    if (!cookies.length) {
      toast({ text: t('account.importEmpty'), type: 'error' });
      return;
    }

    const result = await accountsStore.save({
      id: accountForm.value.id || undefined,
      site: accountForm.value.site,
      cookies,
      label: accountForm.value.label.trim() || undefined,
    });
    toast({ text: result.message || (result.code ? t('account.saveFailed') : t('account.imported')), type: result.code ? 'error' : 'success' });
    if (!result.code) {
      accountForm.value.id = '';
      accountForm.value.label = '';
    }
  } catch (error) {
    toast({ text: `${t('account.importFailed')}: ${(error as Error).message}`, type: 'error' });
  } finally {
    importing.value = false;
  }
}

async function handleRemoveAccount(id: string) {
  if (!window.confirm(t('account.removeConfirm'))) return;
  const result = await accountsStore.remove(id);
  toast({ text: result.message || (result.code ? t('account.removeFailed') : t('account.removed')), type: result.code ? 'error' : 'success' });
}

const token = ref(configStore.token || '');
/** 监听地址：改动后立即生效（服务端重启 HTTP 监听） */
const host = ref(configStore.config.host || '127.0.0.1');
const testingNotification = ref(false);

/** 当前是否设置了访问密码；未设置却开放局域网时给出提示 */
const hasToken = computed(() => Boolean(configStore.config.tokenConfigured));

/** 敏感字段是否已在服务端配置（明文不下发，只回显布尔值） */
function isSensitiveConfigured(key: string): boolean {
  return Boolean(configStore.config.sensitiveHasValue?.[key]);
}

async function applyHost() {
  const result = await post<{ host: string; port: number }>('/api/host', { host: host.value });
  if (result.code === 0) {
    configStore.config.host = result.data?.host || host.value;
    toast({ text: t('config.hostApplied', { host: result.data?.host }), type: 'success' });
    return;
  }
  host.value = configStore.config.host || '127.0.0.1';
  toast({ text: result.message || t('config.hostApplyFailed'), type: 'error' });
}
const ytDlpStore = useYtDlpStore();
const storageUsage = ref<StorageUsage | null>(null);
const storageLoading = ref(false);
const cacheCleaning = ref(false);
const showCacheCleanupConfirm = ref(false);

const { connect } = useWebSocket('');

type ConfigTabKey = 'general' | 'accounts' | 'storage' | 'notification' | 'components' | 'local';
const CONFIG_TAB_STORAGE_KEY = 'm3u8dl-config-tab';
const CONFIG_TAB_KEYS: ConfigTabKey[] = ['general', 'accounts', 'storage', 'notification', 'components', 'local'];

/** 旧版把两个组件放在 'ffmpeg' 标签里，这里兼容该持久化值与 ?tab=ffmpeg 查询参数 */
const LEGACY_TAB_KEYS: Record<string, ConfigTabKey> = { ffmpeg: 'components' };

const route = useRoute();
const router = useRouter();

function resolveConfigTab(value: unknown): ConfigTabKey | null {
  const key = String(value || '');
  return CONFIG_TAB_KEYS.includes(key as ConfigTabKey) ? (key as ConfigTabKey) : LEGACY_TAB_KEYS[key] || null;
}

const activeTab = ref<ConfigTabKey>(
  resolveConfigTab(route.query.tab) || resolveConfigTab(localStorage.getItem(CONFIG_TAB_STORAGE_KEY)) || 'general'
);

/** 组件是否都就绪。yt-dlp 探测中不算缺失，避免刚进页面就标黄 */
const componentMissing = computed(() => {
  const names: string[] = [];
  if (!ffmpegStore.status.available) names.push('FFmpeg');
  const ytdlpState = ytDlpStore.status;
  if (!(ytdlpState.available || ytdlpState.probeState === 'pending')) names.push('yt-dlp');
  return names;
});

const componentTabStatus = computed(() => (componentMissing.value.length ? 'warning' : 'ok'));
const componentTabStatusTitle = computed(() =>
  componentMissing.value.length
    ? t('config.tabs.componentsMissing', { names: componentMissing.value.join('、') })
    : t('config.tabs.componentsReady'),
);

const tabs = computed(() => [
  { key: 'general' as const, label: t('config.tabs.general'), icon: 'fa-sliders-h' },
  { key: 'accounts' as const, label: t('config.tabs.accounts'), icon: 'fa-user' },
  { key: 'storage' as const, label: t('config.tabs.storage'), icon: 'fa-database' },
  { key: 'notification' as const, label: t('config.tabs.notification'), icon: 'fa-bell' },
  {
    key: 'components' as const,
    label: t('config.tabs.components'),
    icon: 'fa-film',
    // 两个组件都可用的本质是「可选组件齐全」；缺哪个在 statusTitle 里说清
    status: componentTabStatus.value,
    statusTitle: componentTabStatusTitle.value,
  },
  { key: 'local' as const, label: t('config.tabs.local'), icon: 'fa-lock' },
]);

function revealTab(key: ConfigTabKey) {
  void nextTick(() => {
    document.getElementById(`config-tab-${key}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

function selectTab(key: ConfigTabKey) {
  if (activeTab.value === key) return;
  activeTab.value = key;
  localStorage.setItem(CONFIG_TAB_STORAGE_KEY, key);
  revealTab(key);

  const nextQuery = { ...route.query };
  if (key === 'general') delete nextQuery.tab;
  else nextQuery.tab = key;
  if (route.query.tab || key !== 'general') {
    void router.replace({ path: route.path, query: nextQuery });
  }
}

function handleTabKeydown(event: KeyboardEvent, index: number) {
  let nextIndex = -1;
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.value.length;
  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.value.length) % tabs.value.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.value.length - 1;
  if (nextIndex < 0) return;

  event.preventDefault();
  const nextTab = tabs.value[nextIndex];
  selectTab(nextTab.key);
  void nextTick(() => document.getElementById(`config-tab-${nextTab.key}`)?.focus());
}

watch(
  () => route.query.tab,
  tab => {
    const key = resolveConfigTab(tab);
    if (!key) return;
    if (activeTab.value !== key) {
      activeTab.value = key;
      revealTab(key);
    }
    localStorage.setItem(CONFIG_TAB_STORAGE_KEY, key);
  }
);

const quickHeaders = computed(() => getHeaderTemplates(t));
// 导航清单统一在 utils/nav-items.ts，与侧栏渲染共用，避免新增导航漏配开关。
// 桌面端专属项（内置浏览器）在 Web 端不显示，因为它根本不会出现在侧栏。
const sidebarItems = computed(() =>
  NAV_ITEMS.filter(item => !item.desktopOnly || envConfig.isNativeApp).map(item => ({
    key: item.key,
    label: t(`layout.${item.labelKey}`),
    fixed: item.fixed,
  })),
);

function isSidebarItemVisible(key: string) {
  return !isNavItemHidden(configStore.config.sidebarHiddenItems, key);
}

function toggleSidebarItem(key: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  const hidden = new Set(Array.isArray(configStore.config.sidebarHiddenItems) ? configStore.config.sidebarHiddenItems : []);
  if (checked) hidden.delete(key);
  else hidden.add(key);
  configStore.config.sidebarHiddenItems = [...hidden];
}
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
const showYtDlpInstallConfirm = ref(false);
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

// —— 全局 GitHub 加速：下拉选择内置镜像，或切换为自定义 ——
/** 下拉框里「自定义」的哨兵值，不会与任何内置 id 冲突 */
const CUSTOM_MIRROR = '__custom__';
const savingMirror = ref(false);
const githubMirrors = ref<GithubMirrorPrefix[]>([]);

/** 当前生效的加速前缀：内置 id 解析为实际前缀，自定义原样使用 */
function resolveMirrorPrefix(value: string): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  const preset = githubMirrors.value.find(mirror => mirror.id === trimmed);
  return preset ? preset.prefix : trimmed;
}

/** 下拉的当前选择：命中内置 id 则选中它，否则视为自定义 */
const mirrorChoice = computed<string>({
  get() {
    const raw = (configStore.config.githubMirrorPrefix || '').trim();
    if (!raw) return '';
    if (githubMirrors.value.some(mirror => mirror.id === raw)) return raw;
    return CUSTOM_MIRROR;
  },
  set(value: string) {
    if (value !== CUSTOM_MIRROR) {
      configStore.config.githubMirrorPrefix = value;
      return;
    }
    // 切到自定义时，把当前已生效的值带进输入框，便于在此基础上修改
    customMirrorInput.value = resolveMirrorPrefix(configStore.config.githubMirrorPrefix || '');
    configStore.config.githubMirrorPrefix = customMirrorInput.value;
  },
});

const customMirrorInput = ref('');

/** 保存时把自定义输入写回配置；留空表示不设置 */
function commitCustomMirror() {
  if (mirrorChoice.value !== CUSTOM_MIRROR) return;
  configStore.config.githubMirrorPrefix = customMirrorInput.value.trim();
}

const mirrorPreview = computed(() => {
  const raw = (configStore.config.githubMirrorPrefix || '').trim();
  const prefix = raw === CUSTOM_MIRROR ? customMirrorInput.value.trim() : resolveMirrorPrefix(raw);
  if (!prefix) return '';
  const normalized = prefix.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalized)) return '';
  return `${normalized}/https://github.com/yt-dlp/yt-dlp/releases/download/latest/yt-dlp_macos`;
});

/** 拉取内置镜像清单，并把配置里的 id 解析回实际前缀 */
async function loadGithubMirrors() {
  const result = await get<GithubMirrorPrefix[]>('/api/github-mirrors');
  if (result.code === 0 && Array.isArray(result.data)) githubMirrors.value = result.data;
}

/** 保存后同步刷新两个组件的下载源（源列表里含拼接后的前缀） */
async function refreshAllSources() {
  await Promise.allSettled([refreshFfmpegSources(), refreshYtDlpSources()]);
}

async function saveMirrorPrefix() {
  savingMirror.value = true;
  try {
    // 自定义模式下把输入框内容落到配置；留空即清除加速
    commitCustomMirror();
    const result = await configStore.updateConfig();
    if (result.code) {
      toast({ text: result.message || t('config.configSaveFailed'), type: 'error' });
      return;
    }
    await refreshAllSources();
    toast({ text: t('config.githubMirror.saved'), type: 'success' });
  } finally {
    savingMirror.value = false;
  }
}

async function resetMirrorPrefix() {
  configStore.config.githubMirrorPrefix = '';
  await saveMirrorPrefix();
}

const ytDlpBadgeLabel = computed(() => {
  if (ytDlpStore.status.available) return t('config.ytdlp.available');
  // 未探测完成 / 探测失败时不能说「未安装」
  if (ytDlpStore.status.probeState === 'pending') return t('config.ytdlp.detecting');
  if (ytDlpStore.probeFailed) return t('config.ytdlp.probeFailed');
  return t('config.ytdlp.missing');
});

const ytDlpBadgeClass = computed(() => {
  if (ytDlpStore.status.available) return 'badge-active';
  if (ytDlpStore.probeFailed) return 'badge-danger';
  if (ytDlpStore.status.probeState === 'pending') return 'badge-neutral';
  return 'badge-warning';
});

// —— yt-dlp 主操作：与 FFmpeg 对齐，只在「未安装 / 有更新」时出现 ——
const ytDlpPrimaryAction = computed(() => {
  if (ytDlpStore.downloading) return false;
  if (ytDlpStore.isMissing) return true;
  return ytDlpStore.hasUpdate && ytDlpStore.status.platformSupported;
});

const ytDlpPrimaryActionLabel = computed(() => {
  if (ytDlpStore.downloading) return t('config.ffmpeg.downloading');
  if (ytDlpStore.isMissing) return t('config.ytdlp.download');
  return t('config.ytdlp.updateAvailable', { version: ytDlpStore.status.latestVersion });
});

/** 当前使用托管版本、或探测结果未定时，覆盖安装前先确认 */
const ytDlpInstallConfirmTitle = computed(() =>
  ytDlpStore.status.source === 'managed' ? t('config.ytdlp.reinstallManaged') : t('config.ytdlp.installManaged'),
);

const ytDlpInstallConfirmMessage = computed(() => {
  if (!ytDlpStore.status.available) return t('config.ytdlp.installConfirm');
  if (ytDlpStore.status.source !== 'managed') return t('config.ytdlp.switchToManagedConfirm');
  if (ytDlpStore.hasUpdate) {
    return t('config.ytdlp.updateConfirm', { version: ytDlpStore.status.latestVersion });
  }
  return t('config.ytdlp.reinstallSameVersionConfirm', { version: ytDlpStore.status.version });
});

function requestYtDlpInstall() {
  if (ytDlpStore.isMissing) {
    void startYtDlpDownload(false);
    return;
  }
  showYtDlpInstallConfirm.value = true;
}

function confirmReinstallYtDlp() {
  showYtDlpInstallConfirm.value = true;
}

function confirmYtDlpInstall() {
  showYtDlpInstallConfirm.value = false;
  void startYtDlpDownload(ytDlpStore.hasUpdate);
}

/** 手动刷新：标记 checking，并在完成/失败后收尾 */
async function refreshYtDlp() {
  ytDlpStore.checking = true;
  try {
    await loadYtDlpStatus();
  } finally {
    ytDlpStore.checking = false;
  }
}

const ytDlpSourceLabel = computed(() => {
  const keyMap = {
    configured: 'sourceConfigured',
    managed: 'sourceManaged',
    system: 'sourceSystem',
    none: 'sourceNone',
  };
  return t(`config.ffmpeg.${keyMap[ytDlpStore.status.source] || 'sourceNone'}`);
});

const ytDlpProgressLabel = computed(() => {
  const status = ytDlpStore.progress?.status;
  if (status === 'verifying') return t('config.ytdlp.verifying');
  if (status === 'installing') return t('config.ytdlp.installing');
  if (status === 'done') return t('config.ytdlp.downloadSuccess');
  if (status === 'error') return t('config.ytdlp.downloadFailed');
  return t('config.ytdlp.downloading');
});

const ytdlpSourceId = ref('');
const ytdlpCustomUrl = ref('');
const ytdlpManualPath = ref(configStore.config.ytDlpPath || '');

const ytDlpDetectedSystemPath = computed(() => (ytDlpStore.status.source === 'system' ? ytDlpStore.status.path : ''));
const ytdlpManualPathPlaceholder = computed(() =>
  ytDlpDetectedSystemPath.value || t('config.ytdlp.manualPathPlaceholder'),
);

async function refreshYtDlpSources() {
  await ytDlpStore.loadSources(ytDlpStore.status.latestVersion || undefined);
  const list = ytDlpStore.sources;
  if (!list.length) return;
  if (!ytdlpSourceId.value || !list.some(item => item.id === ytdlpSourceId.value)) {
    ytdlpSourceId.value = list[0].id;
  }
}

async function startYtDlpDownload(update: boolean) {
  // 更新时显式带上版本，否则会被「托管目录已存在」拦下
  const release = update ? ytDlpStore.status.latestVersion || undefined : undefined;
  const result = await ytDlpStore.startDownload({
    release,
    sourceId: ytdlpSourceId.value || undefined,
    url: ytdlpCustomUrl.value.trim() || undefined,
  });
  if (result.code) toast({ text: result.message || t('config.ytdlp.downloadFailed'), type: 'error' });
}

function fillYtDlpDetectedPath() {
  ytdlpManualPath.value = ytDlpDetectedSystemPath.value;
}

/** 校验手动填写的 yt-dlp 路径，通过后写入配置 */
async function checkYtDlpManualPath() {
  const path = ytdlpManualPath.value.trim();
  if (!path) return;
  const result = await ytDlpStore.checkPath(path);
  if (!result.ok) {
    toast({ text: result.message || t('config.ytdlp.pathInvalid'), type: 'error' });
    return;
  }
  configStore.config.ytDlpPath = path;
  const saved = await configStore.updateConfig();
  if (saved.code) {
    toast({ text: saved.message || t('config.ytdlp.pathInvalid'), type: 'error' });
    return;
  }
  await ytDlpStore.loadStatus();
  toast({ text: t('config.ytdlp.pathVerified'), type: 'success' });
}

async function loadYtDlpStatus() {
  await ytDlpStore.loadStatus();
  // 首次进入时顺手查一次最新版，用于判断是否需要更新
  if (!ytDlpStore.status.latestVersion) void ytDlpStore.checkLatest();
  // 源列表依赖版本号，拿到后再加载
  if (!ytDlpStore.sources.length) void refreshYtDlpSources();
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
  revealTab(activeTab.value);
  // 先拉镜像清单，之后才能把配置里的 id 解析成实际前缀
  await Promise.all([configStore.loadConfig(), loadGithubMirrors()]);
  host.value = configStore.config.host || '127.0.0.1';
  token.value = configStore.token || localStorage.getItem('token') || '';

  // 如果代理模式未设置，初始化为 disabled
  if (!configStore.config.proxyMode) {
    configStore.config.proxyMode = 'disabled';
  }

  void loadFfmpegStatus();
  void loadYtDlpStatus();
  void loadStorage();
  void accountsStore.load();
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
/* 「已配置」标记：明文凭据不下发，只提示存在 */
.configured-badge {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background-color: color-mix(in srgb, var(--status-success-text) 14%, transparent);
  color: var(--status-success-text);
  font-size: 10px;
  font-weight: 500;
  vertical-align: middle;
}

.config-tabs {
  display: flex;
  gap: 4px;
  margin-bottom: 16px;
  padding: 4px;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
  background-color: var(--surface);
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.config-tabs::-webkit-scrollbar {
  display: none;
}

.config-tab {
  position: relative;
  display: inline-flex;
  flex: 1 0 auto;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.config-tab:hover {
  background-color: var(--surface-2);
  color: var(--ink);
}

.config-tab.active {
  background-image: linear-gradient(135deg, color-mix(in srgb, var(--brand) 16%, var(--surface)), var(--surface));
  color: var(--brand);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--brand) 28%, transparent),
    0 4px 12px -8px rgb(var(--brand-rgb) / 0.5);
}

.config-tab .tab-icon {
  font-size: 12px;
  opacity: 0.8;
}

.config-tab .tab-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 999px;
}

.config-tab .tab-dot.is-ok {
  background-color: var(--status-active);
}

.config-tab .tab-dot.is-warning {
  background-color: var(--status-pending);
}

@media (max-width: 640px) {
  .config-tabs {
    margin-bottom: 12px;
  }

  .config-tab {
    padding: 0 12px;
  }
}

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
