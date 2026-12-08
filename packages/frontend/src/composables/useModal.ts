import { nextTick, onUnmounted, type Ref, watch } from 'vue';

/**
 * 弹窗公共行为：Esc 关闭（仅最上层生效）、背景滚动锁定、打开时聚焦、Tab 焦点循环。
 * 依赖面板元素带 `tabindex="-1"`。
 */
const stack: Array<() => void> = [];
let listenerReady = false;
let lockCount = 0;

function lockScroll() {
  lockCount += 1;
  document.body.style.overflow = 'hidden';
}

function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.style.overflow = '';
}

function ensureEscListener() {
  if (listenerReady) return;
  listenerReady = true;
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !stack.length) return;
    event.preventDefault();
    stack[stack.length - 1]();
  });
}

export function useModalClose(isOpen: () => boolean, onClose: () => void, panelRef?: Ref<HTMLElement | null | undefined>) {
  let opened = false;
  let previousFocus: HTMLElement | null = null;

  function getPanel(): HTMLElement | null {
    return (panelRef?.value as HTMLElement | null) ?? null;
  }

  function trapTab(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const panel = getPanel();
    if (!panel) return;
    const focusables = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(el => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel || !panel.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function open() {
    if (opened) return;
    opened = true;
    ensureEscListener();
    stack.push(onClose);
    lockScroll();
    previousFocus = document.activeElement as HTMLElement | null;
    void nextTick().then(() => {
      const panel = getPanel();
      if (!panel) return;
      panel.focus({ preventScroll: true });
      panel.addEventListener('keydown', trapTab);
    });
  }

  function closeState() {
    if (!opened) return;
    opened = false;
    const index = stack.lastIndexOf(onClose);
    if (index >= 0) stack.splice(index, 1);
    unlockScroll();
    getPanel()?.removeEventListener('keydown', trapTab);
    previousFocus?.focus?.({ preventScroll: true });
    previousFocus = null;
  }

  watch(isOpen, value => (value ? open() : closeState()), { immediate: true, flush: 'post' });

  onUnmounted(closeState);
}
