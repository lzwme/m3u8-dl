<template>
  <header class="page-header">
    <div class="header-text">
      <div class="title-row">
        <h1 class="header-title">{{ title }}</h1>
        <slot name="badge" />
      </div>
      <p v-if="description" class="header-desc">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="header-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<script setup lang="ts">
defineProps<{
  title: string;
  description?: string;
}>();
</script>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.header-text {
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
  /* 亮色端点用 -text 档（pink #be185d），避免 #ec4899 在浅底仅 3.53 */
  background-image: linear-gradient(100deg, var(--ink) 20%, var(--accent-indigo-text) 55%, var(--accent-pink-text) 95%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  line-height: 1.3;
}

@supports not ((background-clip: text) or (-webkit-background-clip: text)) {
  .header-title {
    background-image: none;
    color: var(--ink);
  }
}

.header-desc {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ink-3);
}

.header-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
}

@media (max-width: 640px) {
  .page-header {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    margin-bottom: 12px;
  }

  .header-actions {
    flex-wrap: wrap;
  }

  .header-title {
    font-size: 18px;
  }
}
</style>
