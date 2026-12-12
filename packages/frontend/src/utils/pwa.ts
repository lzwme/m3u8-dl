import { ref } from 'vue';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const pwaInstallAvailable = ref(false);
export const pwaInstalled = ref(false);
export const pwaOnline = ref(true);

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
  if (!installPrompt) return false;
  const promptEvent = installPrompt;
  installPrompt = null;
  pwaInstallAvailable.value = false;
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice.outcome === 'accepted';
}
