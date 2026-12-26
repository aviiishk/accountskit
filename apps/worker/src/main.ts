import { setTimeout as sleep } from 'node:timers/promises';
import { loadWorkerConfig } from '@accountskit/config';
import { createPool } from '@accountskit/database';
import { storageFromConfig } from '@accountskit/files';
import { adapters } from '@accountskit/integrations';
import { createHandlers, runOne, schedule } from '@accountskit/jobs';
import { alertTo, createLogger, errorFields, heartbeat, reportCrashes } from '@accountskit/observability';

const config = loadWorkerConfig();
const logger = createLogger('worker', { onError: alertTo(config.ALERT_WEBHOOK_URL, 'worker') });
reportCrashes(logger);
const pool = createPool(config.WORKER_DATABASE_URL, config.WORKER_CONCURRENCY + 2);
const handlers = createHandlers({
  pool,
  storage: storageFromConfig(config),
  adapters,
  fileRetentionDays: config.FILE_RETENTION_DAYS,
});
const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort());

async function loop(step: () => Promise<boolean>, idleMs: number) {
  while (!stop.signal.aborted) {
    let busy = false;
    try {
      busy = await step();
    } catch (e) {
      logger.error('worker loop error', errorFields(e));
    }
    if (!busy) await sleep(idleMs, undefined, { signal: stop.signal }).catch(() => {});
  }
}

logger.info('started', { concurrency: config.WORKER_CONCURRENCY });
await Promise.all([
  loop(async () => {
    await schedule(pool);
    await heartbeat(config.WORKER_HEARTBEAT_URL); // after the database answered, so it means more than "running"
    return false;
  }, 60_000),
  ...Array.from({ length: config.WORKER_CONCURRENCY }, () =>
    loop(() => runOne(pool, handlers, logger), 1_000),
  ),
]);
await pool.end(); // running jobs have finished; anything cut off is picked up again when its lease ends
logger.info('stopped');
