import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PermanentError,
  signWebhook,
  type IntegrationAdapter,
} from '../../packages/integrations/src/index.ts';
import { enqueue, enqueueSync, runOne, schedule, type Handler } from '../../packages/jobs/src/index.ts';
import { startPlatform, WEBHOOK_SECRET, type Platform } from './harness.ts';

let p: Platform;
let W: Awaited<ReturnType<Platform['workspace']>>;
let pages = 0;
const adapter: IntegrationAdapter = {
  key: 'fake',
  name: 'Fake',
  direction: 'import',
  async syncPage(ctx) {
    pages++;
    if (ctx.secretRef === 'bad') throw new PermanentError('BAD_CREDENTIALS');
    if (pages === 2) throw new Error('network'); // fails once, after the first page was saved
    const n = Number(ctx.cursor ?? 0) + 1;
    return { cursor: String(n), ok: 10, failed: 0, done: n === 3 };
  },
};
beforeAll(async () => {
  p = await startPlatform({ adapters: new Map([['fake', adapter]]) });
  W = await p.workspace('Epsilon');
});
afterAll(() => p.stop());
const drain = async (handlers = p.handlers) => {
  while (await runOne(p.workerPool, handlers, p.logger));
};
const hurry = () => p.owner.query("update ak.jobs set available_at = now() where status = 'queued'");
const job = async (key: string) =>
  (await p.owner.query('select status, attempts, last_error from ak.jobs where idempotency_key = $1', [key]))
    .rows[0];

describe('queue', () => {
  it('creates one job per key and runs it once with many workers', async () => {
    const made = await Promise.all(
      Array.from({ length: 10 }, () => enqueue(p.workerPool, 'count', 'count:1')),
    );
    expect(made.filter(Boolean).length).toBe(1);
    for (let i = 2; i <= 30; i++) await enqueue(p.workerPool, 'count', `count:${i}`);
    const runs: string[] = [];
    const h = new Map<string, Handler>([['count', async (j) => void runs.push(j.id)]]);
    await Promise.all(Array.from({ length: 6 }, () => drain(h)));
    expect([runs.length, new Set(runs).size]).toEqual([30, 30]);
  });
  it('retries with a delay, then gives up visibly, and an operator can retry it', async () => {
    let fail = true;
    const h = new Map<string, Handler>([
      [
        'flaky',
        async () => {
          if (fail) throw new Error('secret detail');
        },
      ],
    ]);
    await enqueue(p.workerPool, 'flaky', 'flaky:1');
    await runOne(p.workerPool, h, p.logger);
    expect(await job('flaky:1')).toMatchObject({ status: 'queued', attempts: 1 });
    expect(await runOne(p.workerPool, h, p.logger)).toBe(false); // it waits
    for (let i = 0; i < 4; i++) {
      await hurry();
      await runOne(p.workerPool, h, p.logger);
    }
    expect(await job('flaky:1')).toEqual({ status: 'dead', attempts: 5, last_error: 'Error' });
    expect(p.logs.join()).not.toContain('secret detail');
    fail = false;
    const ops = await p.operator('operations_admin');
    const dead = (await p.call(ops, 'GET', '/admin/jobs?status=dead')).body.items;
    expect((await p.call(ops, 'POST', `/admin/jobs/${dead[0].id}/retry`)).status).toBe(204);
    await drain(h);
    expect((await job('flaky:1')).status).toBe('succeeded');
  });
  it('takes over a job whose worker died, and ignores the late result of the first one', async () => {
    await enqueue(p.workerPool, 'slow', 'slow:1');
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const first = runOne(
      p.workerPool,
      new Map<string, Handler>([
        [
          'slow',
          async () => {
            await gate;
            throw new PermanentError('LATE');
          },
        ],
      ]),
      p.logger,
    );
    await expect.poll(async () => (await job('slow:1')).status).toBe('running');
    await p.owner.query(
      "update ak.jobs set locked_until = now() - interval '1 second' where idempotency_key = 'slow:1'",
    );
    await runOne(p.workerPool, new Map<string, Handler>([['slow', async () => {}]]), p.logger);
    release();
    await first;
    expect(await job('slow:1')).toMatchObject({ status: 'succeeded', attempts: 2 });
  });
  it('schedules each period once, and purges deleted files after the retention time', async () => {
    const id = (await p.upload(W.owner, W.id, W.company)).body.id;
    await p.call(W.owner, 'DELETE', `/workspaces/${W.id}/files/${id}`);
    await p.storage.get(`${W.id}/${id}`); // still there
    await p.owner.query("update ak.files set deleted_at = now() - interval '31 days' where id = $1", [id]);
    await Promise.all([schedule(p.workerPool), schedule(p.workerPool)]);
    expect(
      (await p.owner.query("select count(*)::int as n from ak.jobs where type = 'files.purge'")).rows[0].n,
    ).toBe(1);
    await drain();
    await expect(p.storage.get(`${W.id}/${id}`)).rejects.toThrow();
  });
});

describe('billing webhooks', () => {
  const send = (event: object, signature?: string) => {
    const body = JSON.stringify(event);
    return p.raw('/webhooks/billing', {
      method: 'POST',
      body,
      headers: {
        'x-accountskit-signature':
          signature ?? signWebhook(WEBHOOK_SECRET, body, Math.floor(Date.now() / 1000)),
      },
    });
  };
  const event = (status: string, occurredAt: string, id = randomUUID()) => ({
    id,
    type: 'subscription.updated',
    occurredAt,
    data: {
      workspaceId: W.id,
      planKey: 'early_access',
      status,
      currentPeriodEnd: null,
      subscriptionRef: 'sub_1',
    },
  });
  const status = async () =>
    (await p.owner.query('select status from ak.subscriptions where workspace_id = $1', [W.id])).rows[0]
      .status;
  it('refuses bad, missing and old signatures', async () => {
    const e = event('canceled', '2026-01-01T00:00:00Z');
    expect((await send(e, 'v1=abc')).status).toBe(401);
    expect(
      (await send(e, signWebhook('wrong-secret', JSON.stringify(e), Math.floor(Date.now() / 1000)))).status,
    ).toBe(401);
    expect(
      (await send(e, signWebhook(WEBHOOK_SECRET, JSON.stringify(e), Math.floor(Date.now() / 1000) - 3600)))
        .status,
    ).toBe(401);
    expect(await status()).toBe('active');
  });
  it('applies a duplicated event once and ignores one that arrives late', async () => {
    const e = event('past_due', '2026-02-02T00:00:00Z');
    const replies = await Promise.all([send(e), send(e), send(e)]);
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(replies.filter((r) => !r.body.duplicate).length).toBe(1);
    await send(event('active', '2026-02-01T00:00:00Z')); // older than the one above
    await drain();
    expect(await status()).toBe('past_due');
    expect(
      (
        await p.owner.query(
          "select count(*)::int as n from ak.audit_events where action = 'subscription.updated'",
        )
      ).rows[0].n,
    ).toBe(1);
    expect(
      (
        await p.call(W.owner, 'POST', `/workspaces/${W.id}/tools/statement-to-tally/launch`, {
          companyId: W.company,
        })
      ).status,
    ).toBe(402);
    await send(event('active', '2026-02-03T00:00:00Z'));
    await drain();
    expect(await status()).toBe('active');
  });
  it('has no price in the catalog, because none is approved', async () => {
    expect((await p.owner.query('select count(*)::int as n from ak.plan_prices')).rows[0].n).toBe(0);
  });
});

describe('integration sync', () => {
  const start = async (secretRef: string) =>
    (
      await p.owner.query(
        "with i as (insert into ak.integrations (workspace_id, provider, secret_ref, created_by) values ($1, 'fake', $2, $3) returning id) insert into ak.sync_runs (workspace_id, integration_id) select $1, id from i returning id",
        [W.id, secretRef, W.owner.id],
      )
    ).rows[0].id as string;
  const run = async (id: string) =>
    (
      await p.owner.query('select status, cursor, records_ok, error_code from ak.sync_runs where id = $1', [
        id,
      ])
    ).rows[0];
  it('continues from the saved cursor after a failure', async () => {
    const id = await start('good');
    await enqueueSync(p.workerPool, W.id, id);
    await drain();
    expect(await run(id)).toMatchObject({ status: 'running', cursor: '1', records_ok: 10 });
    await hurry();
    await drain();
    expect(await run(id)).toEqual({ status: 'succeeded', cursor: '3', records_ok: 30, error_code: null });
    expect(pages).toBe(4);
  });
  it('shows a permanent failure to the customer, without retrying', async () => {
    const id = await start('bad');
    await enqueueSync(p.workerPool, W.id, id);
    await drain();
    expect(await run(id)).toMatchObject({ status: 'failed', error_code: 'BAD_CREDENTIALS' });
    expect(
      (await p.call(W.owner, 'GET', `/workspaces/${W.id}/integrations`)).body.find(
        (i: { status: string }) => i.status === 'error',
      ).lastRun.errorCode,
    ).toBe('BAD_CREDENTIALS');
  });
  it("refuses a job whose workspace is not the run's workspace", async () => {
    const other = await p.workspace('Zeta');
    const id = await start('good');
    await enqueueSync(p.workerPool, other.id, id);
    await drain();
    expect(await job(`sync:${id}`)).toMatchObject({ status: 'dead', last_error: 'SCOPE_MISMATCH' });
    expect((await run(id)).status).toBe('queued');
  });
});
