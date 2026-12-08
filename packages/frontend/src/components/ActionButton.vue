<script setup lang="ts">
import { computed, useAttrs } from 'vue';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    icon: string;
    text?: string;
    variant?: ButtonVariant;
    size?: 'sm' | 'md';
    /** 仅 variant=icon 时生效：悬停显示危险色 */
    danger?: boolean;
    disabled?: boolean;
  }>(),
  {
    variant: 'secondary',
    size: 'md',
    danger: false,
    disabled: false,
  },
);

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();

const attrs = useAttrs();

const classes = computed(() => [
  'btn',
  `btn-${props.variant}`,
  props.size === 'sm' ? 'btn-sm' : '',
  props.variant === 'icon' && props.danger ? 'is-danger' : '',
  attrs.class as string | undefined,
]);
</script>

<template>
  <button v-bind="{ ...attrs, class: undefined }" :class="classes" :disabled="disabled" @click="emit('click', $event)">
    <AppIcon :icon="icon" />
    <span v-if="text">{{ text }}</span>
  </button>
</template>
