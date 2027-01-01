import type { AccountCookie, AccountSite } from '@/types/api';

/** 站点登录页地址：与 Electron 主进程的会话 Cookie 来源保持一致 */
const SITE_LOGIN_URLS: Record<AccountSite, string> = {
  bilibili: 'https://www.bilibili.com',
  weibo: 'https://weibo.com',
  douyin: 'https://www.douyin.com',
};

interface SessionCookiesResult {
  success?: boolean;
  site?: string;
  cookies?: AccountCookie[];
  error?: string;
}

const RESULT_CHANNEL = 'account:session-cookies-result';

/** 在内置浏览器中打开站点登录页（仅桌面端） */
export function openSiteLogin(site: AccountSite) {
  window.electron?.ipc.send('web-browser:load', SITE_LOGIN_URLS[site]);
}

/**
 * 读取内置浏览器会话中该站点的 Cookie（仅桌面端）。
 *
 * Cookie 只在内存中流转：主进程按站点读取 → 渲染进程立即提交给账号库 → 不写入任何本地存储。
 */
export function readSessionCookies(site: AccountSite, timeout = 10_000): Promise<AccountCookie[]> {
  const ipc = window.electron?.ipc;
  if (!ipc) return Promise.reject(new Error('not-native-app'));

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      ipc.removeAllListeners(RESULT_CHANNEL);
      reject(new Error('timeout'));
    }, timeout);

    ipc.on(RESULT_CHANNEL, (result: SessionCookiesResult) => {
      window.clearTimeout(timer);
      ipc.removeAllListeners(RESULT_CHANNEL);
      if (!result?.success) reject(new Error(result?.error || 'unknown'));
      else resolve(result.cookies || []);
    });

    ipc.send('account:session-cookies', site);
  });
}
