import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { DownloadConfig } from '@/types/config';
import { headersToText } from '@/utils/headers';
import { fetchConfig, updateConfig as updateConfigApi } from '@/utils/request';

export const useConfigStore = defineStore('config', () => {
  const config = ref<DownloadConfig>({
    threadNum: 0,
    maxSpeed: 0,
    saveDir: '',
    delCache: true,
    convert: true,
    filterAds: true,
    showPreview: true,
    showLocalPlay: true,
    maxDownloads: 3,
    cacheRetentionDays: 0,
    maxFailedRatio: 0,
    notifyType: '',
    notifyEvents: 'all',
    notifyWebhookUrl: '',
    notifyBarkUrl: '',
    notifyTelegramToken: '',
    notifyTelegramChatId: '',
    notifyFeishuUrl: '',
    notifyWecomUrl: '',
    ffmpegPath: '',
    ytDlpPath: '',
    downloadBackend: 'builtin',
    aria2RpcUrl: 'http://127.0.0.1:6800/jsonrpc',
    aria2Secret: '',
    // 通用 GitHub 下载加速前缀（旧字段 ffmpegMirrorPrefix 由服务端兼容读取）
    githubMirrorPrefix: '',
    ffmpegMirrorPrefix: '',
    // 全局默认请求头，新建任务时自动带上
    headers: '',
    // 代理配置默认值
    proxyMode: 'disabled',
    proxyUrl: '',
    noProxy: '', // NO_PROXY 默认值
    // 侧栏中隐藏的导航项 key
    sidebarHiddenItems: [],
    // 服务监听地址：127.0.0.1 仅本机，0.0.0.0 局域网
    host: '127.0.0.1',
    // 是否已设置访问密码（只回显布尔值）
    tokenConfigured: false,
    // 敏感字段是否已在服务端配置（明文不下发，只回显布尔值）
    sensitiveHasValue: {},
  });

  const token = ref<string>('');

  async function loadConfig() {
    try {
      const result = await fetchConfig();
      if (result && typeof result === 'object' && 'saveDir' in result) {
        Object.assign(config.value, result);
        // 兼容旧版本服务端：请求头可能是对象，统一转换为 `Key: Value` 文本
        if (result.headers && typeof result.headers !== 'string') {
          config.value.headers = headersToText(result.headers as Record<string, unknown>);
        }
        // 确保代理模式有默认值
        if (!config.value.proxyMode) {
          config.value.proxyMode = 'disabled';
        }
        // 旧版只写 ffmpegMirrorPrefix；新字段为空时用它兜底，保证加速设置不丢
        if (!config.value.githubMirrorPrefix && config.value.ffmpegMirrorPrefix) {
          config.value.githubMirrorPrefix = config.value.ffmpegMirrorPrefix;
        }
        return true;
      }
      return false;
    } catch (error) {
      console.error('加载配置失败:', error);
      return false;
    }
  }

  async function updateConfig() {
    const result = await updateConfigApi(config.value);
    return result;
  }

  return {
    config,
    token,
    loadConfig,
    updateConfig,
  };
});
