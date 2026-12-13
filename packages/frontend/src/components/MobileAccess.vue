<template>
  <section>
    <div class="mb-4 flex items-start justify-between gap-3">
      <div>
        <h3 class="section-title"><AppIcon icon="fa-qrcode" />{{ $t('about.mobileAccessTitle') }}</h3>
        <p class="field-hint mt-1">{{ $t('about.mobileAccessDescription') }}</p>
      </div>
      <span v-if="!pwaOnline" class="offline-badge">{{ $t('about.offline') }}</span>
    </div>

    <div class="access-layout">
      <div class="qr-frame">
        <QrcodeVue
          v-if="selectedUrl"
          :key="selectedUrl"
          :value="selectedUrl"
          :size="192"
          level="M"
          render-as="svg"
          :margin="2"
          :aria-label="$t('about.mobileAccessQrLabel')"
          role="img"
        />
        <div v-else class="qr-empty">
          <AppIcon icon="fa-wifi" />
          <span>{{ $t('about.mobileAccessUnavailable') }}</span>
        </div>
      </div>

      <div class="min-w-0 space-y-4">
        <div>
          <label class="field-label" for="mobile-access-url">{{ $t('about.mobileAccessAddress') }}</label>
          <select v-if="accessUrls.length > 1" id="mobile-access-url" v-model="selectedUrl" class="field font-mono text-xs">
            <option v-for="url in accessUrls" :key="url" :value="url">{{ url }}</option>
          </select>
          <p v-else class="access-address">{{ selectedUrl || $t('about.mobileAccessUnavailableHint') }}</p>
        </div>

        <div class="flex flex-wrap gap-2">
          <button class="btn btn-secondary" type="button" :disabled="!selectedUrl" @click="copyAddress">
            <AppIcon icon="fa-copy" />{{ $t('about.mobileAccessCopy') }}
          </button>
          <a v-if="selectedUrl" :href="selectedUrl" target="_blank" rel="noopener" class="btn btn-secondary">
            <AppIcon icon="fa-external-link-alt" />{{ $t('about.mobileAccessOpen') }}
          </a>
        </div>
        <p class="field-hint">{{ $t('about.mobileAccessTokenHint') }}</p>

        <div class="install-panel">
          <h4 class="text-sm font-semibold">{{ $t('about.pwaInstallTitle') }}</h4>
          <p v-if="pwaInstalled" class="field-hint install-status"><AppIcon icon="fa-check-circle" />{{ $t('about.pwaInstalled') }}</p>
          <button
            v-else-if="pwaInstallAvailable && pwaInstallPossible"
            class="btn btn-primary w-fit"
            type="button"
            @click="install"
          >
            <AppIcon icon="fa-download" />{{ $t('about.pwaInstall') }}
          </button>
          <p v-else-if="pwaInstallPossible" class="field-hint">{{ $t('about.pwaInstallHint') }}</p>
          <p v-else class="field-hint install-warning">
            <AppIcon icon="fa-exclamation-triangle" />{{ $t('about.pwaInsecureContext') }}
          </p>
          <p v-if="!pwaSecureContext" class="field-hint">{{ $t('about.pwaSecureHint') }}</p>
          <p class="field-hint">{{ $t('about.pwaOfflineHint') }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import QrcodeVue from 'qrcode.vue';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useServerStore } from '@/stores/server';
import { copyToClipboard } from '@/utils/clipboard';
import { pwaInstallAvailable, pwaInstallPossible, pwaInstalled, pwaOnline, pwaSecureContext, promptPwaInstall } from '@/utils/pwa';
import { toast } from '@/utils/toast';

const { t } = useI18n();
const serverStore = useServerStore();
const selectedUrl = ref('');

function isUsableUrl(value: string) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !['localhost', '0.0.0.0', '::', '[::]', '::1', '[::1]'].includes(hostname) &&
      !hostname.startsWith('127.') &&
      !hostname.startsWith('169.254.') &&
      !hostname.startsWith('[fe80:') &&
      !hostname.endsWith('.localhost')
    );
  } catch {
    return false;
  }
}

const accessUrls = computed(() => {
  const detected = (serverStore.serverInfo.accessUrls || []).filter(isUsableUrl);
  const urls = [...new Set(detected)];
  if (!urls.length && isUsableUrl(window.location.origin)) urls.push(window.location.origin);
  return urls.sort((a, b) => Number(b === window.location.origin) - Number(a === window.location.origin));
});

watch(
  accessUrls,
  urls => {
    if (!urls.includes(selectedUrl.value)) selectedUrl.value = urls[0] || '';
  },
  { immediate: true },
);

async function copyAddress() {
  if (!selectedUrl.value) return;
  try {
    await copyToClipboard(selectedUrl.value);
    toast({ text: t('toast.copySuccess'), type: 'success' });
  } catch {
    toast({ text: t('toast.copyFailed'), type: 'error' });
  }
}

async function install() {
  await promptPwaInstall();
}
</script>

<style scoped>
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 18px;
  font-weight: 600;
  color: var(--ink);
}

.access-layout {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.qr-frame {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 224px;
  height: 224px;
  padding: 16px;
  color: #111827;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 14px;
}

.qr-empty {
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  text-align: center;
  font-size: 13px;
  color: #4b5563;
}

.access-address {
  min-height: 42px;
  padding: 10px 12px;
  overflow-wrap: anywhere;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--ink);
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.install-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.install-status {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--accent-emerald-text);
}

.install-warning {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  color: var(--accent-amber-text);
}

.offline-badge {
  flex: none;
  padding: 3px 8px;
  font-size: 12px;
  color: var(--accent-amber-text);
  background: color-mix(in srgb, var(--accent-amber) 12%, transparent);
  border-radius: 999px;
}

@media (max-width: 639px) {
  .access-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .qr-frame {
    justify-self: center;
  }
}
</style>
