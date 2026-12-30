import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { ConversionOptions, ConversionTask } from '@/types/conversion';

/** 格式转换任务。与下载任务完全独立，不共享状态。 */
export const useConversionStore = defineStore('conversion', () => {
  const tasks = ref<ConversionTask[]>([]);
  const options = ref<ConversionOptions>({
    videoFormats: ['mp4'],
    audioFormats: ['mp3'],
    qualities: ['low', 'medium', 'high'],
  });
  const loading = ref(false);

  function setTasks(list: ConversionTask[]) {
    tasks.value = list;
  }

  function upsert(task: ConversionTask) {
    const index = tasks.value.findIndex(item => item.id === task.id);
    if (index >= 0) tasks.value[index] = { ...tasks.value[index], ...task };
    else tasks.value.unshift(task);
  }

  function setProgress(id: string, percent: number) {
    const task = tasks.value.find(item => item.id === id);
    if (task) task.progress = percent;
  }

  function remove(id: string) {
    tasks.value = tasks.value.filter(item => item.id !== id);
  }

  function setOptions(value: ConversionOptions) {
    options.value = value;
  }

  return { tasks, options, loading, setTasks, upsert, setProgress, remove, setOptions };
});
