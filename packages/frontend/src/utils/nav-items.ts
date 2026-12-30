/**
 * 侧栏导航项定义。
 *
 * 侧栏渲染（Layout.vue）与设置页的显示/隐藏开关（Config.vue）必须共用这一份，
 * 否则新增导航时只改一处会导致「侧栏有、设置里却勾不上」。
 */

export interface NavItemDefinition {
  /** 导航标识，同时用于 `sidebarHiddenItems` 持久化 */
  key: string;
  /** Font Awesome 图标类名 */
  icon: string;
  /** vue-i18n 的 key，位于 `layout.*` 下 */
  labelKey: string;
  /** 固定项：始终显示，不参与隐藏开关 */
  fixed?: boolean;
  /** 仅桌面客户端显示（Web 端没有内置浏览器） */
  desktopOnly?: boolean;
}

export const NAV_ITEMS: NavItemDefinition[] = [
  { key: 'download', icon: 'fa-download', labelKey: 'downloadManagement', fixed: true },
  { key: 'completed', icon: 'fa-check-circle', labelKey: 'completed', fixed: true },
  { key: 'web-browser', icon: 'fa-globe', labelKey: 'webBrowser', desktopOnly: true },
  { key: 'search', icon: 'fa-search', labelKey: 'search' },
  { key: 'subscriptions', icon: 'fa-rss', labelKey: 'subscriptions' },
  { key: 'conversion', icon: 'fa-exchange-alt', labelKey: 'conversion' },
  { key: 'config', icon: 'fa-cog', labelKey: 'config', fixed: true },
  { key: 'about', icon: 'fa-info-circle', labelKey: 'about' },
  // 独立于导航列表渲染，但同样受 sidebarHiddenItems 控制
  { key: 'ariang', icon: 'fa-link', labelKey: 'ariang' },
];

/** Ariang 是一项独立入口，需要从主导航中拆出来单独渲染 */
export const ARIANG_NAV_KEY = 'ariang';

export const MAIN_NAV_ITEMS = NAV_ITEMS.filter(item => item.key !== ARIANG_NAV_KEY);

/** 可用于设置页的导航项：排除固定项与平台专属项 */
export function selectableNavItems(isDesktop: boolean): NavItemDefinition[] {
  return NAV_ITEMS.filter(item => !item.fixed && (!item.desktopOnly || isDesktop));
}

/** 判断某个导航项是否被用户隐藏 */
export function isNavItemHidden(hiddenItems: unknown, key: string): boolean {
  return Array.isArray(hiddenItems) && hiddenItems.includes(key);
}
