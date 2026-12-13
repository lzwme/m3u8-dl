import { computed, ref } from 'vue';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const pwaInstallAvailable = ref(false);
export const pwaInstalled = ref(false);
export const pwaOnline = ref(true);

/**
 * 当前页面是否处于安全上下文（`https` 或 `localhost`）。
 *
 * 局域网的 `http://<LAN-IP>` 不是安全上下文：Service Worker、安装提示都不可用。
 */
export const pwaSecureContext = ref(typeof window !== 'undefined' && window.isSecureContext);

/**
 * 是否具备 PWA 安装的前提条件。
 *
 * `beforeinstallprompt` 只会在安全上下文中触发，因此非安全上下文下永远拿不到安装提示。
 */
export const pwaInstallPossible = computed(() => pwaSecureContext.value && !pwaInstalled.value);

let installPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;

function detectInstalled() {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  pwaInstalled.value = window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true;
}

export function initPwa() {
  if (initialized) return;
  initialized = true;

  detectInstalled();
  pwaSecureContext.value = window.isSecureContext;
  pwaOnline.value = navigator.onLine;
  window.addEventListener('online', () => (pwaOnline.value = true));
  window.addEventListener('offline', () => (pwaOnline.value = false));
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event as BeforeInstallPromptEvent;
    pwaInstallAvailable.value = true;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    pwaInstallAvailable.value = false;
    pwaInstalled.value = true;
  });
  window.matchMedia('(display-mode: standalone)').addEventListener('change', detectInstalled);

  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js').catch(error => console.warn('[PWA] Service Worker registration failed:', error));
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

export async function promptPwaInstall() {
  if (!installPrompt || !pwaInstallPossible.value) return false;
  const promptEvent = installPrompt;
  installPrompt = null;
  pwaInstallAvailable.value = false;
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice.outcome === 'accepted';
}
