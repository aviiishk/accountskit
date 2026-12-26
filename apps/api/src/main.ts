import { serve } from '@hono/node-server';
import { loadApiConfig } from '@accountskit/config';
import { createPool } from '@accountskit/database';
import { storageFromConfig } from '@accountskit/files';
import { signedJsonProvider, smtpMailer } from '@accountskit/integrations';
import { alertTo, createLogger, reportCrashes } from '@accountskit/observability';
import { createApp } from './app.ts';

const config = loadApiConfig();
const logger = createLogger('api', { onError: alertTo(config.ALERT_WEBHOOK_URL, 'API') });
reportCrashes(logger);
const pool = createPool(config.DATABASE_URL);
const app = createApp({
  config,
  pool,
  logger,
  storage: storageFromConfig(config),
  mailer: config.SMTP_URL ? smtpMailer(config.SMTP_URL, config.EMAIL_FROM!, config.EMAIL_REPLY_TO) : null,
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
