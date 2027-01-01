<template>
  <Layout>
    <PageHeader :title="$t('subscriptions.title')" :description="$t('subscriptions.subtitle')" />
    <div class="space-y-6">
      <div class="card p-6">
        <h2 class="text-base font-semibold mb-6">{{ $t('subscriptions.add') }}</h2>
        <form class="grid grid-cols-1 md:grid-cols-2 gap-4" @submit.prevent="addSubscription">
          <div>
            <label class="field-label">{{ $t('subscriptions.name') }}</label>
            <input v-model="form.name" class="field" :placeholder="$t('subscriptions.namePlaceholder')" />
          </div>
          <div>
            <label class="field-label">{{ $t('subscriptions.interval') }}</label>
            <input v-model.number="form.intervalMinutes" type="number" min="1" class="field" />
          </div>
          <div class="md:col-span-2">
            <label class="field-label">{{ $t('subscriptions.url') }}</label>
            <input v-model="form.url" type="url" required class="field font-mono text-xs"
              :placeholder="$t('subscriptions.urlPlaceholder')" />
          </div>
          <div>
            <label class="field-label">{{ $t('subscriptions.subUrlRegex') }}</label>
            <input v-model="form.subUrlRegex" class="field font-mono text-xs"
              :placeholder="$t('subscriptions.subUrlRegexPlaceholder')" />
            <p class="field-hint">{{ $t('subscriptions.subUrlRegexHint') }}</p>
          </div>
          <div>
            <label class="field-label">{{ $t('newDownload.saveDir') }}</label>
            <input v-model="form.saveDir" class="field" :placeholder="configStore.config.saveDir" />
          </div>
          <div>
            <label class="field-label">{{ $t('newDownload.account') }}</label>
            <select v-model="form.accountId" class="field">
              <option value="">{{ $t('newDownload.accountAuto') }}</option>
              <option v-for="account in accountsStore.accounts" :key="account.id" :value="account.id">
                {{ $t('account.displayName', { label: account.label, site: account.site }) }} · {{ $t(`account.status.${account.status}`)
                }}{{ account.isDefault ? ` · ${$t('account.defaultBadge')}` : '' }}
              </option>
            </select>
            <p class="field-hint">{{ $t('subscriptions.accountHint') }}</p>
          </div>
          <div class="md:col-span-2 flex justify-end">
            <button type="submit" class="btn btn-primary" :disabled="adding || !form.url.trim()">
              {{ adding ? $t('subscriptions.adding') : $t('subscriptions.addAndCheck') }}
            </button>
          </div>
        </form>
      </div>

      <div class="card p-6">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-base font-semibold">{{ $t('subscriptions.list') }}</h2>
          <button class="btn btn-secondary" @click="loadSubscriptions">{{ $t('common.refresh') }}</button>
        </div>
        <p v-if="!subscriptions.length" class="text-sm text-hint py-8 text-center">{{ $t('subscriptions.empty') }}</p>
        <div v-else class="space-y-3">
          <div v-for="item in subscriptions" :key="item.id" class="border border-gray-100 rounded-lg p-4 space-y-3">
            <div class="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h3 class="font-medium truncate">{{ item.name }}</h3>
                  <span class="badge" :class="item.enabled ? 'badge-active' : 'badge-warning'">
                    {{ item.enabled ? $t('subscriptions.enabled') : $t('subscriptions.disabled') }}
                  </span>
                </div>
                <p class="text-xs text-hint break-all mt-1">{{ item.url }}</p>
              </div>
              <div class="flex flex-wrap gap-2 shrink-0">
                <button class="btn btn-secondary" :disabled="checkingId === item.id" @click="checkSubscription(item.id)">
                  {{ checkingId === item.id ? $t('subscriptions.checking') : $t('subscriptions.checkNow') }}
                </button>
                <button class="btn btn-secondary" @click="toggleSubscription(item)">
                  {{ item.enabled ? $t('subscriptions.disable') : $t('subscriptions.enable') }}
                </button>
                <button class="btn btn-secondary text-status-error" @click="removeSubscription(item)">
                  {{ $t('common.delete') }}
                </button>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-gray-600">
              <span>{{ $t('subscriptions.intervalValue', { count: item.intervalMinutes }) }}</span>
              <span>{{ $t('subscriptions.knownCount', { count: item.knownUrls.length }) }}</span>
              <span>{{ $t('subscriptions.lastCheck') }}: {{ formatTime(item.lastCheckAt) }}</span>
            </div>
            <p v-if="accountLabel(item.options?.accountId)" class="text-xs text-hint">
              {{ $t('newDownload.account') }}: {{ accountLabel(item.options?.accountId) }}
            </p>
            <p v-if="item.lastError" class="text-xs text-status-error break-all">{{ item.lastError }}</p>
          </div>
        </div>
      </div>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Subscription, SubscriptionCheckResult } from '@lzwme/m3u8-dl/contract';
import Layout from '@/components/Layout.vue';
import PageHeader from '@/components/PageHeader.vue';
import { useAccountsStore } from '@/stores/accounts';
import { useConfigStore } from '@/stores/config';
import { get, post, request } from '@/utils/request';
import { toast } from '@/utils/toast';

const { t } = useI18n();
const configStore = useConfigStore();
const accountsStore = useAccountsStore();
const subscriptions = ref<Subscription[]>([]);
const adding = ref(false);
const checkingId = ref('');
const form = reactive({ name: '', url: '', subUrlRegex: '', intervalMinutes: 60, saveDir: '', accountId: '' });

/** 账号展示名；未指定时表示按域名自动匹配 */
function accountLabel(id?: string) {
  if (!id) return '';
  const account = accountsStore.accounts.find(item => item.id === id);
  return account ? t('account.displayName', { label: account.label, site: account.site }) : id;
}

async function loadSubscriptions() {
  const result = await get<Subscription[]>('/api/subscriptions');
  if (result.code === 0) subscriptions.value = result.data || [];
}

async function addSubscription() {
  adding.value = true;
  try {
    const result = await post<Subscription>('/api/subscriptions', {
      name: form.name,
      url: form.url,
      subUrlRegex: form.subUrlRegex,
      intervalMinutes: form.intervalMinutes,
      options: {
        saveDir: form.saveDir || configStore.config.saveDir,
        headers: configStore.config.headers || '',
        quality: 'best',
        // 留空表示按域名自动匹配账号库
        accountId: form.accountId || undefined,
      },
    });
    if (result.code || !result.data) {
      toast({ text: result.message || t('subscriptions.addFailed'), type: 'error' });
      return;
    }
    form.name = '';
    form.url = '';
    form.subUrlRegex = '';
    await loadSubscriptions();
    await checkSubscription(result.data.id);
  } finally {
    adding.value = false;
  }
}

async function checkSubscription(id: string) {
  checkingId.value = id;
  try {
    const result = await post<SubscriptionCheckResult>(`/api/subscriptions/${id}/check`);
    if (result.code) toast({ text: result.message || t('subscriptions.checkFailed'), type: 'error' });
    else toast({ text: t('subscriptions.checkResult', { ...(result.data || { found: 0, added: 0 }) }), type: 'success' });
    await loadSubscriptions();
  } finally {
    checkingId.value = '';
  }
}

async function toggleSubscription(item: Subscription) {
  const result = await request(`/api/subscriptions/${item.id}`, { method: 'PATCH', body: { enabled: !item.enabled } });
  if (result.code) toast({ text: result.message || t('subscriptions.updateFailed'), type: 'error' });
  await loadSubscriptions();
}

async function removeSubscription(item: Subscription) {
  if (!window.confirm(t('subscriptions.deleteConfirm', { name: item.name }))) return;
  const result = await request(`/api/subscriptions/${item.id}`, { method: 'DELETE' });
  if (result.code) toast({ text: result.message || t('subscriptions.deleteFailed'), type: 'error' });
  await loadSubscriptions();
}

function formatTime(value?: number) {
  return value ? new Date(value).toLocaleString() : '-';
}

onMounted(async () => {
  if (!configStore.config.saveDir) await configStore.loadConfig();
  form.saveDir = configStore.config.saveDir;
  await Promise.all([loadSubscriptions(), accountsStore.load()]);
});
</script>
