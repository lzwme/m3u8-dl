import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AccountInput, AccountProfile } from '@/types/api';
import { checkAccount, deleteAccount, fetchAccounts, saveAccount } from '@/utils/request';

export const useAccountsStore = defineStore('accounts', () => {
  const accounts = ref<AccountProfile[]>([]);
  const loading = ref(false);
  const saving = ref(false);

  /** 按站点取账号，供任务弹窗与配置页使用 */
  function bySite(site: AccountProfile['site']) {
    return accounts.value.filter(account => account.site === site);
  }

  async function load() {
    loading.value = true;
    try {
      accounts.value = await fetchAccounts();
      return accounts.value;
    } finally {
      loading.value = false;
    }
  }

  async function save(input: AccountInput) {
    saving.value = true;
    try {
      const result = await saveAccount(input);
      if (result.code === 0) await load();
      return result;
    } finally {
      saving.value = false;
    }
  }

  async function check(id: string) {
    const result = await checkAccount(id);
    if (result.code === 0) await load();
    return result;
  }

  async function remove(id: string) {
    const result = await deleteAccount(id);
    if (result.code === 0) await load();
    return result;
  }

  return { accounts, loading, saving, bySite, load, save, check, remove };
});
