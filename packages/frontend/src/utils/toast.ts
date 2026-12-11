import { renderIconSvg } from './iconify';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  type?: ToastType;
  duration?: number;
  text: string;
  /** 可选操作按钮文案 */
  actionLabel?: string;
  /** 点击操作按钮时触发 */
  onAction?: () => void;
}

const iconMap: Record<ToastType, string> = {
  success: 'fa-check-circle',
  error: 'fa-times-circle',
  warning: 'fa-exclamation-triangle',
  info: 'fa-info-circle',
};

/**
 * 图标色：走 --accent-*（图形元素 >=3:1）。
 * 直接读 CSS 变量而非写死色值，暗色主题下自动取加亮档，避免双份真相。
 */
const accentMap: Record<ToastType, string> = {
  success: '--accent-emerald',
  error: '--accent-rose',
  warning: '--accent-amber',
  info: '--accent-violet',
};

/** 同时最多显示 3 条，超出则移除最旧的 */
const MAX_TOASTS = 3;
let stackEl: HTMLElement | null = null;

function getStack(): HTMLElement {
  if (!stackEl?.isConnected) {
    stackEl = document.createElement('div');
    stackEl.className = 'toast-stack';
    stackEl.setAttribute('role', 'status');
    stackEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(stackEl);
  }
  return stackEl;
}

export function toast(options: ToastOptions | string) {
  const config: ToastOptions = typeof options === 'string' ? { text: options } : options;
  const type = config.type || 'success';
  const duration = config.duration ?? 3200;
  const stack = getStack();

  const el = document.createElement('div');
  el.className = `toast-item is-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.style.color = `var(${accentMap[type]})`;
  icon.innerHTML = renderIconSvg(iconMap[type]);

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = config.text || '';

  el.append(icon, text);

  if (config.actionLabel && config.onAction) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'toast-action';
    action.textContent = config.actionLabel;
    action.addEventListener('click', () => {
      close();
      config.onAction?.();
    });
    el.appendChild(action);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'close');
  closeBtn.innerHTML = renderIconSvg('fa-times');
  closeBtn.addEventListener('click', () => close());
  el.appendChild(closeBtn);

  let progress: HTMLElement | null = null;
  if (duration > 0) {
    progress = document.createElement('span');
    progress.className = 'toast-progress';
    progress.style.animationDuration = `${duration}ms`;
    el.appendChild(progress);
  }

  let timer: number | null = null;
  let remaining = duration;
  let startedAt = Date.now();
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    if (timer) clearTimeout(timer);
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 180);
  }

  function startTimer() {
    if (duration <= 0) return;
    startedAt = Date.now();
    timer = window.setTimeout(close, remaining);
  }

  function pause() {
    if (duration <= 0 || closed) return;
    if (timer) clearTimeout(timer);
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
    if (progress) progress.style.animationPlayState = 'paused';
  }

  function resume() {
    if (duration <= 0 || closed) return;
    if (progress) progress.style.animationPlayState = 'running';
    startTimer();
  }

  el.addEventListener('mouseenter', pause);
  el.addEventListener('mouseleave', resume);
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', resume);

  stack.appendChild(el);
  while (stack.children.length > MAX_TOASTS) {
    stack.firstElementChild?.remove();
  }

  startTimer();

  return { element: el, close };
}
