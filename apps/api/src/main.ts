import { serve } from '@hono/node-server';
import { loadApiConfig } from '@accountskit/config';
import { createPool } from '@accountskit/database';
import { storageFromConfig } from '@accountskit/files';
import { signedJsonProvider } from '@accountskit/integrations';
import { createLogger } from '@accountskit/observability';
import { createApp } from './app.ts';

const config = loadApiConfig();
const logger = createLogger('api');
const pool = createPool(config.DATABASE_URL);
const app = createApp({
  config,
  pool,
  logger,
  storage: storageFromConfig(config),
  billing: config.BILLING_WEBHOOK_SECRET ? signedJsonProvider(config.BILLING_WEBHOOK_SECRET) : null,
});
const server = serve({ fetch: app.fetch, port: config.API_PORT }, (info) =>
  logger.info('listening', { port: info.port }),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info('stopping', { signal });
    server.close(() => void pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
