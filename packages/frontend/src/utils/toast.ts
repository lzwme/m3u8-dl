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

const iconColorMap: Record<ToastType, string> = {
  success: 'text-green-600',
  error: 'text-red-600',
  warning: 'text-yellow-600',
  info: 'text-blue-500',
};

export function toast(options: ToastOptions | string) {
  const config: ToastOptions = typeof options === 'string' ? { text: options } : options;
  const type = config.type || 'success';
  const duration = config.duration ?? 3000;

  const toastEl = document.createElement('div');
  toastEl.className = `custom-toast custom-toast-${type}`;

  const close = () => {
    toastEl.classList.remove('show');
    toastEl.classList.add('hide');
    setTimeout(() => toastEl.remove(), 300);
  };

  const icon = document.createElement('span');
  icon.className = `custom-toast-icon inline-flex items-center mr-2 ${iconColorMap[type]}`;
  icon.innerHTML = renderIconSvg(iconMap[type]);

  const text = document.createElement('span');
  text.className = 'break-all';
  text.textContent = config.text || '';

  toastEl.append(icon, text);

  if (config.actionLabel && config.onAction) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'ml-3 shrink-0 px-2 py-1 bg-blue-500 hover:bg-blue-600 text-white rounded text-xs';
    action.textContent = config.actionLabel;
    action.addEventListener('click', () => {
      close();
      config.onAction?.();
    });
    toastEl.appendChild(action);
  }

  const closeIcon = document.createElement('span');
  closeIcon.className = 'custom-toast-close fixed right-2 cursor-pointer text-lg';
  closeIcon.innerHTML = renderIconSvg('fa-close');
  closeIcon.addEventListener('click', close);
  toastEl.appendChild(closeIcon);

  document.body.appendChild(toastEl);
  setTimeout(() => toastEl.classList.add('show'), 10);

  if (duration > 0) setTimeout(() => close(), duration);

  return { element: toastEl, close };
}
