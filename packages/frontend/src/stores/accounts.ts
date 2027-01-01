import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { AccountInput, AccountProfile } from '@/types/api';
import { checkAccount, deleteAccount, fetchAccounts, saveAccount, setAccountDefault } from '@/utils/request';

export const useAccountsStore = defineStore('accounts', () => {
  const accounts = ref<AccountProfile[]>([]);
  const loading = ref(false);
  const saving = ref(false);

  /** 按站点取账号，供任务弹窗与配置页使用 */
  function bySite(site: AccountProfile['site']) {
    return accounts.value.filter(account => account.site === site);
  }

  /** 站点默认账号；未设置时返回 undefined（服务端会退化为最近更新的账号） */
  function defaultFor(site: AccountProfile['site']) {
    return accounts.value.find(account => account.site === site && account.isDefault);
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

  /** 直接应用服务端广播的账号列表（WS `accounts` 消息） */
  function setAccounts(list: AccountProfile[]) {
    accounts.value = Array.isArray(list) ? list : [];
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

  async function setDefault(id: string, isDefault = true) {
    const result = await setAccountDefault(id, isDefault);
    if (result.code === 0) await load();
    return result;
  }

  async function remove(id: string) {
    const result = await deleteAccount(id);
    if (result.code === 0) await load();
    return result;
  }

  return { accounts, loading, saving, bySite, defaultFor, load, setAccounts, save, check, setDefault, remove };
});
