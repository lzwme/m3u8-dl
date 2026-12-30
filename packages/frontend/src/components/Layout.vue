<template>
  <div class="app-shell" :class="{ 'is-collapsed': collapsed, 'is-drawer-open': drawerOpen }">
    <div v-if="drawerOpen" class="drawer-mask" aria-hidden="true" @click="drawerOpen = false" />

    <aside
      id="app-sidebar"
      ref="sidebarRef"
      class="shell-sidebar"
      tabindex="-1"
      :inert="isMobile && !drawerOpen"
    >
      <div class="brand">
        <img src="/logo.png" :alt="$t('layout.title')" class="brand-logo" />
        <div class="brand-name nav-label">{{ $t('layout.title') }}</div>
      </div>

      <button class="btn btn-primary new-btn" @click="showNewDownload">
        <AppIcon icon="fa-plus" />
        <span class="nav-label">{{ $t('layout.newDownload') }}</span>
      </button>

      <nav class="nav-list">
        <button
          v-for="item in navItems"
          :key="item.key"
          class="nav-item"
          :class="[`nav-${item.key}`, { active: activeSection === item.key }]"
          :aria-current="activeSection === item.key ? 'page' : undefined"
          :title="item.label"
          @click="switchSection(item.key)"
        >
          <AppIcon :icon="item.icon" class="nav-icon" />
          <span class="nav-label">{{ item.label }}</span>
        </button>
        <button v-if="showAriang" class="nav-item nav-ariang" :title="$t('layout.ariang')" @click="openAriang">
          <AppIcon icon="fa-link" class="nav-icon" />
          <span class="nav-label">{{ $t('layout.ariang') }}</span>
        </button>
      </nav>

      <div class="sidebar-foot">
        <button
          class="btn btn-icon"
          :title="isDark ? $t('layout.toLight') : $t('layout.toDark')"
          :aria-label="isDark ? $t('layout.toLight') : $t('layout.toDark')"
          @click="toggle"
        >
          <AppIcon :icon="isDark ? 'fa-sun' : 'fa-moon'" />
        </button>
        <div class="foot-lang nav-label">
          <LanguageSwitcher />
        </div>
        <button
          class="btn btn-icon collapse-btn"
          :title="collapsed ? $t('layout.expandSidebar') : $t('layout.collapseSidebar')"
          :aria-label="collapsed ? $t('layout.expandSidebar') : $t('layout.collapseSidebar')"
          @click="toggleCollapsed"
        >
          <AppIcon :icon="collapsed ? 'fa-angle-double-right' : 'fa-angle-double-left'" />
        </button>
      </div>
    </aside>

    <header class="shell-topbar">
      <button
        ref="menuBtnRef"
        class="btn btn-icon"
        :title="$t('layout.menu')"
        :aria-label="$t('layout.menu')"
        aria-controls="app-sidebar"
        :aria-expanded="drawerOpen"
        @click="drawerOpen = !drawerOpen"
      >
        <AppIcon icon="fa-bars" />
      </button>
      <span class="topbar-title">{{ currentLabel }}</span>
      <div class="topbar-spacer" />
      <button
        class="btn btn-icon"
        :title="$t('layout.newDownload')"
        :aria-label="$t('layout.newDownload')"
        @click="showNewDownload"
      >
        <AppIcon icon="fa-plus" />
      </button>
    </header>

    <main class="shell-main">
      <div class="page-shell">
        <slot />
      </div>
    </main>

    <!-- 移动端：底部导航替代「开抽屉才能切页」 -->
    <nav class="shell-bottom-nav" aria-label="main">
      <button
        v-for="item in navItems"
        :key="`bottom-${item.key}`"
        class="bottom-nav-item"
        :class="{ active: activeSection === item.key }"
        :aria-current="activeSection === item.key ? 'page' : undefined"
        @click="switchSection(item.key)"
      >
        <AppIcon :icon="item.icon" />
        <span>{{ item.label }}</span>
      </button>
    </nav>

    <!-- 移动端：新建下载的快捷入口 -->
    <button
      v-if="showFab"
      class="shell-fab"
      type="button"
      :title="$t('layout.newDownload')"
      :aria-label="$t('layout.newDownload')"
      @click="showNewDownload"
    >
      <AppIcon icon="fa-plus" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch, inject } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useServerStore } from '@/stores/server';
import { useConfigStore } from '@/stores/config';
import { useTheme } from '@/composables/useTheme';
import LanguageSwitcher from './LanguageSwitcher.vue';
import { envConfig } from '@/utils/env';

const router = useRouter();
const route = useRoute();
const serverStore = useServerStore();
const configStore = useConfigStore();
const { t } = useI18n();
const { isDark, toggle } = useTheme();

const COLLAPSE_KEY = 'm3u8dl-sidebar-collapsed';
const collapsed = ref(localStorage.getItem(COLLAPSE_KEY) === '1');
const drawerOpen = ref(false);
/** 移动端断点与 CSS 保持一致（899px），用于给关起的抽屉加 inert */
const isMobile = ref(window.innerWidth < 900);
const sidebarRef = ref<HTMLElement>();
const menuBtnRef = ref<HTMLElement>();
const isNativeApp = computed(() => envConfig.isNativeApp);

const emit = defineEmits<{
  (e: 'new-download'): void;
}>();

const showGlobalNewDownload = inject<(data?: { url?: string; title?: string }) => void>('showGlobalNewDownload');

const allNavItems = computed(() => [
  { key: 'download', icon: 'fa-download', label: t('layout.downloadManagement'), fixed: true },
  { key: 'completed', icon: 'fa-check-circle', label: t('layout.completed'), fixed: true },
  ...(isNativeApp.value ? [{ key: 'web-browser', icon: 'fa-globe', label: t('layout.webBrowser'), fixed: false }] : []),
  { key: 'search', icon: 'fa-search', label: t('layout.search'), fixed: false },
  { key: 'subscriptions', icon: 'fa-rss', label: t('layout.subscriptions'), fixed: false },
  { key: 'conversion', icon: 'fa-exchange-alt', label: t('layout.conversion'), fixed: false },
  { key: 'config', icon: 'fa-cog', label: t('layout.config'), fixed: true },
  { key: 'about', icon: 'fa-info-circle', label: t('layout.about'), fixed: false },
]);

const hiddenSidebarItems = computed(() => {
  const hidden = configStore.config.sidebarHiddenItems;
  return Array.isArray(hidden) ? hidden : [];
});

const navItems = computed(() =>
  allNavItems.value.filter(item => item.fixed || !hiddenSidebarItems.value.includes(item.key)),
);

const showAriang = computed(() => !hiddenSidebarItems.value.includes('ariang'));

/** FAB 只在下载相关页面出现，避免在设置页遮挡内容 */
const showFab = computed(() => ['download', 'completed'].includes(activeSection.value));

const activeSection = ref('download');
const currentLabel = computed(
  () => allNavItems.value.find(item => item.key === activeSection.value)?.label ?? t('layout.title'),
);

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
  localStorage.setItem(COLLAPSE_KEY, collapsed.value ? '1' : '0');
}

function switchSection(section: string) {
  drawerOpen.value = false;
  const targetPath = `/page/${section}`;
  if (route.path === targetPath) {
    activeSection.value = section;
    return;
  }
  activeSection.value = section;
  router.push(targetPath).catch(err => {
    if (err?.name !== 'NavigationDuplicated') console.error('[Layout] 路由导航失败:', err);
  });
}

function openAriang() {
  const ariangUrl = serverStore.serverInfo?.ariang ? '/ariang/' : 'http://lzw.me/x/ariang/';
  window.open(ariangUrl);
}

function showNewDownload() {
  drawerOpen.value = false;
  if (showGlobalNewDownload) showGlobalNewDownload();
  else emit('new-download');
}

function syncActiveFromRoute() {
  const path = route.path;
  const match = allNavItems.value.find(item => path.startsWith(`/page/${item.key}`));
  if (match) activeSection.value = match.key;
}

watch(() => route.path, syncActiveFromRoute, { immediate: true });
watch(() => route.name, syncActiveFromRoute);

watch(drawerOpen, open => {
  document.body.style.overflow = open ? 'hidden' : '';
  if (!isMobile.value) return;
  // 抽屉打开时把焦点移入侧栏，关闭时还给触发按钮，避免键盘用户迷失
  if (open) nextTick(() => sidebarRef.value?.focus());
  else menuBtnRef.value?.focus();
});

function handleResize() {
  isMobile.value = window.innerWidth < 900;
  if (!isMobile.value) drawerOpen.value = false;
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && drawerOpen.value) drawerOpen.value = false;
}

onMounted(() => {
  window.addEventListener('resize', handleResize);
  document.addEventListener('keydown', handleKeydown);
  handleResize();
});

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
  document.removeEventListener('keydown', handleKeydown);
  document.body.style.overflow = '';
});
</script>

<style scoped>
.app-shell {
  min-height: 100vh;
}

/* 抽屉打开时代码聚焦的容器，不需要自身焦点环（首个可聚焦项会有） */
.shell-sidebar:focus {
  outline: none;
}

.shell-sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 264px;
  padding: 14px 12px;
  background-color: var(--surface);
  /* 顶部一道极淡的品牌光，避免大面积三色渐变 */
  background-image: linear-gradient(180deg, rgb(var(--brand-rgb) / 0.06), transparent 40%);
  border-right: 1px solid var(--line);
  transition:
    width 0.24s var(--ease-soft),
    transform 0.24s var(--ease-soft);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 6px;
  margin-bottom: 6px;
}

.brand-logo {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 9px;
  object-fit: contain;
  box-shadow:
    0 0 0 1px rgb(var(--brand-2-rgb) / 0.35),
    0 8px 18px -8px rgb(var(--brand-2-rgb) / 0.8);
}

.brand-name {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  background-image: var(--grad-text);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  white-space: nowrap;
  overflow: hidden;
}

@supports not ((background-clip: text) or (-webkit-background-clip: text)) {
  .brand-name {
    background-image: none;
    color: var(--ink);
  }
}

.new-btn {
  width: 100%;
  margin: 6px 0 14px;
  height: 2.4rem;
  box-shadow: var(--glow-brand);
}

.new-btn .nav-label {
  overflow: hidden;
  white-space: nowrap;
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-item {
  /* 每个入口一个主题色：图标/指示条用 --nav-accent，激活态文字用 --nav-accent-text 保证 AA */
  --nav-accent: var(--accent-indigo);
  --nav-accent-text: var(--accent-indigo-text);
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 40px;
  padding: 0 10px;
  border-radius: 10px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--ink-2);
  text-align: left;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.nav-web-browser {
  --nav-accent: var(--accent-cyan);
  --nav-accent-text: var(--accent-cyan-text);
}

.nav-completed {
  --nav-accent: var(--accent-emerald);
  --nav-accent-text: var(--accent-emerald-text);
}

.nav-config {
  --nav-accent: var(--accent-amber);
  --nav-accent-text: var(--accent-amber-text);
}

.nav-about {
  --nav-accent: var(--accent-rose);
  --nav-accent-text: var(--accent-rose-text);
}

.nav-ariang {
  --nav-accent: var(--accent-violet);
  --nav-accent-text: var(--accent-violet-text);
}

.nav-item:hover {
  background-color: color-mix(in srgb, var(--nav-accent) 10%, transparent);
  color: var(--ink);
}

.nav-item.active {
  background-image: linear-gradient(90deg, color-mix(in srgb, var(--nav-accent) 18%, transparent), transparent 88%);
  color: var(--nav-accent-text);
}

.nav-item.active::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 50%;
  width: 3px;
  height: 18px;
  border-radius: 0 3px 3px 0;
  background-color: var(--nav-accent);
  box-shadow: 0 0 12px color-mix(in srgb, var(--nav-accent) 70%, transparent);
  transform: translateY(-50%);
}

.nav-icon {
  flex: none;
  display: inline-flex;
  justify-content: center;
  width: 18px;
  font-size: 14px;
  color: var(--nav-accent);
  opacity: 0.55;
  transition:
    opacity 0.15s ease,
    filter 0.15s ease;
}

.nav-item:hover .nav-icon {
  opacity: 0.9;
}

.nav-item.active .nav-icon {
  opacity: 1;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--nav-accent) 65%, transparent));
}

.nav-label {
  overflow: hidden;
  white-space: nowrap;
}

.sidebar-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.foot-lang {
  flex: 1;
  min-width: 0;
}

/* 折叠为图标栏 */
.is-collapsed .shell-sidebar {
  width: 84px;
  padding-inline: 10px;
}

.is-collapsed .brand {
  justify-content: center;
  padding: 0;
}

.is-collapsed .brand-name,
.is-collapsed .nav-label {
  display: none;
}

.is-collapsed .new-btn {
  padding-inline: 0;
}

.is-collapsed .nav-item {
  justify-content: center;
  padding: 0;
}

.is-collapsed .nav-item.active::before {
  left: -10px;
}

.is-collapsed .sidebar-foot {
  flex-direction: column;
}

.is-collapsed .foot-lang {
  display: none;
}

.shell-main {
  margin-left: 264px;
  min-height: 100vh;
  transition: margin-left 0.24s var(--ease-soft);
}

.is-collapsed .shell-main {
  margin-left: 84px;
}

.shell-topbar {
  display: none;
}

@media (max-width: 899px) {
  .shell-sidebar {
    width: 272px;
    transform: translateX(-100%);
    z-index: 40;
  }

  .is-drawer-open .shell-sidebar {
    transform: translateX(0);
    box-shadow: var(--shadow-pop);
  }

  .shell-main,
  .is-collapsed .shell-main {
    margin-left: 0;
  }

  .shell-topbar {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 56px;
    padding: 0 10px;
    background-color: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--line);
  }

  .topbar-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }

  .topbar-spacer {
    flex: 1;
  }

  .is-collapsed .brand-name,
  .collapsed-only {
    display: initial;
  }

  .drawer-mask {
    position: fixed;
    inset: 0;
    z-index: 35;
    background-color: rgb(9 14 24 / 0.45);
    backdrop-filter: blur(2px);
    animation: overlay-in 0.2s ease-out both;
  }

  .collapse-btn {
    display: none;
  }
}

@media (max-width: 899px) {
  .shell-sidebar .nav-label {
    display: initial;
  }
}

/* 底部导航与 FAB 默认隐藏，仅移动端出现 */
.shell-bottom-nav,
.shell-fab {
  display: none;
}

@media (max-width: 899px) {
  .shell-bottom-nav {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 30;
    display: flex;
    align-items: stretch;
    justify-content: space-around;
    height: 60px;
    padding-bottom: env(safe-area-inset-bottom, 0);
    background-color: color-mix(in srgb, var(--surface) 94%, transparent);
    backdrop-filter: blur(12px);
    border-top: 1px solid var(--line);
  }

  .bottom-nav-item {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 3px;
    align-items: center;
    justify-content: center;
    min-width: 0;
    padding: 0 2px;
    border: 0;
    background: none;
    color: var(--ink-3);
    font-size: 10px;
    line-height: 1.2;
    cursor: pointer;
    transition: color 0.15s;
  }

  .bottom-nav-item span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bottom-nav-item.active {
    color: var(--brand);
  }

  .bottom-nav-item:active {
    opacity: 0.7;
  }

  .shell-fab {
    position: fixed;
    right: 16px;
    bottom: calc(60px + 16px + env(safe-area-inset-bottom, 0px));
    z-index: 31;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border: 0;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--accent-indigo), var(--accent-pink));
    color: #fff;
    font-size: 20px;
    cursor: pointer;
    box-shadow: 0 8px 20px -8px rgb(8 145 178 / 0.7);
    transition:
      transform 0.15s,
      opacity 0.15s;
  }

  .shell-fab:active {
    opacity: 0.85;
    transform: scale(0.95);
  }

  /* 给底部导航让出空间，避免最后一行被遮住 */
  .page-shell {
    padding-bottom: 76px;
  }
}
</style>
