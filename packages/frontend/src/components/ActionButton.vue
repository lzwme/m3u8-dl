<script setup lang="ts">
import { computed, useAttrs } from 'vue';

type ButtonColor = 'blue' | 'green' | 'red' | 'yellow';
type ButtonVariant = 'text' | 'solid';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    icon: string;
    text: string;
    color?: ButtonColor;
    variant?: ButtonVariant;
  }>(),
  {
    color: 'blue',
    variant: 'text',
  },
);

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();

const attrs = useAttrs();
const attrsWithoutClass = computed(() => {
  const result = { ...attrs };
  delete result.class;
  return result;
});

const textColorMap: Record<ButtonColor, string> = {
  blue: 'text-blue-600 hover:text-blue-800',
  green: 'text-green-500 hover:text-green-600',
  red: 'text-red-500 hover:text-red-600',
  yellow: 'text-yellow-500 hover:text-yellow-600',
};

const solidColorMap: Record<ButtonColor, string> = {
  blue: 'bg-blue-500 hover:bg-blue-600 text-white',
  green: 'bg-green-500 hover:bg-green-600 text-white',
  red: 'bg-red-500 hover:bg-red-600 text-white',
  yellow: 'bg-yellow-500 hover:bg-yellow-600 text-white',
};

const buttonClass = computed(() => [
  'cursor-pointer transition-colors inline-flex items-center',
  props.variant === 'solid' ? 'px-3 py-1 text-sm rounded' : 'hover:underline',
  props.variant === 'solid' ? solidColorMap[props.color] : textColorMap[props.color],
  attrs.class as string | undefined,
]);
</script>

<template>
  <button v-bind="attrsWithoutClass" :class="buttonClass" @click="emit('click', $event)">
    <AppIcon :icon="icon" class="mr-1" />
    <span>{{ text }}</span>
  </button>
</template>
