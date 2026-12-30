<template>
  <span class="info-tip" @mouseenter="show" @mouseleave="hide" @focusin="show" @focusout="hide">
    <button
      type="button"
      class="info-tip-trigger"
      :aria-label="label || text"
      :aria-describedby="visible ? id : undefined"
      @click.stop="toggle"
    >
      <AppIcon icon="fa-question-circle" />
    </button>
    <Transition name="info-tip-fade">
      <span v-if="visible" :id="id" class="info-tip-bubble" role="tooltip" @mouseenter="show" @mouseleave="hide">
        {{ text }}
      </span>
    </Transition>
  </span>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    /** 提示正文 */
    text: string;
    /** 无障碍标签；缺省用正文 */
    label?: string;
  }>(),
  { label: '' },
);

const id = `info-tip-${Math.random().toString(36).slice(2, 9)}`;
const visible = ref(false);
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function show() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  visible.value = true;
}

function hide() {
  // 延迟关闭，给用户把鼠标移进气泡的时间
  hideTimer = setTimeout(() => {
    visible.value = false;
    hideTimer = null;
  }, 120);
}

function toggle() {
  if (visible.value) {
    if (hideTimer) clearTimeout(hideTimer);
    visible.value = false;
  } else {
    show();
  }
}

onBeforeUnmount(() => {
  if (hideTimer) clearTimeout(hideTimer);
});
</script>

<style scoped>
.info-tip {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.info-tip-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1;
  cursor: help;
  transition: color 0.15s;
}

.info-tip-trigger:hover,
.info-tip-trigger:focus-visible {
  color: var(--brand);
}

.info-tip-trigger:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
  border-radius: 2px;
}

.info-tip-bubble {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  z-index: 60;
  width: max-content;
  max-width: 260px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--ink-1);
  color: var(--surface-1);
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  white-space: normal;
  transform: translateX(-50%);
  pointer-events: auto;
  box-shadow: 0 4px 12px rgb(0 0 0 / 18%);
}

/* 小三角 */
.info-tip-bubble::after {
  position: absolute;
  top: 100%;
  left: 50%;
  width: 0;
  height: 0;
  border: 4px solid transparent;
  border-top-color: var(--ink-1);
  content: '';
  transform: translateX(-50%);
}

.info-tip-fade-enter-active,
.info-tip-fade-leave-active {
  transition:
    opacity 0.15s,
    transform 0.15s;
}

.info-tip-fade-enter-from,
.info-tip-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(3px);
}
</style>
