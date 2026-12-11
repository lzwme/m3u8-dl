<template>
  <div class="flex items-center justify-center p-8">
    <div class="relative">
      <div class="spinner-ring"></div>
    </div>
    <span v-if="text" class="ml-3 spinner-text">{{ text }}</span>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  text?: string;
}>();
</script>

<style scoped>
.spinner-ring {
  width: 3rem;
  height: 3rem;
  border: 4px solid color-mix(in srgb, var(--brand) 20%, transparent);
  border-top-color: var(--brand);
  border-radius: 9999px;
  animation: spinner-rotate 0.9s linear infinite;
}

.spinner-text {
  color: var(--ink-2);
}

@keyframes spinner-rotate {
  to {
    transform: rotate(360deg);
  }
}
</style>
