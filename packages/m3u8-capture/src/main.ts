import { initHooks, observeNetworkRequests, scanPageForMedias } from './hooks';
import { t } from './i18n';
import { addMediaLink, mediaLinks } from './media';
import { initSiteRules } from './site-rules';
import type { LinkData } from './types';
import { hidePanel, showAccountImport, updateUI } from './ui';
import { isInIframeMode, shouldExcludePageUrl } from './utils';

/** 初始化 */
function init(): void {
  // 检查当前页面是否应该被排除
  if (shouldExcludePageUrl()) return;

  // 在非 iframe 模式下，监听来自子 iframe 的链接消息
  if (!isInIframeMode) {
    window.addEventListener('message', event => {
      if (import.meta.env.DEV) console.log('receive link from top window', event.data);
      if (event.data && event.data.type === 'm3u8-capture-link' && event.data.data) {
        const linkData: LinkData = event.data.data;
        addMediaLink(linkData.url, linkData.title, linkData.headers);
      }
    });
  }

  initHooks();
  observeNetworkRequests();

  // 站点规则：先用本地缓存，后台从 WebUI 刷新；规则变化后重新扫描使新规则生效
  void initSiteRules().then(changed => {
    if (changed && document.body && !shouldExcludePageUrl()) scanPageForMedias();
  });

  /** 等待 DOM 加载完成后创建 UI */
  const initUI = () => {
    if (import.meta.env.DEV) console.log('initUI', isInIframeMode, shouldExcludePageUrl());
    // 再次检查（可能在 DOM 加载期间 URL 变化了）
    if (shouldExcludePageUrl()) return;

    // 如果在 iframe 模式，不创建任何 UI
    if (isInIframeMode) return scanPageForMedias();

    if (document.body) {
      scanPageForMedias();
      // 如果有链接，updateUI 会触发 showPanel，进而创建 UI
      if (mediaLinks.size > 0) updateUI();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    setTimeout(initUI, 100);
  }

  // 监听页面变化（SPA 应用）：路由切换时即时响应，无需等定时扫描
  let lastUrl = location.href;
  new MutationObserver(() => {
    const url = location.href;
    if (url !== lastUrl) {
      lastUrl = url;

      if (shouldExcludePageUrl()) {
        hidePanel();
        return;
      }
      setTimeout(() => scanPageForMedias(), 1000);
    }
  }).observe(document, { subtree: true, childList: true });

  // 定期扫描页面（捕获动态加载的内容）
  setInterval(() => {
    if (document.body && !shouldExcludePageUrl()) scanPageForMedias();
  }, 5000);

  // 扩展菜单入口：无需先打开面板即可导入登录态
  if (!isInIframeMode && typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand(t('main.menuImport'), () => void showAccountImport());
  }
}

init();
