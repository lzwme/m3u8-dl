import { computed, ref } from 'vue';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'theme';
/** 与 main.css 的 --canvas 保持一致，用于浏览器地址栏/状态栏着色 */
const THEME_COLOR = { light: '#f4f5fb', dark: '#0a0d16' } as const;
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    /* ignore */
  }
  return 'system';
}

const mode = ref<ThemeMode>(readMode());
const systemDark = ref(media?.matches ?? false);

function applyTheme() {
  if (typeof document === 'undefined') return;
  const isDark = mode.value === 'dark' || (mode.value === 'system' && systemDark.value);
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  // 手动切换时系统偏好可能相反，需同步浏览器 UI 配色与原生控件（滚动条、下拉框）配色
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = isDark ? THEME_COLOR.dark : THEME_COLOR.light;
}

// 系统主题变化时，若处于跟随模式需要同步
media?.addEventListener('change', event => {
  systemDark.value = event.matches;
  if (mode.value === 'system') applyTheme();
});

applyTheme();

/** 全局主题（模块级单例，组件间共享同一份状态） */
export function useTheme() {
  const isDark = computed(() => mode.value === 'dark' || (mode.value === 'system' && systemDark.value));

  function setMode(next: ThemeMode) {
    mode.value = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    applyTheme();
  }

  /** 在亮色与暗色之间切换（点击即固定，不再跟随系统） */
  function toggle() {
    setMode(isDark.value ? 'light' : 'dark');
  }

  return { mode, isDark, setMode, toggle };
}
