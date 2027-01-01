import type { CookieEntry } from './lib/credentials.js';
import type { CredentialsManager } from './server/credentials-manager.js';

export interface CliAccountResolution {
  accountId?: string;
  cookies?: CookieEntry[];
  warnings: string[];
  /** 显式指定的账号或站点名在账号库中不存在 */
  explicitNotFound?: boolean;
}

/**
 * 解析 CLI 下载任务应使用的账号登录态。
 *
 * - 显式 `--account`：按 id 或站点名解析，解析不到视为错误。
 * - 未指定：逐 URL 按域名匹配站点默认（或最近更新）账号；Cookie 合并后仍由
 *   `resolveRequestHeaders` 按目标域作用域注入，不会跨站发送。
 */
export function resolveCliAccounts(manager: CredentialsManager, urls: string[], accountRef?: string): CliAccountResolution {
  if (accountRef) {
    const { account, warnings } = manager.resolveWithWarnings(accountRef, urls[0] || '');
    if (!account) return { warnings, explicitNotFound: true };
    return { accountId: account.id, cookies: account.cookies, warnings };
  }

  const accountIds = new Set<string>();
  const cookieMap = new Map<string, CookieEntry>();
  const warningSet = new Set<string>();

  for (const url of urls) {
    const { account, warnings } = manager.resolveWithWarnings(undefined, url);
    for (const warning of warnings) warningSet.add(warning);
    if (!account) continue;
    accountIds.add(account.id);
    for (const cookie of account.cookies) {
      cookieMap.set(`${cookie.domain}|${cookie.path || '/'}|${cookie.name}`, cookie);
    }
  }

  return {
    accountId: accountIds.size === 1 ? [...accountIds][0] : undefined,
    cookies: cookieMap.size ? [...cookieMap.values()] : undefined,
    warnings: [...warningSet],
  };
}
