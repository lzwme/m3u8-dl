import type { Express } from 'express';
import { t } from '../../lib/i18n.js';
import { getLangFromRequest } from '../app.js';
import type { SubscriptionManager } from '../subscription-manager.js';

export interface SubscriptionRouterOptions {
  subscriptionManager: SubscriptionManager;
}

/** 播放页订阅：列表、增删改与手动检查 */
export function registerSubscriptionRouters(app: Express, options: SubscriptionRouterOptions) {
  const { subscriptionManager } = options;

  app.get('/api/subscriptions', (_req, res) => {
    res.json({ code: 0, data: subscriptionManager.list() });
  });
  app.post('/api/subscriptions', (req, res) => {
    try {
      res.json({ code: 0, data: subscriptionManager.add(req.body) });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });
  app.patch('/api/subscriptions/:id', (req, res) => {
    try {
      res.json({ code: 0, data: subscriptionManager.update(req.params.id, req.body) });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });
  app.delete('/api/subscriptions/:id', (req, res) => {
    const lang = getLangFromRequest(req);
    const removed = subscriptionManager.remove(req.params.id);
    res.json({ code: removed ? 0 : 1, message: removed ? undefined : t('subscription.notFound', lang) });
  });
  app.post('/api/subscriptions/:id/check', async (req, res) => {
    try {
      const data = await subscriptionManager.check(req.params.id);
      res.json({ code: 0, data });
    } catch (error) {
      res.status(400).json({ code: 1, message: (error as Error).message });
    }
  });
}
