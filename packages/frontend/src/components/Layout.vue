<template>
  <div class="app-layout">
    <button class="menu-toggle" @click="toggleSidebar">
      <AppIcon :icon="sidebarCollapsed ? 'fa-bars' : 'fa-times'" />
    </button>
    <div class="sidebar p-4" :class="{ show: !sidebarCollapsed }">
      <div class="mb-8">
        <div class="flex items-center mb-4">
          <img src="/logo.png" :alt="$t('layout.title')" class="w-8 h-8 mr-2" />
          <h1 class="text-xl font-bold text-gray-800">{{ $t('layout.title') }}</h1>
        </div>
        <button
          @click="showNewDownload"
          class="w-full bg-blue-500 hover:bg-blue-600 text-white p-2 rounded-lg flex items-center justify-center transition-colors"
        >
          <AppIcon icon="fa-plus" class="mr-2" />{{ $t('layout.newDownload') }}
        </button>
      </div>
      <nav class="space-y-2">
        <button
          @click="switchSection('download')"
          class="nav-item w-full p-3 rounded-lg flex items-center"
          :class="{ active: activeSection === 'download' }"
        >
          <AppIcon icon="fa-download" class="mr-3" />{{ $t('layout.downloadManagement') }}
        </button>
        <button
          v-if="isNativeApp"
          @click="switchSection('web-browser')"
          class="nav-item w-full p-3 rounded-lg flex items-center"
          :class="{ active: activeSection === 'web-browser' }"
        >
          <AppIcon icon="fa-globe" class="mr-3" />{{ $t('layout.webBrowser') }}
        </button>
        <button
          @click="switchSection('completed')"
          class="nav-item w-full p-3 rounded-lg flex items-center"
          :class="{ active: activeSection === 'completed' }"
        >
          <AppIcon icon="fa-check-circle" class="mr-3" />{{ $t('layout.completed') }}
        </button>
        <button
          @click="switchSection('config')"
          class="nav-item w-full p-3 rounded-lg flex items-center"
          :class="{ active: activeSection === 'config' }"
        >
          <AppIcon icon="fa-cog" class="mr-3" />{{ $t('layout.config') }}
        </button>
        <button
          @click="switchSection('about')"
          class="nav-item w-full p-3 rounded-lg flex items-center"
          :class="{ active: activeSection === 'about' }"
        >
          <AppIcon icon="fa-info-circle" class="mr-3" />{{ $t('layout.about') }}
        </button>
        <button @click="openAriang" class="nav-item w-full p-3 rounded-lg flex items-center">
          <AppIcon icon="fa-link" class="mr-3" />{{ $t('layout.ariang') }}
        </button>
      </nav>
      <div class="mt-4 pt-4 border-t">
        <LanguageSwitcher />
      </div>
    </div>
    <div class="main-content" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, inject } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useServerStore } from '@/stores/server';
import LanguageSwitcher from './LanguageSwitcher.vue';
import { envConfig } from '@/utils/env';

const router = useRouter();
const route = useRoute();
const serverStore = useServerStore();

const sidebarCollapsed = ref(window.innerWidth <= 768);
const activeSection = ref('download');
const isNativeApp = computed(() => envConfig.isNativeApp);

const emit = defineEmits<{
  (e: 'new-download'): void;
}>();

// 注入全局显示下载对话框的方法
const showGlobalNewDownload = inject<(data?: { url?: string; title?: string }) => void>('showGlobalNewDownload');

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value;
}

function switchSection(section: string) {
  console.log('[Layout] switchSection 被调用，section:', section, '当前路径:', route.path);
  if (section === 'ariang') {
    openAriang();
    return;
  }

  const targetPath = `/page/${section}`;
  console.log('[Layout] 准备导航到:', targetPath);

  // 如果已经在目标路径，直接返回
  if (route.path === targetPath) {
    console.log('[Layout] 已在目标路径，跳过导航');
    activeSection.value = section;
    return;
  }

  activeSection.value = section;

  // 使用 nextTick 确保状态更新后再导航
  router.push(targetPath).then(() => {
    console.log('[Layout] 导航成功，当前路径:', route.path, '当前名称:', route.name);
    // 确保 activeSection 与路由同步
    if (route.name) {
      activeSection.value = route.name as string;
    }
  }).catch((err) => {
    // 忽略导航重复的错误
    if (err.name !== 'NavigationDuplicated') {
      console.error('[Layout] 路由导航失败:', err);
    } else {
      console.log('[Layout] 导航重复，已忽略');
    }
  });

  if (window.innerWidth <= 768) {
    sidebarCollapsed.value = true;
  }
}

function openAriang() {
  const serverInfo = serverStore.serverInfo;
  const ariangUrl = serverInfo.ariang ? '/ariang/' : 'http://lzw.me/x/ariang/';
  window.open(ariangUrl);
}

function showNewDownload() {
  // 优先使用全局的下载对话框，如果没有则使用 emit（向后兼容）
  if (showGlobalNewDownload) {
    showGlobalNewDownload();
  } else {
    emit('new-download');
  }
}

function handleResize() {
  if (window.innerWidth > 768) {
    sidebarCollapsed.value = false;
  } else {
    sidebarCollapsed.value = true;
  }
}

watch(
  () => route.name,
  (name) => {
    if (name) {
      activeSection.value = name as string;
    }
  },
  { immediate: true }
);

// 监听路由路径变化，确保导航正确
watch(
  () => route.path,
  (path) => {
    if (path.startsWith('/page/download')) {
      activeSection.value = 'download';
    } else if (path.startsWith('/page/web-browser')) {
      activeSection.value = 'web-browser';
    } else if (path.startsWith('/page/completed')) {
      activeSection.value = 'completed';
    } else if (path.startsWith('/page/config')) {
      activeSection.value = 'config';
    } else if (path.startsWith('/page/about')) {
      activeSection.value = 'about';
    }
  },
  { immediate: true }
);

onMounted(() => {
  window.addEventListener('resize', handleResize);
  handleResize();
});

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
});
</script>

<style scoped>
.app-layout {
  position: relative;
  min-height: 100vh;
}

.main-content {
  transition: margin-left 0.3s ease, width 0.3s ease;
  margin-left: 16rem;
  width: calc(100% - 16rem);
  padding: 0.25rem;
}

.main-content.sidebar-collapsed {
  margin-left: 0;
  width: 100%;
}

.nav-item {
  text-align: left;
}

@media (max-width: 768px) {
  .main-content {
    margin-left: 0 !important;
    width: 100% !important;
    padding: 0.25rem;
  }
}

@media (min-width: 769px) and (max-width: 1024px) {
  .main-content {
    margin-left: 12rem;
    width: calc(100% - 12rem);
  }

  .sidebar {
    width: 12rem;
  }
}
</style>
