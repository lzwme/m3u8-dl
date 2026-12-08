<template>
  <span class="flex items-center text-gray-500">
    <AppIcon :icon="icon" class="mr-1" />
    <span>{{ text }}</span>
  </span>
</template>

<script setup lang="ts">
defineProps<{
  icon: string;
  text: string;
}>();
</script>
