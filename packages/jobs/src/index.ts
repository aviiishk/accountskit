import { randomUUID } from 'node:crypto';
import { one, transaction, type Db, type Pool } from '@accountskit/database';
import { PermanentError } from '@accountskit/integrations';
import { errorFields, type Logger } from '@accountskit/observability';

export * from './handlers.ts';

export interface Job {
  id: string;
  type: string;
  workspaceId: string | null;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
  correlationId: string | null;
}
/** A handler can run more than once for one job (a crash after its work, before "done"), so it must be safe to repeat. */
export type Handler = (job: Job, signal: AbortSignal) => Promise<void>;

const LEASE_SECONDS = 120;

/** Exponential backoff with jitter: about 10 s, 20 s, 40 s ... up to one hour. */
export const backoffSeconds = (attempt: number, random = Math.random()) =>
  Math.round(Math.min(3600, 10 * 2 ** (attempt - 1)) * (0.75 + random / 2));

export async function enqueue(
  db: Db | Pool,
  type: string,
  key: string,
  payload: Record<string, unknown> = {},
  workspaceId: string | null = null,
): Promise<boolean> {
  return Boolean(
    (
      await one<{ id: string | null }>(db, 'select ak.enqueue($1, $2, $3, $4) as id', [
        type,
        workspaceId,
        JSON.stringify(payload),
        key,
      ])
    )?.id,
  );
}

/** Takes one ready job, or one whose worker died and let its lease run out. */
async function claim(pool: Pool, worker: string): Promise<Job | undefined> {
  return transaction(pool, (db) =>
    one<Job>(
      db,
      `update ak.jobs set status = 'running', attempts = attempts + 1, locked_by = $1, locked_until = now() + make_interval(secs => $2)
     where id = (select id from ak.jobs where (status = 'queued' and available_at <= now()) or (status = 'running' and locked_until < now())
       order by available_at for update skip locked limit 1)
     returning id, type, workspace_id as "workspaceId", payload, attempts, max_attempts as "maxAttempts", correlation_id as "correlationId"`,
      [worker, LEASE_SECONDS],
    ),
  );
}

/** Runs one job. Returns false when the queue is empty. */
export async function runOne(
  pool: Pool,
  handlers: ReadonlyMap<string, Handler>,
  logger: Logger,
  worker: string = randomUUID(),
): Promise<boolean> {
  const job = await claim(pool, worker);
  if (!job) return false;
  const start = performance.now();
  // "locked_by" makes sure that a worker which lost its lease cannot overwrite the result of the one that took over.
  const finish = (sql: string, params: unknown[]) =>
    pool.query(
      `update ak.jobs set ${sql}, locked_until = null where id = $1 and locked_by = $2 and status = 'running'`,
      [job.id, worker, ...params],
    );
  try {
    if (job.attempts > job.maxAttempts) throw new PermanentError('LEASE_EXPIRED');
    const handler = handlers.get(job.type);
    if (!handler) throw new PermanentError('UNKNOWN_JOB_TYPE');
    await handler(job, AbortSignal.timeout((LEASE_SECONDS - 10) * 1000));
    await finish("status = 'succeeded', finished_at = now(), last_error = null", []);
    logger.info('job done', {
      jobId: job.id,
      type: job.type,
      attempt: job.attempts,
      ms: Math.round(performance.now() - start),
    });
  } catch (e) {
    const code =
      e instanceof PermanentError
        ? e.code
        : String(errorFields(e)['errorCode'] ?? errorFields(e)['errorType']);
    const dead = e instanceof PermanentError || job.attempts >= job.maxAttempts;
    if (dead) await finish("status = 'dead', finished_at = now(), last_error = $3", [code]);
    else
      await finish("status = 'queued', last_error = $3, available_at = now() + make_interval(secs => $4)", [
        code,
        backoffSeconds(job.attempts),
      ]);
    logger[dead ? 'error' : 'warn'](dead ? 'job dead' : 'job will retry', {
      jobId: job.id,
      type: job.type,
      attempt: job.attempts,
      ...errorFields(e),
    });
  }
  return true;
}

/** Schedules are queue rows with a time bucket as key, so several workers create each run once. */
export async function schedule(pool: Pool, now = new Date()): Promise<void> {
  await enqueue(pool, 'files.purge', `files.purge:${now.toISOString().slice(0, 13)}`);
}
