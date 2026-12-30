<template>
  <div class="empty-state">
    <div class="empty-art">
      <span class="art-ring art-ring-1" />
      <span class="art-ring art-ring-2" />
      <span class="art-core" :class="{ 'is-filtered': filtered }">
        <AppIcon :icon="filtered ? 'fa-search' : icon || 'fa-cloud-download-alt'" />
      </span>
    </div>
    <h3 class="empty-title">{{ filtered ? $t('emptyState.noMatch') : title || $t('emptyState.noTasks') }}</h3>
    <p class="empty-desc">{{ filtered ? $t('emptyState.noMatchDesc') : desc || $t('emptyState.desc') }}</p>
    <button v-if="filtered" class="btn btn-secondary empty-cta" @click="$emit('clear-filter')">
      <AppIcon icon="fa-filter" />
      {{ $t('emptyState.clearFilter') }}
    </button>
    <button v-else class="btn btn-primary empty-cta" @click="$emit('new-download')">
      <AppIcon icon="fa-plus" />
      {{ ctaText || $t('emptyState.addTask') }}
    </button>
    <p v-if="!filtered" class="empty-hint">{{ hint || $t('emptyState.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 是否为「有筛选条件但无结果」的场景 */
    filtered?: boolean;
    /** 以下为空状态文案/图标的覆盖项，未传时使用下载任务的默认文案 */
    icon?: string;
    title?: string;
    desc?: string;
    hint?: string;
    ctaText?: string;
  }>(),
  { filtered: false },
);

defineEmits<{
  (e: 'new-download'): void;
  (e: 'clear-filter'): void;
}>();
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 56px 24px 64px;
  text-align: center;
}

.empty-art {
  position: relative;
  display: grid;
  place-items: center;
  width: 108px;
  height: 108px;
  margin-bottom: 18px;
}

.art-core {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: 20px;
  background-image: var(--grad-brand);
  color: #fff;
  font-size: 24px;
  box-shadow: var(--glow-strong);
  /* 空状态是长停留页面：用极慢的呼吸感，不做快速浮动 */
  animation: core-float 9s ease-in-out infinite;
}

.art-core.is-filtered {
  background-image: linear-gradient(135deg, var(--accent-cyan), var(--accent-indigo));
  color: #fff;
  box-shadow: 0 16px 32px -16px rgb(8 145 178 / 0.7);
  animation: none;
}

.art-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--brand) 35%, transparent);
}

/* 极慢旋转，只做氛围不做焦点；reduced-motion 下由全局规则停掉 */
.art-ring-1 {
  inset: 8px;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--accent-pink) 45%, transparent);
  animation: ring-spin 90s linear infinite;
}

.art-ring-2 {
  inset: 0;
  border-style: dashed;
  opacity: 0.7;
  border-color: color-mix(in srgb, var(--accent-cyan) 45%, transparent);
  animation: ring-spin 120s linear infinite reverse;
}

@keyframes ring-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes core-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-3px);
  }
}

.empty-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.empty-desc {
  max-width: 380px;
  margin-top: 6px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-3);
}

.empty-cta {
  margin-top: 18px;
}

.empty-hint {
  margin-top: 14px;
  font-size: 11.5px;
  letter-spacing: 0.02em;
  color: var(--ink-3);
  opacity: 0.85;
}
</style>
