/// <reference path="./global.d.ts" />

import { detectAccountSite, type ImportAccountResult, importAccountToWebUI } from './account';
import { t } from './i18n';
import { getMediaTitle, mediaLinks, removeMediaLink } from './media';
import {
  getAutoCloseWebui,
  getAutoStart,
  getCaptureHeaders,
  getExcludeUrls,
  getMediaExtList,
  getPanelPosition,
  getPanelVisible,
  getPostDownload,
  getTitleReplaceRules,
  getWebuiToken,
  getWebuiUrl,
  setAutoCloseWebui,
  setAutoStart,
  setCaptureHeaders,
  setExcludeUrls,
  setMediaExtList,
  setPanelPosition,
  setPanelVisible,
  setPostDownload,
  setTitleReplaceRules,
  setWebuiToken,
  setWebuiUrl,
} from './storage';
import { ICONS, UI_STYLES } from './styles';
import { initSwalCSS, initTailwindCSS, loadSwal } from './swal';
import type { DragOffset, EventCoordinates, LinkData } from './types';
import { applyTitleReplaceRules, copyToClipboard, escapeHtml, getEventCoordinates, headersToString, isInIframeMode } from './utils';
import { checkWebuiConnection, postDownloadList } from './webui';

// UI 相关变量
let shadowHost: HTMLElement | null = null;
let shadowRoot: ShadowRoot | null = null;
let panelElement: HTMLElement | null = null;
let toggleButton: HTMLElement | null = null;
let toggleButtonBadge: HTMLElement | null = null;
let isPanelVisible = getPanelVisible();
let isDragging = false;
const dragOffset: DragOffset = { x: 0, y: 0 };
let isToggleButtonDragging = false;
const toggleButtonDragOffset: DragOffset = { x: 0, y: 0 };
let toggleButtonClickStartPos: EventCoordinates = { x: 0, y: 0 };
let toggleButtonHasMoved = false;
let toggleButtonAnimationFrame: number | null = null;
const toggleButtonCurrentPos: EventCoordinates = { x: 0, y: 0 };
/** 已渲染的列表项 DOM，按归一化 URL 索引；增量更新避免整表重建导致滚动跳动与点击落空 */
const renderedItems = new Map<string, HTMLElement>();
let renderScheduled = false;
let selectionMode = false;
const selectedKeys = new Set<string>();
let searchText = '';
let typeFilter = '';

/** 创建 Shadow DOM 容器（样式隔离） */
function createShadowHost(): ShadowRoot | null {
  if (shadowHost) return shadowRoot;

  // 创建宿主元素
  shadowHost = document.createElement('div');
  shadowHost.id = 'm3u8-capture-shadow-host';
  // 使用覆盖整个视口的容器，但 pointer-events: none，让子元素可以接收事件
  shadowHost.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; z-index: 9999999;';
  document.body.appendChild(shadowHost);

  // 创建 Shadow DOM
  shadowRoot = shadowHost.attachShadow({ mode: 'open' });

  const swalContainer = document.createElement('div');
  swalContainer.id = 'm3u8-capture-swal-container';
  shadowRoot.appendChild(swalContainer);

  initSwalCSS(shadowRoot!, swalContainer);
  initTailwindCSS(shadowRoot!);

  // 设计系统在 Tailwind 与 SweetAlert2 之后注入，统一覆盖其默认外观
  const style = document.createElement('style');
  style.textContent = UI_STYLES;
  shadowRoot.appendChild(style);
  loadSwal();

  const toastEl = document.createElement('div');
  toastEl.id = 'm3u8-capture-toast';
  toastEl.setAttribute('role', 'status');
  shadowRoot.appendChild(toastEl);

  return shadowRoot;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
/** 轻量提示，替代保存后的长时弹窗 */
function showToast(message: string): void {
  const el = shadowRoot?.getElementById('m3u8-capture-toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/** 创建圆形切换按钮（隐藏时显示） */
export function createToggleButton(): void {
  if (toggleButton || isInIframeMode) return;

  const root = createShadowHost();
  if (!root) return;

  toggleButton = document.createElement('div');
  toggleButton.id = 'm3u8-capture-toggle-btn';
  toggleButton.style.cssText = 'bottom: 30vh; right: 20px; z-index: 99998;';
  toggleButton.className = `mc-fab ${isPanelVisible ? 'hidden' : ''}`;
  toggleButton.setAttribute('role', 'button');
  toggleButton.setAttribute('tabindex', '0');
  toggleButton.setAttribute('aria-label', t('ui.toggleHint'));
  toggleButton.innerHTML = ICONS.brand;

  // 创建数量徽章
  toggleButtonBadge = document.createElement('span');
  toggleButtonBadge.id = 'm3u8-capture-toggle-badge';
  toggleButtonBadge.className = 'mc-fab-badge hidden';
  toggleButtonBadge.textContent = '0';
  toggleButton.appendChild(toggleButtonBadge);

  // 统一的拖动开始处理（支持鼠标和触摸）
  const handleDragStart = (e: Event) => {
    if (!toggleButton) return;
    isToggleButtonDragging = true;
    toggleButtonHasMoved = false;
    const coords = getEventCoordinates(e as MouseEvent | TouchEvent);
    toggleButtonClickStartPos = { x: coords.x, y: coords.y };
    const rect = toggleButton.getBoundingClientRect();
    toggleButtonDragOffset.x = coords.x - rect.left;
    toggleButtonDragOffset.y = coords.y - rect.top;

    // 保存当前实际位置（考虑可能存在的 transform）
    toggleButtonCurrentPos.x = rect.left;
    toggleButtonCurrentPos.y = rect.top;

    // 清除之前的 transform，使用 left/top 作为基准
    const computedStyle = window.getComputedStyle(toggleButton);
    if (computedStyle.transform && computedStyle.transform !== 'none') {
      toggleButton.style.transform = 'none';
      toggleButton.style.left = `${rect.left}px`;
      toggleButton.style.top = `${rect.top}px`;
      toggleButton.style.right = 'auto';
      toggleButton.style.bottom = 'auto';
    }

    toggleButton.classList.add('is-dragging');
    toggleButton.style.transition = 'none'; // 拖动时禁用过渡动画
    e.preventDefault();
    e.stopPropagation();
  };

  // 鼠标事件
  toggleButton.addEventListener('mousedown', handleDragStart);
  // 触摸事件
  toggleButton.addEventListener('touchstart', handleDragStart, { passive: false });
  // 点击事件（桌面端）
  toggleButton.addEventListener('click', () => {
    if (!toggleButtonHasMoved) showPanel();
  });
  toggleButton.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      showPanel();
    }
  });
  // 触摸结束事件（移动端点击处理）
  toggleButton.addEventListener(
    'touchend',
    (e: Event) => {
      // 如果移动距离很小，认为是点击
      if (isToggleButtonDragging && !toggleButtonHasMoved) {
        e.preventDefault();
        e.stopPropagation();
        showPanel();
      }
    },
    { passive: false }
  );

  root.appendChild(toggleButton);

  // 初始化徽章数量
  updateToggleButtonBadge();
}

/** 更新切换按钮的数量徽章 */
export function updateToggleButtonBadge(): void {
  if (!toggleButtonBadge || isInIframeMode || !mediaLinks) return;

  const count = mediaLinks.size;
  const text = count > 0 ? (count > 99 ? '99+' : count.toString()) : '';
  if (text === toggleButtonBadge.textContent && !toggleButtonBadge.classList.contains('hidden')) return;
  toggleButtonBadge.textContent = text;
  toggleButtonBadge.classList.toggle('hidden', count === 0);
  if (count > 0) {
    toggleButtonBadge.classList.remove('pop');
    void toggleButtonBadge.offsetWidth;
    toggleButtonBadge.classList.add('pop');
  }
}

let panelLeaveTimer: ReturnType<typeof setTimeout> | null = null;

/** 显示面板 */
export function showPanel(): void {
  if (isInIframeMode || !createUI()) return;

  isPanelVisible = true;
  setPanelVisible(true);
  if (panelLeaveTimer) {
    clearTimeout(panelLeaveTimer);
    panelLeaveTimer = null;
  }
  if (panelElement) {
    panelElement.style.display = 'flex';
    panelElement.classList.remove('panel-leave', 'panel-enter');
    void panelElement.offsetWidth;
    panelElement.classList.add('panel-enter');
  }
  if (toggleButton) toggleButton.classList.add('hidden');
}

/** 隐藏面板 */
export function hidePanel(): void {
  if (isInIframeMode) return;
  isPanelVisible = false;
  setPanelVisible(false);
  if (panelElement) {
    panelElement.classList.remove('panel-enter');
    panelElement.classList.add('panel-leave');
    if (panelLeaveTimer) clearTimeout(panelLeaveTimer);
    panelLeaveTimer = setTimeout(() => {
      if (!isPanelVisible && panelElement) panelElement.style.display = 'none';
      panelLeaveTimer = null;
    }, 200);
  }

  if (toggleButton) toggleButton.classList.remove('hidden');
  else createToggleButton();
  updateToggleButtonBadge();
}

/** 清空列表 */
export function clearList(): void {
  const swal = window.Swal;
  if (!swal) return;

  swal
    .fire({
      title: t('ui.clearTitle'),
      text: t('ui.clearText'),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: t('ui.ok'),
      cancelButtonText: t('ui.cancel'),
    })
    .then((result: { isConfirmed: boolean }) => {
      if (result.isConfirmed && mediaLinks) {
        mediaLinks.clear();
        selectedKeys.clear();
        updateUI();
      }
    });
}

/** 创建主 UI 面板 */
function createUI(): HTMLElement | null {
  if (!document.body || isInIframeMode) return null;
  if (panelElement) return panelElement;

  const root = createShadowHost();
  if (!root) return null;

  const panel = document.createElement('div');
  panel.id = 'm3u8-capture-panel';

  // 恢复保存的位置
  const savedPos = getPanelPosition();
  const defaultStyle: { left?: string; top?: string; right?: string } =
    savedPos && window.innerWidth > 768
      ? {
          left: `${Math.max(0, Math.min(savedPos.x, window.innerWidth - 450))}px`,
          top: `${Math.max(0, Math.min(savedPos.y, window.innerHeight - 350))}px`,
          right: 'auto',
        }
      : {
          right: '20px',
          top: '30vh',
        };

  panel.className = isPanelVisible ? 'panel-enter' : '';
  panel.style.cssText = `
          position: fixed;
          z-index: 1059;
          ${defaultStyle.left ? `left: ${defaultStyle.left};` : ''}
          ${defaultStyle.top ? `top: ${defaultStyle.top};` : ''}
          ${defaultStyle.right ? `right: ${defaultStyle.right};` : ''}
          display: ${isPanelVisible ? 'flex' : 'none'};
      `;

  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t('ui.panelTitle'));

  panel.innerHTML = `
          <div id="m3u8-capture-header" class="mc-header">
              <div class="mc-brand">
                  <span class="mc-brand-icon">${ICONS.brand}</span>
                  <span class="mc-brand-title">${t('ui.panelTitle')}</span>
                  <span id="m3u8-capture-count" class="mc-count" aria-live="polite">0</span>
              </div>
              <div class="mc-header-actions">
                  <button type="button" id="m3u8-capture-select" class="mc-icon-btn" title="${t('ui.btnSelect')}" aria-label="${t('ui.btnSelect')}">${ICONS.select}</button>
                  <button type="button" id="m3u8-capture-account" class="mc-icon-btn" title="${t('ui.btnAccount')}" aria-label="${t('ui.btnAccount')}">${ICONS.lock}</button>
                  <button type="button" id="m3u8-capture-settings" class="mc-icon-btn" title="${t('ui.btnSettings')}" aria-label="${t('ui.btnSettings')}">${ICONS.settings}</button>
                  <button type="button" id="m3u8-capture-toggle" class="mc-icon-btn" title="${t('ui.btnHide')}" aria-label="${t('ui.btnHide')}">${ICONS.minimize}</button>
                  <button type="button" id="m3u8-capture-clear" class="mc-icon-btn" title="${t('ui.btnClear')}" aria-label="${t('ui.btnClear')}">${ICONS.trash}</button>
              </div>
          </div>
          <div id="m3u8-capture-toolbar" class="mc-toolbar">
              <div class="mc-filter-row">
                  <input id="m3u8-capture-search" type="search" aria-label="${t('ui.searchPlaceholder')}" class="mc-search" placeholder="${t('ui.searchPlaceholder')}">
                  <select id="m3u8-capture-type-filter" aria-label="${t('ui.allTypes')}" class="mc-select">
                      <option value="">${t('ui.allTypes')}</option>
                  </select>
              </div>
              <div id="m3u8-capture-batch" class="mc-batch-bar hidden">
                  <span id="m3u8-capture-selected-label">${t('ui.selected', { count: 0 })}</span>
                  <div class="mc-batch-actions">
                      <button type="button" id="m3u8-capture-select-all" class="mc-chip-btn">${t('ui.selectAll')}</button>
                      <button type="button" id="m3u8-capture-batch-download" class="mc-chip-btn primary">${t('ui.batchDownload')}</button>
                      <button type="button" id="m3u8-capture-batch-delete" class="mc-chip-btn danger">${t('ui.deleteSelected')}</button>
                  </div>
              </div>
          </div>
          <div id="m3u8-capture-content" class="mc-content">
              <div id="m3u8-capture-list" class="mc-list"></div>
              <div id="m3u8-capture-empty" class="mc-empty hidden">
                  <div class="mc-empty-icon">${ICONS.empty}</div>
                  <div id="m3u8-capture-empty-title" class="mc-empty-title">${t('ui.emptyTitle')}</div>
                  <div id="m3u8-capture-empty-hint" class="mc-empty-hint">${t('ui.emptyHint')}</div>
              </div>
          </div>
      `;

  root.appendChild(panel);
  panelElement = panel;

  // 拖拽功能
  const header = panel.querySelector('#m3u8-capture-header');
  if (!header) return panelElement;

  // 统一的拖动开始处理（支持鼠标和触摸）
  const handlePanelDragStart = (e: Event) => {
    // 检查点击目标是否是按钮，如果是按钮就不处理拖动
    const target = e.target as HTMLElement;
    if (target.tagName === 'BUTTON' || target.closest('button')) {
      return; // 不阻止按钮的点击事件
    }

    isDragging = true;
    const coords = getEventCoordinates(e as MouseEvent | TouchEvent);
    const rect = panel.getBoundingClientRect();
    dragOffset.x = coords.x - rect.left;
    dragOffset.y = coords.y - rect.top;
    panel.classList.add('is-dragging');
    e.preventDefault();
    e.stopPropagation();
  };
  header.addEventListener('mousedown', handlePanelDragStart);
  header.addEventListener('touchstart', handlePanelDragStart, { passive: false });

  // 全局移动事件（同时处理面板和按钮拖动，支持鼠标和触摸）
  const handleMove = (e: MouseEvent | TouchEvent) => {
    const coords = getEventCoordinates(e);

    // 处理面板拖动
    if (isDragging && panelElement) {
      e.preventDefault();
      const x = coords.x - dragOffset.x;
      const y = coords.y - dragOffset.y;

      // 限制在视口内
      const maxX = window.innerWidth - panel.offsetWidth;
      const maxY = window.innerHeight - panel.offsetHeight;
      const finalX = Math.max(0, Math.min(x, maxX));
      const finalY = Math.max(0, Math.min(y, maxY));

      panel.style.left = `${finalX}px`;
      panel.style.top = `${finalY}px`;
      panel.style.right = 'auto';
    }

    // 处理按钮拖动
    if (isToggleButtonDragging && toggleButton) {
      e.preventDefault();
      const x = coords.x - toggleButtonDragOffset.x;
      const y = coords.y - toggleButtonDragOffset.y;

      // 限制在视口内
      const maxX = window.innerWidth - toggleButton.offsetWidth;
      const maxY = window.innerHeight - toggleButton.offsetHeight;
      const finalX = Math.max(0, Math.min(x, maxX));
      const finalY = Math.max(0, Math.min(y, maxY));

      // 更新目标位置
      toggleButtonCurrentPos.x = finalX;
      toggleButtonCurrentPos.y = finalY;

      // 使用 requestAnimationFrame 优化性能
      if (!toggleButtonAnimationFrame) {
        toggleButtonAnimationFrame = requestAnimationFrame(() => {
          if (toggleButton && isToggleButtonDragging) {
            // 使用 transform 而不是 left/top，性能更好
            toggleButton.style.transform = `translate(${toggleButtonCurrentPos.x}px, ${toggleButtonCurrentPos.y}px)`;
            toggleButton.style.left = '0';
            toggleButton.style.top = '0';
            toggleButton.style.right = 'auto';
            toggleButton.style.bottom = 'auto';
          }
          toggleButtonAnimationFrame = null;
        });
      }

      // 检查是否移动了足够距离（用于区分点击和拖动）
      const moveDistance = Math.sqrt((coords.x - toggleButtonClickStartPos.x) ** 2 + (coords.y - toggleButtonClickStartPos.y) ** 2);
      if (moveDistance > 5) toggleButtonHasMoved = true;
    }
  };

  // 全局释放事件（同时处理面板和按钮拖动，支持鼠标和触摸）
  const handleEnd = (e: MouseEvent | TouchEvent) => {
    if (isDragging) {
      isDragging = false;
      if (panelElement) {
        panelElement.classList.remove('is-dragging');
        // 拖动结束时才落盘，避免 mousemove 每帧同步写扩展存储
        const rect = panelElement.getBoundingClientRect();
        setPanelPosition({ x: rect.left, y: rect.top });
      }
      e.preventDefault();
    }
    if (isToggleButtonDragging) {
      // 注意：点击逻辑已在 toggleButton 的 touchend 事件中处理
      // 这里只处理拖动结束
      isToggleButtonDragging = false;

      // 取消未完成的动画帧
      if (toggleButtonAnimationFrame) {
        cancelAnimationFrame(toggleButtonAnimationFrame);
        toggleButtonAnimationFrame = null;
      }

      if (toggleButton) {
        toggleButton.classList.remove('is-dragging');
        // 恢复过渡动画
        toggleButton.style.transition = '';

        // 如果确实拖动过，保存最终位置
        if (toggleButtonHasMoved) {
          // 确保最终位置已应用
          toggleButton.style.transform = `translate(${toggleButtonCurrentPos.x}px, ${toggleButtonCurrentPos.y}px)`;
          toggleButton.style.left = '0';
          toggleButton.style.top = '0';
          toggleButton.style.right = 'auto';
          toggleButton.style.bottom = 'auto';
        }
      }

      // 只在确实拖动过时才 preventDefault
      if (toggleButtonHasMoved) e.preventDefault();
    }
  };

  // 鼠标事件
  document.addEventListener('mousemove', handleMove);
  document.addEventListener('mouseup', handleEnd);
  // 触摸事件
  document.addEventListener('touchmove', handleMove, { passive: false });
  document.addEventListener('touchend', handleEnd, { passive: false });
  document.addEventListener('touchcancel', handleEnd, { passive: false });

  // 按钮事件处理函数（支持点击和触摸）
  const handleButtonClick = (callback: () => void) => {
    return (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      callback();
    };
  };

  // 隐藏按钮
  const toggleBtn = panel.querySelector('#m3u8-capture-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener(
      'click',
      handleButtonClick(() => hidePanel())
    );
    toggleBtn.addEventListener(
      'touchend',
      handleButtonClick(() => hidePanel()),
      { passive: false }
    );
  }

  // 清空按钮
  const clearBtn = panel.querySelector('#m3u8-capture-clear');
  if (clearBtn) {
    clearBtn.addEventListener(
      'click',
      handleButtonClick(() => clearList())
    );
    clearBtn.addEventListener(
      'touchend',
      handleButtonClick(() => clearList()),
      { passive: false }
    );
  }

  // 设置按钮
  const settingsBtn = panel.querySelector('#m3u8-capture-settings');
  if (settingsBtn) {
    settingsBtn.addEventListener(
      'click',
      handleButtonClick(() => showSettings())
    );
    settingsBtn.addEventListener(
      'touchend',
      handleButtonClick(() => showSettings()),
      { passive: false }
    );
  }

  // 多选模式切换
  const selectBtn = panel.querySelector('#m3u8-capture-select');
  if (selectBtn) {
    const toggleSelection = () => {
      selectionMode = !selectionMode;
      if (!selectionMode) selectedKeys.clear();
      selectBtn.classList.toggle('active', selectionMode);
      scheduleRender();
    };
    selectBtn.addEventListener('click', handleButtonClick(toggleSelection));
    selectBtn.addEventListener('touchend', handleButtonClick(toggleSelection), { passive: false });
  }

  // 导入登录态按钮
  const accountBtn = panel.querySelector('#m3u8-capture-account');
  if (accountBtn) {
    accountBtn.addEventListener(
      'click',
      handleButtonClick(() => void showAccountImport())
    );
    accountBtn.addEventListener(
      'touchend',
      handleButtonClick(() => void showAccountImport()),
      { passive: false }
    );
  }

  // 筛选与批量操作
  panel.querySelector<HTMLInputElement>('#m3u8-capture-search')?.addEventListener('input', e => {
    searchText = (e.target as HTMLInputElement).value.trim().toLowerCase();
    scheduleRender();
  });
  panel.querySelector<HTMLSelectElement>('#m3u8-capture-type-filter')?.addEventListener('change', e => {
    typeFilter = (e.target as HTMLSelectElement).value;
    scheduleRender();
  });
  panel.querySelector('#m3u8-capture-select-all')?.addEventListener(
    'click',
    handleButtonClick(() => {
      const visible = getVisibleLinkKeys();
      const allSelected = visible.length > 0 && visible.every(key => selectedKeys.has(key));
      for (const key of visible) {
        if (allSelected) selectedKeys.delete(key);
        else selectedKeys.add(key);
      }
      scheduleRender();
    })
  );
  panel.querySelector('#m3u8-capture-batch-download')?.addEventListener(
    'click',
    handleButtonClick(() => {
      handleBatchDownload();
    })
  );
  panel.querySelector('#m3u8-capture-batch-delete')?.addEventListener(
    'click',
    handleButtonClick(() => {
      for (const key of selectedKeys) mediaLinks.delete(key);
      selectedKeys.clear();
      scheduleRender();
    })
  );

  // 如果 panel 初始状态是隐藏的，确保 toggleButton 被创建
  if (!isPanelVisible && !toggleButton) createToggleButton();

  return panelElement;
}

export function showSettings(swalRoot = shadowRoot): void {
  const swal = window.Swal;
  if (!swal) return;

  const excludeUrls = getExcludeUrls();
  const mediaExtList = getMediaExtList();
  const autoStart = getAutoStart();
  const titleReplaceRules = getTitleReplaceRules();
  const autoCloseWebui = getAutoCloseWebui();
  const captureHeaders = getCaptureHeaders();
  swal
    .fire({
      title: t('settings.title'),
      html: `
              <div class="text-left">
                  <details open class="mc-details">
                      <summary>${t('settings.groupConnection')}</summary>
                      <div class="mc-details-body">
                          <label class="mc-field-label" for="swal-webui-url">${t('settings.webuiUrl')}</label>
                          <input id="swal-webui-url" type="text" value="${escapeHtml(getWebuiUrl())}" class="mc-field" placeholder="http://localhost:6600">
                          <div style="display:flex;align-items:center;gap:8px;margin:8px 0 4px;">
                              <button type="button" id="swal-test-connection" class="mc-inline-btn">${t('settings.testConnection')}</button>
                              <span id="swal-connection-result" class="mc-hint"></span>
                          </div>
                          <label class="mc-field-label" for="swal-webui-token">${t('settings.webuiToken')}</label>
                          <input id="swal-webui-token" type="password" value="${escapeHtml(getWebuiToken())}" class="mc-field" placeholder="${t('settings.webuiTokenPlaceholder')}">
                          <p class="mc-hint">${t('settings.webuiTokenHint')}</p>
                      </div>
                  </details>
                  <details class="mc-details">
                      <summary>${t('settings.groupCapture')}</summary>
                      <div class="mc-details-body">
                          <label class="mc-field-label" for="swal-media-ext-list">${t('settings.mediaExt')}</label>
                          <textarea id="swal-media-ext-list" rows="2" class="mc-field" placeholder="${t('settings.mediaExtPlaceholder')}">${escapeHtml(mediaExtList.join(', '))}</textarea>
                          <p class="mc-hint">${t('settings.mediaExtHint')}</p>
                          <label class="mc-field-label" for="swal-exclude-urls">${t('settings.excludeUrls')}</label>
                          <textarea id="swal-exclude-urls" rows="2" class="mc-field" placeholder="${t('settings.excludePlaceholder')}">${escapeHtml(excludeUrls)}</textarea>
                          <p class="mc-hint">${t('settings.excludeHint')}</p>
                          <label class="mc-field-label" for="swal-title-replace-rules">${t('settings.titleRules')}</label>
                          <textarea id="swal-title-replace-rules" rows="2" class="mc-field" placeholder="${t('settings.titleRulesPlaceholder')}">${escapeHtml(titleReplaceRules)}</textarea>
                          <p class="mc-hint">${t('settings.titleRulesHint')}</p>
                          <p class="mc-hint">${t('settings.titlePriority')}</p>
                      </div>
                  </details>
                  <details open class="mc-details">
                      <summary>${t('settings.groupDownload')}</summary>
                      <div class="mc-details-body">
                          <label class="mc-field-label" for="swal-download-mode">${t('settings.downloadMode')}</label>
                          <select id="swal-download-mode" class="mc-field">
                              <option value="jump" ${getPostDownload() ? '' : 'selected'}>${t('settings.modeJump')}</option>
                              <option value="post" ${getPostDownload() ? 'selected' : ''}>${t('settings.modePost')}</option>
                          </select>
                          <p class="mc-hint">${t('settings.modeHint')}</p>
                          <label class="mc-check-row"><input id="swal-auto-start" type="checkbox" ${autoStart ? 'checked' : ''}><span>${t('settings.autoStart')}</span></label>
                          <p class="mc-hint">${t('settings.autoStartHint')}</p>
                          <label class="mc-check-row"><input id="swal-auto-close-webui" type="checkbox" ${autoCloseWebui ? 'checked' : ''}><span>${t('settings.autoClose')}</span></label>
                          <p class="mc-hint">${t('settings.autoCloseHint')}</p>
                          <label class="mc-check-row"><input id="swal-capture-headers" type="checkbox" ${captureHeaders ? 'checked' : ''}><span>${t('settings.captureHeaders')}</span></label>
                          <p class="mc-hint">${t('settings.captureHeadersHint')}</p>
                      </div>
                  </details>
              </div>
          `,
      showCancelButton: true,
      confirmButtonText: t('settings.save'),
      cancelButtonText: t('ui.cancel'),
      width: '600px',
      didRender: () => {
        const btn = swalRoot?.getElementById('swal-test-connection');
        if (!btn || btn.getAttribute('data-bound')) return;
        btn.setAttribute('data-bound', '1');
        btn.addEventListener('click', async () => {
          const urlInput = swalRoot?.getElementById('swal-webui-url') as HTMLInputElement | null;
          const tokenInput = swalRoot?.getElementById('swal-webui-token') as HTMLInputElement | null;
          const resultEl = swalRoot?.getElementById('swal-connection-result');
          if (urlInput?.value.trim()) setWebuiUrl(urlInput.value.trim());
          if (tokenInput) setWebuiToken(tokenInput.value.trim());
          btn.textContent = t('settings.testing');
          const result = await checkWebuiConnection();
          btn.textContent = t('settings.retest');
          if (resultEl) {
            resultEl.textContent = result.message;
            resultEl.className = `mc-hint ${result.ok ? 'ok' : 'err'}`;
          }
        });
      },
      preConfirm: () => {
        if (!swalRoot) return false;
        const getVal = <T extends HTMLElement>(id: string) => swalRoot.getElementById(id) as T | null;
        const url = getVal<HTMLInputElement>('swal-webui-url')?.value.trim() || '';
        const token = getVal<HTMLInputElement>('swal-webui-token')?.value.trim() || '';
        const excludeUrls = getVal<HTMLTextAreaElement>('swal-exclude-urls')?.value.trim() || '';
        const mediaExtText = getVal<HTMLTextAreaElement>('swal-media-ext-list')?.value.trim() || '';
        const titleReplaceRules = getVal<HTMLTextAreaElement>('swal-title-replace-rules')?.value.trim() || '';
        const autoStart = getVal<HTMLInputElement>('swal-auto-start')?.checked || false;
        const autoCloseWebui = getVal<HTMLInputElement>('swal-auto-close-webui')?.checked || false;
        const captureHeaders = getVal<HTMLInputElement>('swal-capture-headers')?.checked || false;
        const postDownload = getVal<HTMLSelectElement>('swal-download-mode')?.value === 'post';

        const swal = window.Swal;
        if (!url) {
          swal.showValidationMessage(t('settings.invalidUrl'));
          return false;
        }

        const mediaExtList = mediaExtText
          .split(/[,\n\s]+/)
          .map(ext => ext.trim())
          .filter(ext => ext);

        if (mediaExtList.length === 0) {
          swal.showValidationMessage(t('settings.invalidExt'));
          return false;
        }

        return { url, token, excludeUrls, mediaExtList, titleReplaceRules, autoStart, autoCloseWebui, captureHeaders, postDownload };
      },
    })
    .then(result => {
      if (result.isConfirmed && result.value) {
        const value = result.value as {
          url: string;
          token: string;
          excludeUrls: string;
          mediaExtList: string[];
          titleReplaceRules: string;
          autoStart: boolean;
          autoCloseWebui: boolean;
          captureHeaders: boolean;
          postDownload: boolean;
        };
        setWebuiUrl(value.url);
        setWebuiToken(value.token);
        setExcludeUrls(value.excludeUrls);
        setAutoStart(value.autoStart);
        setAutoCloseWebui(value.autoCloseWebui);
        setTitleReplaceRules(value.titleReplaceRules);
        setCaptureHeaders(value.captureHeaders);
        setPostDownload(value.postDownload);
        const savedExtList = setMediaExtList(value.mediaExtList);

        if (savedExtList) {
          let message = t('settings.savedCount', { count: savedExtList.length });
          if (value.titleReplaceRules) {
            const ruleCount = value.titleReplaceRules.split(/,|\n/).filter(rule => rule.trim()).length;
            message += ` · ${t('settings.savedRules', { count: ruleCount })}`;
          }
          if (value.autoCloseWebui) {
            message += ` · ${t('settings.savedAutoClose')}`;
          }
          showToast(message);
        } else {
          showToast(`${t('settings.saveFailed')}：${t('settings.invalidExtFormat')}`);
        }
      }
    });
}

/** 等待 Swal 就绪（面板创建时的 loadSwal 是异步的） */
async function waitForSwal(timeout = 5000): Promise<boolean> {
  const start = Date.now();
  while (!window.Swal) {
    if (Date.now() - start > timeout) return false;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return true;
}

/** 导入当前站点登录态到 WebUI 账号库 */
export async function showAccountImport(): Promise<void> {
  if (isInIframeMode) return;
  // 菜单命令入口可能在面板创建前触发：确保 Shadow DOM（样式隔离）与 Swal 已就绪
  createUI();
  if (!(await waitForSwal())) return;

  const swal = window.Swal;
  const site = detectAccountSite();

  const confirmed = await swal.fire({
    title: t('account.title'),
    html: `
            <div class="text-left">
                <p class="mc-hint" style="margin-top:0">${t('account.currentSite', { site: '' })}<b style="color:var(--mc-text)">${site ? `${site.label}（${escapeHtml(site.domain)}）` : t('account.unsupportedSite')}</b></p>
                <p class="mc-hint">${t('account.targetWebui', { url: escapeHtml(getWebuiUrl()) })}</p>
                <p class="mc-hint">${t('account.privacyHint')}</p>
                <p class="mc-hint">${escapeHtml(t('account.httpOnlyHint'))}</p>
            </div>
        `,
    showCancelButton: true,
    confirmButtonText: t('account.import'),
    cancelButtonText: t('ui.cancel'),
    width: '520px',
    preConfirm: () => importAccountToWebUI(),
  });

  if (!confirmed.isConfirmed || !confirmed.value) return;
  const value = confirmed.value as ImportAccountResult;

  await swal.fire({
    icon: value.ok ? 'success' : 'error',
    title: value.ok ? t('account.imported') : t('account.importFailed'),
    html: `<div class="text-left">${escapeHtml(value.message)}${
      value.hint ? `<p class="mc-hint" style="margin-top:10px">${escapeHtml(value.hint)}</p>` : ''
    }</div>`,
    confirmButtonText: t('ui.gotIt'),
    width: '520px',
  });
}

/** 安全打开链接（处理 iframe 沙箱环境） */
function safeOpenUrl(targetUrl: string): boolean {
  const isInIframe = window.top && window.top !== window;

  // 方法1: 尝试在当前窗口打开
  try {
    const opened = window.open(targetUrl, '_blank');
    if (opened && !opened.closed) return true;
  } catch (e) {
    console.warn('[M3U8 Capture] window.open failed:', e);
  }

  // 方法2: 如果在 iframe 中，尝试在父窗口打开
  if (isInIframe && window.top) {
    try {
      const opened = window.top.open(targetUrl, '_blank');
      if (opened && !opened.closed) return true;
    } catch (e) {
      console.warn('[M3U8 Capture] window.top.open failed:', e);
    }

    // 方法3: 尝试在父窗口导航（如果无法打开新窗口）
    try {
      window.top.location.href = targetUrl;
      return true;
    } catch (e) {
      console.warn('[M3U8 Capture] window.top.location.href failed:', e);
    }
  }

  // 方法4: 如果都失败，复制链接并提示用户
  const showFallback = () => {
    const swal = window.Swal;
    if (!swal) return;
    swal.fire({
      icon: 'info',
      title: t('ui.savedCopiedTitle'),
      html: `${t('ui.savedCopiedText')}<br><br><code class="mc-code">${escapeHtml(targetUrl)}</code><br><br>${t('ui.openManually')}`,
      timer: 4000,
      showConfirmButton: true,
      confirmButtonText: t('ui.ok'),
    });
  };

  // 尝试复制到剪贴板
  copyToClipboard(targetUrl)
    .then(() => showFallback())
    .catch(() => {
      // 复制失败，显示链接让用户手动复制
      const swal = window.Swal;
      if (!swal) return;
      swal.fire({
        icon: 'warning',
        title: t('ui.cannotCopyTitle'),
        html: `${t('ui.cannotCopyText')}<br><br><code class="mc-code">${escapeHtml(targetUrl)}</code>`,
        confirmButtonText: t('ui.ok'),
      });
    });

  return false;
}

/** 媒体链接变化时请求增量渲染（rAF 合批，避免一次扫描重建多次 DOM） */
export function upsertMediaLink(_key: string, _item?: LinkData): void {
  scheduleRender();
}

function scheduleRender(): void {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderScheduled = false;
    updateUI();
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function typeBadgeClass(type: string): string {
  if (type === 'M3U8' || type === 'M3U') return 'mc-tag m3u8';
  if (['MP4', 'MKV', 'AVI', 'MOV', 'WMV', 'FLV', 'WEBM', 'M4V', 'TS'].includes(type)) return 'mc-tag video';
  if (['MP3', 'M4A', 'AAC', 'FLAC', 'APE', 'WAV', 'OGG', 'WMA'].includes(type)) return 'mc-tag audio';
  return 'mc-tag';
}

/** 创建单条列表项 DOM 并绑定事件；仅创建一次，后续只做局部更新 */
function createMediaItemElement(key: string, item: LinkData): HTMLElement {
  const itemDiv = document.createElement('div');
  itemDiv.className = 'mc-item enter';
  itemDiv.setAttribute('data-key', key);
  itemDiv.innerHTML = `
            <div class="mc-item-head">
                <input type="checkbox" class="mc-check hidden">
                <span class="mc-item-title"></span>
                <span class="mc-tag"></span>
                <span class="mc-item-size"></span>
                <button type="button" class="mc-remove-btn" title="${t('ui.removeItem')}" aria-label="${t('ui.removeItem')}">${ICONS.close}</button>
            </div>
            <div class="mc-item-url"></div>
            <div class="mc-actions">
                <button class="mc-btn primary m3u8-capture-download-btn">${ICONS.download}<span class="mc-btn-label">${t('ui.download')}</span></button>
                <button class="mc-btn m3u8-capture-preview-btn">${ICONS.play}<span>${t('ui.preview')}</span></button>
                <button class="mc-btn m3u8-capture-copy-btn">${ICONS.copy}<span class="mc-copy-label">${t('ui.copy')}</span></button>
            </div>
        `;
  setTimeout(() => itemDiv.classList.remove('enter'), 320);
  updateMediaItemElement(itemDiv, item);

  itemDiv.querySelector<HTMLInputElement>('.mc-check')?.addEventListener('change', e => {
    const checked = (e.target as HTMLInputElement).checked;
    if (checked) selectedKeys.add(key);
    else selectedKeys.delete(key);
    updateSelectionBar();
  });

  itemDiv.querySelector('.mc-remove-btn')?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    removeMediaLink(key);
  });

  const downloadBtn = itemDiv.querySelector<HTMLButtonElement>('.m3u8-capture-download-btn');
  downloadBtn?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    handleDownloadClick([key]);
  });

  itemDiv.querySelector('.m3u8-capture-preview-btn')?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    const current = mediaLinks.get(key);
    if (!current) return;
    const title = current.title || applyTitleReplaceRules(getMediaTitle()).trim();
    const previewUrl = `https://m3u8-player.lzw.me?from=capture&title=${encodeURIComponent(title)}&url=${encodeURIComponent(current.url)}`;
    safeOpenUrl(previewUrl);
  });

  itemDiv.querySelector('.m3u8-capture-copy-btn')?.addEventListener('click', async (e: Event) => {
    e.stopPropagation();
    const current = mediaLinks.get(key);
    if (!current) return;
    const btn = e.currentTarget as HTMLButtonElement;
    const label = btn.querySelector<HTMLElement>('.mc-copy-label');
    const originalText = label?.textContent || t('ui.copy');

    try {
      await copyToClipboard(current.url);
      if (label) label.textContent = t('ui.copied');
      btn.classList.add('copied');
      setTimeout(() => {
        if (label) label.textContent = originalText;
        btn.classList.remove('copied');
      }, 2000);
    } catch (_err) {
      const swal = window.Swal;
      if (!swal) return;
      swal.fire({
        icon: 'error',
        title: t('ui.copyFailed'),
        text: t('ui.copyManually'),
        html: `<code class="mc-code">${escapeHtml(current.url)}</code>`,
        confirmButtonText: t('ui.ok'),
      });
    }
  });

  return itemDiv;
}

/** 仅更新文本与 data 属性，不重建按钮节点 */
function updateMediaItemElement(itemDiv: HTMLElement, item: LinkData): void {
  const title = item.title || '';
  const type = item.type.toUpperCase();
  const titleEl = itemDiv.querySelector<HTMLElement>('.mc-item-title');
  const typeEl = itemDiv.querySelector<HTMLElement>('.mc-tag');
  const urlEl = itemDiv.querySelector<HTMLElement>('.mc-item-url');
  if (titleEl) {
    titleEl.textContent = title || t('ui.unnamed');
    titleEl.setAttribute('title', title);
  }
  if (typeEl) {
    typeEl.textContent = type;
    typeEl.className = typeBadgeClass(type);
  }
  if (urlEl) {
    urlEl.textContent = item.url;
    urlEl.setAttribute('title', item.url);
  }
  const sizeEl = itemDiv.querySelector<HTMLElement>('.mc-item-size');
  if (sizeEl) sizeEl.textContent = formatBytes(item.size || 0);
  const downloadBtn = itemDiv.querySelector<HTMLButtonElement>('.m3u8-capture-download-btn');
  if (downloadBtn) {
    downloadBtn.setAttribute('data-url', encodeURIComponent(item.url));
    downloadBtn.setAttribute('data-title', encodeURIComponent(title));
    downloadBtn.setAttribute('data-headers', headersToString(item.headers, true));
    const label = downloadBtn.querySelector<HTMLElement>('.mc-btn-label');
    const text = getPostDownload() ? t('ui.addToQueue') : t('ui.download');
    if (label) label.textContent = text;
    else downloadBtn.textContent = text;
  }
  const check = itemDiv.querySelector<HTMLInputElement>('.mc-check');
  if (check) {
    check.classList.toggle('hidden', !selectionMode);
    check.checked = selectedKeys.has(itemDiv.getAttribute('data-key') || '');
  }
}

function getVisibleLinkKeys(): string[] {
  return Array.from(mediaLinks.entries())
    .filter(([, item]) => {
      if (typeFilter && item.type.toLowerCase() !== typeFilter) return false;
      if (searchText && !`${item.title} ${item.url}`.toLowerCase().includes(searchText)) return false;
      return true;
    })
    .sort((a, b) => b[1].timestamp - a[1].timestamp)
    .map(([key]) => key);
}

function updateSelectionBar(): void {
  if (!panelElement) return;
  const batch = panelElement.querySelector('#m3u8-capture-batch');
  const label = panelElement.querySelector('#m3u8-capture-selected-label');
  batch?.classList.toggle('hidden', !selectionMode);
  if (label) label.textContent = t('ui.selected', { count: selectedKeys.size });
  const selectAll = panelElement.querySelector('#m3u8-capture-select-all');
  if (selectAll) {
    const visible = getVisibleLinkKeys();
    const allSelected = visible.length > 0 && visible.every(key => selectedKeys.has(key));
    selectAll.textContent = t(allSelected ? 'ui.deselectAll' : 'ui.selectAll');
  }
}

/** 批量下载：仅 POST 直传模式支持静默入队，跳转模式提示切换 */
function handleBatchDownload(): void {
  const keys = Array.from(selectedKeys).filter(key => mediaLinks.has(key));
  if (!keys.length) return;

  if (!getPostDownload()) {
    window.Swal?.fire({
      icon: 'info',
      title: t('ui.batchJumpHint'),
      text: t('ui.batchJumpText'),
      confirmButtonText: t('ui.gotIt'),
    });
    return;
  }
  handleDownloadClick(keys);
}

/** 下载入口：默认跳转 WebUI；开启 POST 直传模式时静默入队 */
function handleDownloadClick(keys: string[]): void {
  if (!keys.length) return;
  if (getPostDownload()) {
    void submitByPost(keys);
    return;
  }
  if (keys.length !== 1) return;

  const item = mediaLinks.get(keys[0]);
  if (!item) return;
  const autoStart = getAutoStart() ? '&autoStart=1' : '';
  const autoCloseWebui = autoStart && getAutoCloseWebui() ? '&autoClose=1' : '';
  let downloadUrl = `${getWebuiUrl()}/page/download?from=capture&action=new${autoStart}${autoCloseWebui}&url=${encodeURIComponent(
    item.url + (item.title ? `|${item.title}` : '')
  )}`;

  // 跳转模式只把非敏感头放进 URL hash：Cookie 由账号库注入，不进浏览器历史与地址栏
  if (getCaptureHeaders()) {
    let headers = item.headers || {};
    if (!Object.keys(headers).length) headers = { referer: window.location.href };
    const safeHeaders = Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== 'cookie'));
    const text = headersToString(safeHeaders, true);
    if (text) downloadUrl += `#headers=${text}`;
  }

  safeOpenUrl(downloadUrl);
}

/** POST 直传模式：静默入队并就地展示逐项结果，支持只重试失败项 */
async function submitByPost(keys: string[]): Promise<void> {
  const items = keys.map(key => mediaLinks.get(key)).filter(Boolean) as LinkData[];
  if (!items.length) return;

  const swal = window.Swal;
  const response = await postDownloadList(items);
  if (!swal) return;

  const failedEntries = response.results
    .map((entry, index) => ({ entry, key: keys[index] }))
    .filter(({ entry }) => !entry.ok || entry.error);
  const failedKeys = failedEntries.map(({ key }) => key).filter(Boolean);
  // 网络/鉴权错误没有逐项结果，允许整体重试
  const retryKeys = response.results.length ? failedKeys : keys;
  const failedCount = response.results.length ? failedEntries.length : items.length;

  if (!response.ok && !failedKeys.length) {
    await swal.fire({
      icon: 'error',
      title: t('ui.submitFailed'),
      text: response.message,
      confirmButtonText: t('ui.gotIt'),
    });
    return;
  }

  const details = failedEntries
    .slice(0, 8)
    .map(
      ({ entry }) =>
        `<li><code>${escapeHtml(entry.url)}</code><br><span style="color:var(--mc-danger)">${escapeHtml(entry.error || t('ui.unknownError'))}</span></li>`
    )
    .join('');
  const more = failedEntries.length > 8 ? `<p class="mc-hint">${t('ui.moreFailed', { count: failedEntries.length - 8 })}</p>` : '';

  const result = await swal.fire({
    icon: failedCount ? 'warning' : 'success',
    title: failedCount ? t('ui.partialFailed', { failed: failedCount, total: items.length }) : t('ui.submitted', { count: items.length }),
    html: `<div>
      <p>${escapeHtml(response.message)}</p>
      ${details ? `<ul style="max-height:10em;overflow-y:auto;padding-left:1.25em;list-style:disc;margin-top:10px;font-size:12px;">${details}</ul>` : ''}
      ${more}
    </div>`,
    confirmButtonText: t('ui.gotIt'),
    showCancelButton: failedCount > 0,
    cancelButtonText: t('ui.retryFailed'),
    width: '560px',
  });

  if (failedCount > 0 && result.isDismissed && result.dismiss === swal.DismissReason?.cancel) {
    await submitByPost(retryKeys);
  }
}

/** 增量同步列表 DOM：只对新增/变化的项操作，保留滚动位置与进行中的按钮状态 */
export function updateUI(): void {
  if (import.meta.env.DEV) console.log('updateUI', isInIframeMode, mediaLinks, panelElement);
  if (isInIframeMode || !mediaLinks) return;

  if (!createUI() || !panelElement) return;
  updateToggleButtonBadge();

  const list = panelElement.querySelector('#m3u8-capture-list');
  const empty = panelElement.querySelector('#m3u8-capture-empty');
  const emptyTitle = panelElement.querySelector('#m3u8-capture-empty-title');
  const emptyHint = panelElement.querySelector('#m3u8-capture-empty-hint');
  const count = panelElement.querySelector('#m3u8-capture-count');
  const typeSelect = panelElement.querySelector<HTMLSelectElement>('#m3u8-capture-type-filter');

  if (!list || !empty || !count) return;

  const nextCount = mediaLinks.size.toString();
  if (count.textContent !== nextCount) {
    count.textContent = nextCount;
    count.classList.remove('pop');
    void count.offsetWidth;
    count.classList.add('pop');
  }
  updateSelectionBar();

  // 同步类型筛选选项（不重建 select，避免打断选择）
  if (typeSelect) {
    const types = [...new Set(Array.from(mediaLinks.values()).map(item => item.type.toLowerCase()))].sort();
    const currentOptions = Array.from(typeSelect.options).map(opt => opt.value);
    if (types.join('|') !== currentOptions.slice(1).join('|')) {
      typeSelect.innerHTML = `<option value="">${t('ui.allTypes')}</option>`;
      for (const type of types) {
        const option = document.createElement('option');
        option.value = type;
        option.textContent = type.toUpperCase();
        typeSelect.appendChild(option);
      }
      typeSelect.value = types.includes(typeFilter) ? typeFilter : '';
      if (typeSelect.value !== typeFilter) typeFilter = '';
    }
  }

  const visibleKeys = getVisibleLinkKeys();
  const activeKeys = new Set(mediaLinks.keys());
  for (const key of [...selectedKeys]) {
    if (!activeKeys.has(key)) selectedKeys.delete(key);
  }

  if (mediaLinks.size === 0) {
    list.classList.add('hidden');
    empty.classList.remove('hidden');
    if (emptyTitle) emptyTitle.textContent = t('ui.emptyTitle');
    if (emptyHint) emptyHint.textContent = t('ui.emptyHint');
    for (const el of renderedItems.values()) el.remove();
    renderedItems.clear();
    return;
  }

  if (visibleKeys.length === 0) {
    list.classList.add('hidden');
    empty.classList.remove('hidden');
    if (emptyTitle) emptyTitle.textContent = t('ui.noMatchTitle');
    if (emptyHint) emptyHint.textContent = t('ui.noMatchHint');
    for (const el of renderedItems.values()) el.remove();
    updateSelectionBar();
    return;
  }

  list.classList.remove('hidden');
  empty.classList.add('hidden');
  const visibleSet = new Set(visibleKeys);

  for (const [key, el] of renderedItems) {
    if (!activeKeys.has(key)) {
      el.remove();
      renderedItems.delete(key);
    } else if (!visibleSet.has(key)) {
      el.remove();
    }
  }

  visibleKeys.forEach((key, index) => {
    const item = mediaLinks.get(key)!;
    let el = renderedItems.get(key);
    if (!el) {
      el = createMediaItemElement(key, item);
      renderedItems.set(key, el);
    } else {
      updateMediaItemElement(el, item);
    }

    // 仅在顺序真的不对时移动已有节点，不重建 DOM
    if (list.children[index] !== el) {
      list.insertBefore(el, list.children[index] || null);
    }
  });
}
