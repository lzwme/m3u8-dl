import { formatByteSize } from '@lzwme/fe-utils';
import type { Express } from 'express';
import { t } from '../../lib/i18n.js';
import { logger } from '../../lib/utils.js';
import { getLangFromRequest } from '../app.js';
import type { CacheStorageManager } from '../cache-storage.js';
import type { ServerRuntimeConfig } from '../context.js';

export interface StorageRouterOptions {
  cfg: ServerRuntimeConfig;
  cacheStorage: CacheStorageManager;
}

/** 磁盘用量统计与过期缓存清理 */
export function registerStorageRouters(app: Express, options: StorageRouterOptions) {
  const { cfg, cacheStorage } = options;

  app.get('/api/storage', async (_req, res) => {
    const lang = getLangFromRequest(_req);
    try {
      const { usage } = await cacheStorage.inspectStorage();
      res.json({ code: 0, data: usage });
    } catch (error) {
      logger.error('[storage:stats]', error);
      res.status(500).json({ code: 1, message: `${t('api.error.storageStatsFailed', lang)}: ${(error as Error).message}` });
    }
  });

  app.post('/api/storage/cleanup', async (_req, res) => {
    const lang = getLangFromRequest(_req);
    if (cfg.webOptions.cacheRetentionDays <= 0) {
      res.status(400).json({ code: 1, message: t('api.error.cacheCleanupDisabled', lang) });
      return;
    }

    try {
      const result = await cacheStorage.cleanupExpiredCache();
      const message = t('api.success.cacheCleaned', lang, {
        count: result.removedDirectoryCount,
        size: formatByteSize(result.removedSize),
      });
      res.json({
        code: result.errors.length ? 1 : 0,
        message: result.errors.length ? `${message}: ${result.errors.join('; ')}` : message,
        data: result,
      });
    } catch (error) {
      logger.error('[storage:cleanup]', error);
      res.status(500).json({ code: 1, message: (error as Error).message });
    }
  });
}
