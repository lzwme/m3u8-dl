<template>
  <Layout @new-download="() => {}">
    <PageHeader :title="$t('about.title')" :description="$t('about.subtitle')" />
    <div class="card p-6">
      <div class="space-y-6">
        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.projectInfo') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg">
            <p class="text-gray-600 mb-2"><strong>{{ $t('about.license') }}：</strong>MIT</p>
            <p class="text-gray-600 mb-2">
              <strong>{{ $t('about.author') }}：</strong
              ><a href="https://lzw.me" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600"
                >renxia</a
              >
            </p>
            <p class="text-gray-600 mb-2">
              <strong>{{ $t('about.github') }}：</strong>
              <a
                href="https://github.com/lzwme/m3u8-dl.git"
                target="_blank"
                rel="noopener"
                class="text-blue-500 hover:text-blue-600"
                >https://github.com/lzwme/m3u8-dl.git</a
              >
            </p>
            <p class="text-gray-600">
              <strong>{{ $t('about.issues') }}：</strong>
              <a
                href="https://github.com/lzwme/m3u8-dl/issues"
                target="_blank"
                rel="noopener"
                class="text-blue-500 hover:text-blue-600"
              >
                https://github.com/lzwme/m3u8-dl/issues</a
              >
            </p>
            <p class="text-gray-600">
              <strong>{{ $t('about.currentVersion') }}：</strong>
              <a
                href="https://github.com/lzwme/m3u8-dl/releases"
                target="_blank"
                rel="noopener"
                class="text-blue-500 hover:text-blue-600"
              >
                {{ serverInfo.version }}</a
              >
            </p>
            <p class="text-gray-600">
              <strong>{{ $t('about.checkVersion') }}：</strong>
              <button
                v-if="!serverInfo.appUpdateMessage"
                @click="handleCheckVersion"
                class="px-2 py-1 text-sm bg-green-600 hover:bg-green-700 text-white rounded inline-flex items-center"
              >
                <AppIcon icon="fa-check" class="mr-1" />{{ $t('about.checkVersion') }}
              </button>
              <span v-if="serverInfo.newVersion" class="text-red-600 ml-2"
                >{{ $t('about.newVersionFound', { version: serverInfo.newVersion }) }}</span
              >
              <span v-if="serverInfo.appUpdateMessage" class="text-green-600">{{
                serverInfo.appUpdateMessage
              }}</span>
            </p>
          </div>
        </div>

        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.projectDescription') }}</h3>
          <p class="text-gray-600">
            <a
              href="https://github.com/lzwme/m3u8-dl"
              target="_blank"
              rel="noopener"
              class="text-blue-500 hover:text-blue-600"
              >@lzwme/m3u8-dl</a
            >
            {{ $t('about.projectDescriptionText') }}
          </p>
        </div>

        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.diagnostics') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg space-y-3">
            <p class="text-gray-600 text-sm">{{ $t('about.diagnosticsHint') }}</p>
            <div class="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                class="btn btn-primary inline-flex items-center gap-2"
                :disabled="exportingDiagnostics"
                @click="handleExportDiagnostics"
              >
                <AppIcon icon="fa-download" />
                {{ exportingDiagnostics ? $t('about.exportingDiagnostics') : $t('about.exportDiagnostics') }}
              </button>
              <span v-if="diagnosticsMessage" class="text-sm" :class="diagnosticsOk ? 'text-green-600' : 'text-red-600'">{{
                diagnosticsMessage
              }}</span>
            </div>
          </div>
        </div>

        <MobileAccess />

        <div>
          <h3 class="text-lg font-semibold text-gradient mb-4">{{ $t('about.features') }}</h3>

          <div class="space-y-4">
            <!-- 核心下载功能 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.coreFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.coreFeature1') }}</li>
                <li>{{ $t('about.coreFeature2') }}</li>
                <li>{{ $t('about.coreFeature3') }}</li>
                <li>{{ $t('about.coreFeature4') }}</li>
                <li>{{ $t('about.coreFeature5') }}</li>
                <li>{{ $t('about.coreFeature6') }}</li>
                <li>{{ $t('about.coreFeature7') }}</li>
                <li>{{ $t('about.coreFeature8') }}</li>
                <li>{{ $t('about.coreFeature9') }}</li>
                <li>{{ $t('about.coreFeature10') }}</li>
                <li>{{ $t('about.coreFeature11') }}</li>
                <li>{{ $t('about.coreFeature12') }}</li>
                <li>{{ $t('about.coreFeature13') }}</li>
              </ul>
            </div>

            <!-- WebUI 下载管理 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.webUIFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.webUIFeature1') }}</li>
                <li>{{ $t('about.webUIFeature2') }}</li>
                <li>{{ $t('about.webUIFeature3') }}</li>
                <li>{{ $t('about.webUIFeature4') }}</li>
                <li>{{ $t('about.webUIFeature5') }}</li>
                <li>{{ $t('about.webUIFeature6') }}</li>
                <li>{{ $t('about.webUIFeature7') }}</li>
                <li>{{ $t('about.webUIFeature8') }}</li>
                <li>{{ $t('about.webUIFeature9') }}</li>
                <li>{{ $t('about.webUIFeature10') }}</li>
                <li>{{ $t('about.webUIFeature11') }}</li>
                <li>{{ $t('about.webUIFeature12') }}</li>
              </ul>
            </div>

            <!-- 视频解析功能 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.parserFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.parserFeature1') }}</li>
                <li>{{ $t('about.parserFeature2') }}</li>
                <li>{{ $t('about.parserFeature3') }}</li>
                <li>{{ $t('about.parserFeature4') }}</li>
                <li>{{ $t('about.parserFeature5') }}</li>
                <li>{{ $t('about.parserFeature6') }}</li>
                <li>{{ $t('about.parserFeature7') }}</li>
              </ul>
            </div>

            <!-- 智能提取功能 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.extractFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.extractFeature1') }}</li>
                <li>{{ $t('about.extractFeature2') }}</li>
                <li>{{ $t('about.extractFeature3') }}</li>
              </ul>
            </div>

            <!-- 视频搜索功能 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.searchFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.searchFeature1') }}</li>
                <li>{{ $t('about.searchFeature2') }}</li>
              </ul>
            </div>

            <!-- 多种使用方式 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.usageFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.usageFeature1') }}</li>
                <li>{{ $t('about.usageFeature2') }}</li>
                <li>{{ $t('about.usageFeature3') }}</li>
                <li>{{ $t('about.usageFeature4') }}</li>
                <li>{{ $t('about.usageFeature5') }}</li>
              </ul>
            </div>

            <!-- 国际化支持 -->
            <div class="bg-gray-50 p-4 rounded-lg">
              <h4 class="text-base font-semibold text-gray-800 mb-3">{{ $t('about.i18nFeatures') }}</h4>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>{{ $t('about.i18nFeature1') }}</li>
                <li>{{ $t('about.i18nFeature2') }}</li>
              </ul>
            </div>
          </div>
        </div>

        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.installation') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg space-y-4">
            <div>
              <p class="text-gray-600 mb-2">{{ $t('about.globalInstall') }}</p>
              <pre
                class="bg-gray-800 text-gray-100 p-3 rounded-lg overflow-x-auto text-sm"
              >npm i -g @lzwme/m3u8-dl<br>m3u8dl -h</pre>
            </div>
            <div>
              <p class="text-gray-600 mb-2">{{ $t('about.useNpx') }}</p>
              <pre class="bg-gray-800 text-gray-100 p-3 rounded-lg overflow-x-auto text-sm">npx @lzwme/m3u8-dl -h</pre>
            </div>
            <div>
              <p class="text-gray-600 mb-2">{{ $t('about.desktopApp') }}</p>
              <p class="text-gray-600 mb-2 text-sm">{{ $t('about.desktopAppText') }}</p>
              <ul class="list-disc list-inside text-gray-600 space-y-1 text-sm ml-2">
                <li>
                  <a
                    :href="$t('about.desktopAppLink1')"
                    target="_blank"
                    rel="noopener"
                    class="text-blue-500 hover:text-blue-600"
                    >{{ $t('about.desktopAppLink1') }}</a
                  >
                </li>
                <li>
                  <a
                    :href="$t('about.desktopAppLink2')"
                    target="_blank"
                    rel="noopener"
                    class="text-blue-500 hover:text-blue-600"
                    >{{ $t('about.desktopAppLink2') }}</a
                  >
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.docker') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg space-y-4">
            <div>
              <p class="text-gray-600 mb-2">{{ $t('about.dockerCommand') }}</p>
              <pre
                class="bg-gray-800 text-gray-100 p-3 rounded-lg overflow-x-auto text-sm"
              >docker run -d --name m3u8dl -p 6600:6600 -v ./data:/app/data -e DS_SECRET=your-password renxia/m3u8-dl:latest</pre>
            </div>
            <div>
              <p class="text-gray-600 mb-2">{{ $t('about.dockerCompose') }}</p>
              <pre class="bg-gray-800 text-gray-100 p-3 rounded-lg overflow-x-auto text-sm">services:
  m3u8dl:
    image: renxia/m3u8-dl:latest
    volumes:
      - ./data:/app/data
    ports:
      - "6600:6600"
    environment:
      DS_HOST: "0.0.0.0"
      DS_BASE_DIR: /app/data
      DS_SAVE_DIR: /app/data/downloads
      DS_SECRET: ""
    restart: unless-stopped</pre>
            </div>
            <p class="text-gray-600 text-sm">
              {{ $t('about.dockerDeployComplete', { url: 'http://localhost:6600' }) }}
            </p>
          </div>
        </div>

        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.captureScript') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg space-y-4">
            <div>
              <p class="text-gray-600 mb-2">{{ $t('about.captureScriptDescription') }}</p>
            </div>
            <div>
              <p class="text-gray-600 mb-2 font-semibold">{{ $t('about.captureScriptInstall') }}</p>
              <ol class="list-decimal list-inside text-gray-600 space-y-2 text-sm ml-2">
                <li>
                  {{ $t('about.captureScriptInstallStep1') }}
                  <a
                    href="https://violentmonkey.github.io/"
                    target="_blank"
                    rel="noopener"
                    class="text-blue-500 hover:text-blue-600"
                    >Violentmonkey</a
                  >
                  {{ $t('about.captureScriptInstallStep1Or') }}
                  <a
                    href="https://www.tampermonkey.net/"
                    target="_blank"
                    rel="noopener"
                    class="text-blue-500 hover:text-blue-600"
                    >Tampermonkey</a
                  >
                </li>
                <li>
                  {{ $t('about.captureScriptInstallStep2') }}
                  <ul class="list-disc list-inside ml-4 mt-1 space-y-1">
                    <li>{{ $t('about.captureScriptInstallStep2a') }}</li>
                    <li>{{ $t('about.captureScriptInstallStep2b') }}</li>
                    <li>
                      {{ $t('about.captureScriptInstallStep2c') }}
                      <ul class="list-disc list-inside ml-4 mt-1 space-y-1">
                        <li>
                          {{ $t('about.captureScriptInstallStep2cOption1') }}
                          <a
                            href="https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js"
                            target="_blank"
                            rel="noopener"
                            class="text-blue-500 hover:text-blue-600"
                            >https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js</a
                          >
                          <span class="text-gray-500 text-xs ml-1">({{ $t('about.captureScriptInstallStep2cOption1Note') }})</span>
                        </li>
                        <li>
                          {{ $t('about.captureScriptInstallStep2cOption2') }}
                          <a
                            :href="`${localScriptUrl}/m3u8-capture.user.js`"
                            target="_blank"
                            rel="noopener"
                            class="text-blue-500 hover:text-blue-600"
                            >{{ localScriptUrl }}/m3u8-capture.user.js</a
                          >
                        </li>
                      </ul>
                    </li>
                  </ul>
                </li>
                <li>
                  {{ $t('about.captureScriptInstallStep3') }}
                  <ul class="list-disc list-inside ml-4 mt-1 space-y-1">
                    <li>{{ $t('about.captureScriptInstallStep3a') }}</li>
                    <li>{{ $t('about.captureScriptInstallStep3b') }}</li>
                    <li>{{ $t('about.captureScriptInstallStep3c') }}</li>
                  </ul>
                </li>
              </ol>
            </div>
            <div>
              <p class="text-gray-600 mb-2 font-semibold">{{ $t('about.captureScriptFeatures') }}</p>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm ml-2">
                <li>{{ $t('about.captureScriptFeature1') }}</li>
                <li>{{ $t('about.captureScriptFeature2') }}</li>
                <li>{{ $t('about.captureScriptFeature3') }}</li>
                <li>
                  {{ $t('about.captureScriptFeature4') }}
                  <ul class="list-disc list-inside ml-4 mt-1 space-y-1">
                    <li>{{ $t('about.captureScriptFeature4a') }}</li>
                    <li>{{ $t('about.captureScriptFeature4b') }}</li>
                  </ul>
                </li>
              </ul>
            </div>
            <div>
              <p class="text-gray-600 mb-2 font-semibold">{{ $t('about.captureScriptUsage') }}</p>
              <ol class="list-decimal list-inside text-gray-600 space-y-1.5 text-sm ml-2">
                <li>{{ $t('about.captureScriptUsageStep1') }}</li>
                <li>{{ $t('about.captureScriptUsageStep2') }}</li>
                <li>{{ $t('about.captureScriptUsageStep3') }}</li>
                <li>{{ $t('about.captureScriptUsageStep4') }}</li>
                <li>{{ $t('about.captureScriptUsageStep5') }}</li>
              </ol>
            </div>
            <div>
              <p class="text-gray-600 mb-2 font-semibold">{{ $t('about.captureScriptExcludeRules') }}</p>
              <p class="text-gray-600 mb-2 text-sm">{{ $t('about.captureScriptExcludeRulesHint') }}</p>
              <pre class="bg-gray-800 text-gray-100 p-3 rounded-lg overflow-x-auto text-sm">localhost:6600
127.0.0.1
/example\.com/
admin</pre>
            </div>
            <p class="text-gray-600 text-sm">
              {{ $t('about.captureScriptTip') }}
            </p>
          </div>
        </div>

        <!-- 鸣谢 -->
        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.credits') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg space-y-4">
            <div>
              <p class="text-gray-700 font-semibold mb-2 text-sm">{{ $t('about.creditsTools') }}</p>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>
                  <a href="https://github.com/yt-dlp/yt-dlp" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">yt-dlp</a>
                  —— {{ $t('about.creditsYtDlp') }}
                </li>
                <li>
                  <a href="https://aria2.github.io/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">aria2</a>
                  —— {{ $t('about.creditsAria2') }}
                </li>
                <li>
                  <a href="https://ffmpeg.org/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">ffmpeg</a>
                  —— {{ $t('about.creditsFfmpeg') }}
                </li>
              </ul>
            </div>
            <div>
              <p class="text-gray-700 font-semibold mb-2 text-sm">{{ $t('about.creditsLibs') }}</p>
              <ul class="list-disc list-inside text-gray-600 space-y-1.5 text-sm">
                <li>
                  <a href="https://github.com/videojs/m3u8-parser" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">m3u8-parser</a>
                  —— {{ $t('about.creditsM3u8Parser') }}
                </li>
                <li>
                  <a href="https://github.com/video-dev/hls.js" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">hls.js</a>
                  /
                  <a href="https://github.com/zhw2590582/ArtPlayer" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">ArtPlayer</a>
                  —— {{ $t('about.creditsPlayer') }}
                </li>
                <li>
                  <a href="https://vuejs.org/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">Vue</a>
                  /
                  <a href="https://vitejs.dev/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">Vite</a>
                  /
                  <a href="https://pinia.vuejs.org/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">Pinia</a>
                  —— {{ $t('about.creditsFrontend') }}
                </li>
                <li>
                  <a href="https://expressjs.com/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">Express</a>
                  /
                  <a href="https://github.com/websockets/ws" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">ws</a>
                  —— {{ $t('about.creditsServer') }}
                </li>
                <li>
                  <a href="https://www.electronjs.org/" target="_blank" rel="noopener" class="text-blue-500 hover:text-blue-600">Electron</a>
                  —— {{ $t('about.creditsElectron') }}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <!-- 免责声明 -->
        <div>
          <h3 class="text-lg font-semibold text-gradient mb-2">{{ $t('about.disclaimer') }}</h3>
          <div class="bg-gray-50 p-4 rounded-lg">
            <p class="text-gray-700 font-semibold mb-2 text-sm">{{ $t('about.disclaimerLead') }}</p>
            <ol class="list-decimal list-inside text-gray-600 space-y-1.5 text-sm">
              <li>{{ $t('about.disclaimer1') }}</li>
              <li>{{ $t('about.disclaimer2') }}</li>
              <li>{{ $t('about.disclaimer3') }}</li>
              <li>{{ $t('about.disclaimer4') }}</li>
              <li>{{ $t('about.disclaimer5') }}</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  </Layout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import Layout from '@/components/Layout.vue';
import MobileAccess from '@/components/MobileAccess.vue';
import PageHeader from '@/components/PageHeader.vue';
import { useServerStore } from '@/stores/server';
import { useVersionCheck } from '@/composables/useVersionCheck';
import { formatSpeed, formatSize } from '@/utils/format';
import { downloadDiagnostics } from '@/utils/request';

const { t } = useI18n();
const serverStore = useServerStore();
const serverInfo = computed(() => serverStore.serverInfo);
const { checkNewVersion } = useVersionCheck();
const localScriptUrl = computed(() => window.location.origin);
const exportingDiagnostics = ref(false);
const diagnosticsMessage = ref('');
const diagnosticsOk = ref(true);

async function handleCheckVersion() {
  await checkNewVersion(true);
}

async function handleExportDiagnostics() {
  if (exportingDiagnostics.value) return;
  exportingDiagnostics.value = true;
  diagnosticsMessage.value = '';
  try {
    const result = await downloadDiagnostics();
    diagnosticsOk.value = result.ok;
    diagnosticsMessage.value = result.ok
      ? t('about.exportDiagnosticsSuccess', { filename: result.filename || '' })
      : t('about.exportDiagnosticsFailed', { error: result.message || '' });
  } finally {
    exportingDiagnostics.value = false;
  }
}

onMounted(() => {
  if (window.electron) {
    const ipc = window.electron.ipc;
    ipc.on('downloadProgress', (data: any) => {
      console.log('downloadProgress', data);
      serverStore.updateServerInfo({
        appUpdateMessage: `下载中：${Number(data.percent).toFixed(2)}% [${formatSpeed(data.bytesPerSecond)}] [${formatSize(data.transferred)}/${formatSize(data.total)}]`,
      });
    });
  }
});
</script>
