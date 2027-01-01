/// <reference path="./global.d.ts" />
import { addCssOrScript } from './utils';

/** Swal 容器（Shadow DOM 内）。在 loadSwal 之前由 initSwalCSS 赋值 */
let swalContainer: HTMLElement | null = null;

/** SweetAlert2 Shadow DOM 支持 */
export async function loadSwal(): Promise<void> {
  const setTarget = (newTarget: HTMLElement) => {
    swalContainer = newTarget;
  };
  const getTarget = () => swalContainer || document.body;

  // 设置全局函数（供魔改后的 SwalJS 使用，必须在脚本注入前就绪）
  unsafeWindow.SetSwalTarget = setTarget;
  window.SetSwalTarget = setTarget;
  unsafeWindow.GetSwalTarget = getTarget;
  window.GetSwalTarget = getTarget;

  try {
    // 读取并魔改 SweetAlert2 JS
    const SwalJS = GM_getResourceText('SwalJS').replace(/document\.body/g, 'GetSwalTarget()'); // 重定义容器

    // 注意：需要在 document 存在时才能添加元素
    const addScript = (): Promise<void> => {
      return addCssOrScript(SwalJS, document.head || document.documentElement, 'script')
        .then(() => {
          // 从全局获取 Swal（运行时动态获取）
          const swalInstance = window.Swal || window.Sweetalert2 || unsafeWindow.Swal || unsafeWindow.Sweetalert2;
          if (swalInstance) {
            // target 与 Swal 同时就绪，避免固定延时导致弹窗渲染到 body 上丢失样式
            const target = swalContainer;
            window.Swal = target ? swalInstance.mixin({ target }) : swalInstance;
            unsafeWindow.Swal = window.Swal;
          }
        })
        .catch(err => {
          console.error('[M3U8 Capture] Failed to add SweetAlert2 script:', err);
        });
    };

    // 如果 document 已存在，直接添加；否则等待 DOMContentLoaded
    if (document.head || document.documentElement) {
      await addScript();
    } else {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => void addScript());
      } else {
        setTimeout(() => void addScript(), 50);
      }
    }
  } catch (e) {
    console.error('[M3U8 Capture] Failed to load SweetAlert2:', e);
  }
}

/** 初始化 SweetAlert2 CSS */
export function initSwalCSS(shadowRoot: ShadowRoot, container: HTMLElement): void {
  swalContainer = container;
  addCssOrScript(
    GM_getResourceText('SwalCSS')
      .replace(/([\d.]+)rem/g, '$1em')
      .replace(/:root *{/, `#${container.id} {`)
      .replace(/body/g, ''),
    shadowRoot as unknown as HTMLElement,
    'css'
  );
}

export function initTailwindCSS(shadowRoot: ShadowRoot): void {
  // 将 rem 替换为 em，避免受外部 html font-size 影响
  // 使用 [\d.]+ 匹配包含小数的数字（如 0.25rem, 1.5rem）
  addCssOrScript(GM_getResourceText('TailwindCSS').replace(/([\d.]+)rem/g, '$1em'), shadowRoot as unknown as HTMLElement, 'css');
}
