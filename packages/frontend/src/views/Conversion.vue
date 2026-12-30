<template>
  <Layout>
    <ConversionList
      :tasks="conversionStore.tasks"
      :loading="conversionStore.loading"
      :options="conversionStore.options"
      @start="startTask"
      @cancel="cancelTask"
      @delete="deleteTask"
      @start-all="startAll"
      @clear-done="clearDone"
      @submit="createTask"
    />
  </Layout>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import ConversionList from '@/components/ConversionList.vue';
import Layout from '@/components/Layout.vue';
import { useConversionStore } from '@/stores/conversion';
import type { ConversionTask } from '@/types/conversion';
import { toast } from '@/utils/toast';
import { del, get, post } from '@/utils/request';

const { t } = useI18n();
const conversionStore = useConversionStore();

async function load() {
  const result = await get<ConversionTask[]>('/api/conversions');
  if (result.code === 0 && Array.isArray(result.data)) {
    conversionStore.setTasks(result.data);
  }
}

async function loadOptions() {
  const result = await get<{ videoFormats: string[]; audioFormats: string[]; qualities: string[] }>('/api/conversions/options');
  if (result.code === 0 && result.data) conversionStore.setOptions(result.data);
}

async function createTask(payload: { inputPath: string; format: string; quality: string; startNow: boolean }) {
  const created = await post<ConversionTask>('/api/conversions', {
    inputPath: payload.inputPath,
    format: payload.format,
    quality: payload.quality,
  });
  if (created.code !== 0 || !created.data) {
    toast({ text: created.message || t('conversion.createFailed'), type: 'error' });
    return;
  }
  conversionStore.upsert(created.data);
  if (payload.startNow) await startTask(created.data.id);
}

async function startTask(id: string) {
  const result = await post<ConversionTask>(`/api/conversions/${id}/start`);
  if (result.code !== 0) {
    toast({ text: result.message || t('conversion.startFailed'), type: 'error' });
    return;
  }
  await load();
}

async function cancelTask(id: string) {
  await post(`/api/conversions/${id}/cancel`);
  await load();
}

async function deleteTask(id: string) {
  const result = await del(`/api/conversions/${id}`);
  if (result.code === 0) conversionStore.remove(id);
  else toast({ text: result.message || t('conversion.delete'), type: 'error' });
}

async function startAll() {
  const pending = conversionStore.tasks.filter(task => task.status === 'pending' || task.status === 'failed');
  await Promise.allSettled(pending.map(task => post(`/api/conversions/${task.id}/start`)));
  await load();
}

async function clearDone() {
  const done = conversionStore.tasks.filter(task => task.status === 'done');
  await Promise.allSettled(done.map(task => del(`/api/conversions/${task.id}`)));
  done.forEach(task => conversionStore.remove(task.id));
}

onMounted(async () => {
  conversionStore.loading = true;
  await Promise.all([load(), loadOptions()]);
  conversionStore.loading = false;
});
</script>
