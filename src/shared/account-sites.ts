/**
 * 支持登录态的站点元数据（服务端账号库、WebUI、捕获脚本与 Electron 共用）。
 *
 * 纯数据、无运行环境依赖：根包编译到 `cjs/shared/`，前端与油猴通过相对路径/别名引用。
 */
export const ACCOUNT_SITE_META = {
  bilibili: { domain: '.bilibili.com', rootDomain: 'bilibili.com', url: 'https://www.bilibili.com', labelKey: 'account.siteBilibili' },
  weibo: { domain: '.weibo.com', rootDomain: 'weibo.com', url: 'https://weibo.com', labelKey: 'account.siteWeibo' },
  douyin: { domain: '.douyin.com', rootDomain: 'douyin.com', url: 'https://www.douyin.com', labelKey: 'account.siteDouyin' },
} as const;

export type AccountSite = keyof typeof ACCOUNT_SITE_META;

export const ACCOUNT_SITE_IDS = Object.keys(ACCOUNT_SITE_META) as AccountSite[];
