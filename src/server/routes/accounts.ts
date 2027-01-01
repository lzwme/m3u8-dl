import type { Express } from 'express';
import { t } from '../../lib/i18n.js';
import { logger } from '../../lib/utils.js';
import type { AccountInput } from '../../types/contract.js';
import { createQrCode, pollQrCode } from '../../video-parser/parsers/bilibili/login.js';
import { getLangFromRequest } from '../app.js';
import type { CredentialsManager } from '../credentials-manager.js';

export interface AccountRouterOptions {
  credentialsManager: CredentialsManager;
  /** 账号变更后广播最新（脱敏）账号列表，让所有打开的页面即时同步 */
  wsSend?: (type?: string, data?: unknown) => void;
}

/**
 * 站点账号（登录态）管理：列表、保存、校验、删除、默认账号与扫码登录。
 *
 * 所有响应与广播都只包含 `AccountProfile`，Cookie 明文不会离开服务端。
 */
export function registerAccountRouters(app: Express, deps: AccountRouterOptions) {
  const { credentialsManager, wsSend } = deps;
  const broadcast = () => wsSend?.('accounts', credentialsManager.list());

  app.get('/api/accounts', (_req, res) => {
    res.json({ code: 0, data: credentialsManager.list() });
  });

  app.post('/api/accounts', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const profile = await credentialsManager.upsert(req.body as AccountInput);
      broadcast();
      res.json({ code: 0, message: t('account.success.saved', lang), data: profile });
    } catch (error) {
      const message = (error as Error)?.message || t('api.error.unknown', lang);
      logger.warn('[accounts]保存失败:', message);
      res.status(400).json({ code: 1, message });
    }
  });

  app.post('/api/accounts/check', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const profile = await credentialsManager.check(String(req.body?.id || ''));
      broadcast();
      res.json({ code: 0, message: t('account.success.checked', lang), data: profile });
    } catch (error) {
      const message = (error as Error)?.message || t('api.error.unknown', lang);
      res.status(400).json({ code: 1, message });
    }
  });

  /** 设置或取消站点默认账号（`isDefault` 缺省为 true） */
  app.post('/api/accounts/default', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const profile = await credentialsManager.setDefault(String(req.body?.id || ''), req.body?.isDefault !== false);
      broadcast();
      res.json({ code: 0, message: t('account.success.defaultUpdated', lang), data: profile });
    } catch (error) {
      const message = (error as Error)?.message || t('api.error.unknown', lang);
      res.status(400).json({ code: 1, message });
    }
  });

  app.post('/api/accounts/delete', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const removed = await credentialsManager.remove(String(req.body?.id || ''));
      if (!removed) {
        res.status(404).json({ code: 1, message: t('account.error.notFound', lang) });
        return;
      }
      broadcast();
      res.json({ code: 0, message: t('account.success.removed', lang) });
    } catch (error) {
      const message = (error as Error)?.message || t('api.error.unknown', lang);
      res.status(400).json({ code: 1, message });
    }
  });

  /** 申请 B 站扫码登录二维码 */
  app.post('/api/accounts/qrcode', async (req, res) => {
    try {
      const info = await createQrCode();
      res.json({ code: 0, data: info });
    } catch (error) {
      const lang = getLangFromRequest(req);
      const message = (error as Error)?.message || t('account.error.qrCodeFailed', lang);
      logger.warn('[accounts]获取二维码失败:', message);
      res.status(400).json({ code: 1, message });
    }
  });

  /**
   * 轮询扫码结果。
   *
   * 登录成功后由服务端直接写入账号库，Cookie 不经过前端；前端只拿到账号信息。
   */
  app.post('/api/accounts/qrcode/poll', async (req, res) => {
    const lang = getLangFromRequest(req);
    const key = String(req.body?.key || '').trim();
    if (!key) {
      res.status(400).json({ code: 1, message: t('api.error.invalidParams', lang) });
      return;
    }

    try {
      const result = await pollQrCode(key);
      if (result.status !== 'success') {
        res.json({ code: 0, data: { status: result.status, message: result.message } });
        return;
      }

      // 支持从账号条目发起「重新登录」：更新已有账号而不是新建重复条目
      const accountId = String(req.body?.accountId || '').trim();
      const existing = accountId ? credentialsManager.get(accountId) : undefined;
      const profile = await credentialsManager.upsert({
        id: existing?.site === 'bilibili' ? existing.id : undefined,
        site: 'bilibili',
        cookies: result.cookies,
      });
      broadcast();
      res.json({ code: 0, message: t('account.success.saved', lang), data: { status: 'success', profile } });
    } catch (error) {
      const message = (error as Error)?.message || t('api.error.unknown', lang);
      logger.warn('[accounts]扫码登录失败:', message);
      res.status(400).json({ code: 1, message });
    }
  });
}
