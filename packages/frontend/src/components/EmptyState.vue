<template>
  <div class="empty-state">
    <div class="empty-art">
      <span class="art-ring art-ring-1" />
      <span class="art-ring art-ring-2" />
      <span class="art-core" :class="{ 'is-filtered': filtered }">
        <AppIcon :icon="filtered ? 'fa-search' : 'fa-cloud-download-alt'" />
      </span>
    </div>
    <h3 class="empty-title">{{ filtered ? $t('emptyState.noMatch') : $t('emptyState.noTasks') }}</h3>
    <p class="empty-desc">{{ filtered ? $t('emptyState.noMatchDesc') : $t('emptyState.desc') }}</p>
    <button v-if="filtered" class="btn btn-secondary empty-cta" @click="$emit('clear-filter')">
      <AppIcon icon="fa-filter" />
      {{ $t('emptyState.clearFilter') }}
    </button>
    <button v-else class="btn btn-primary empty-cta" @click="$emit('new-download')">
      <AppIcon icon="fa-plus" />
      {{ $t('emptyState.addTask') }}
    </button>
    <p v-if="!filtered" class="empty-hint">{{ $t('emptyState.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 是否为「有筛选条件但无结果」的场景 */
    filtered?: boolean;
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
  background-image: linear-gradient(140deg, var(--brand), color-mix(in srgb, var(--brand) 45%, #a9baff));
  color: #fff;
  font-size: 24px;
  box-shadow: 0 16px 32px -16px rgb(79 110 247 / 0.65);
}

.art-core.is-filtered {
  background-image: none;
  background-color: var(--surface-3);
  color: var(--ink-3);
  box-shadow: none;
}

.art-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid var(--line);
}

.art-ring-1 {
  inset: 8px;
}

.art-ring-2 {
  inset: 0;
  border-style: dashed;
  opacity: 0.7;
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
