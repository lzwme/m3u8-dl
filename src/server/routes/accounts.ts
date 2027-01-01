import type { Express } from 'express';
import { t } from '../../lib/i18n.js';
import { logger } from '../../lib/utils.js';
import type { AccountInput } from '../../types/contract.js';
import { getLangFromRequest } from '../app.js';
import type { CredentialsManager } from '../credentials-manager.js';

export interface AccountRouterOptions {
  credentialsManager: CredentialsManager;
}

/**
 * 站点账号（登录态）管理：列表、保存、校验、删除。
 *
 * 所有响应都只包含 `AccountProfile`，Cookie 明文不会离开服务端。
 */
export function registerAccountRouters(app: Express, deps: AccountRouterOptions) {
  const { credentialsManager } = deps;

  app.get('/api/accounts', (_req, res) => {
    res.json({ code: 0, data: credentialsManager.list() });
  });

  app.post('/api/accounts', async (req, res) => {
    const lang = getLangFromRequest(req);
    try {
      const profile = await credentialsManager.upsert(req.body as AccountInput);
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
      res.json({ code: 0, message: t('account.success.checked', lang), data: profile });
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
      res.json({ code: 0, message: t('account.success.removed', lang) });
    } catch (error) {
      const message = (error as Error)?.message || t('api.error.unknown', lang);
      res.status(400).json({ code: 1, message });
    }
  });
}
