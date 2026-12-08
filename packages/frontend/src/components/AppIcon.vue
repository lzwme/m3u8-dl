<script setup lang="ts">
import { Icon } from '@iconify/vue/offline';
import { computed } from 'vue';
import { normalizeIconName } from '@/utils/iconify';

const props = defineProps<{
  icon: string;
}>();

const iconName = computed(() => normalizeIconName(props.icon));
</script>

<template>
  <Icon :icon="iconName" class="inline-block align-baseline" />
</template>
