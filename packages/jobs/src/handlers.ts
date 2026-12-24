import { one, rows, transaction, type Pool } from '@accountskit/database';
import type { FileStorage } from '@accountskit/files';
import { billingEvent, PermanentError, type IntegrationAdapter } from '@accountskit/integrations';
import { z } from 'zod';
import { enqueue, type Handler } from './index.ts';

interface Deps {
  pool: Pool;
  storage: FileStorage;
  adapters: ReadonlyMap<string, IntegrationAdapter>;
  fileRetentionDays: number;
}

const subscriptionData = z.object({
  workspaceId: z.uuid(),
  planKey: z.string(),
  status: z.enum(['trialing', 'active', 'past_due', 'canceled']),
  currentPeriodEnd: z.iso.datetime({ offset: true }).nullable(),
  subscriptionRef: z.string().max(200),
});

export function createHandlers({
  pool,
  storage,
  adapters,
  fileRetentionDays,
}: Deps): ReadonlyMap<string, Handler> {
  return new Map<string, Handler>([
    [
      'billing.webhook',
      async (job) => {
        const { webhookId } = z.object({ webhookId: z.uuid() }).parse(job.payload);
        await transaction(pool, async (db) => {
          const hook = await one<{ provider: string; payload: unknown }>(
            db,
            'select provider, payload from ak.webhook_events where id = $1 and processed_at is null for update',
            [webhookId],
          );
          if (!hook) return; // already handled
          const event = billingEvent.parse(hook.payload);
          if (event.type === 'subscription.updated') {
            const parsed = subscriptionData.safeParse(event.data);
            if (!parsed.success) throw new PermanentError('BAD_EVENT_DATA');
            const d = parsed.data;
            const plan = await one<{ id: string; name: string }>(
              db,
              'select id, name from ak.plans where key = $1',
              [d.planKey],
            );
            if (!plan) throw new PermanentError('UNKNOWN_PLAN');
            const changed = await one(
              db,
              `update ak.subscriptions set plan_id = $2, status = $3, current_period_end = $4, provider = $5, provider_ref = $6, provider_event_at = $7
            where workspace_id = $1 and (provider_event_at is null or provider_event_at < $7) returning id`,
              [
                d.workspaceId,
                plan.id,
                d.status,
                d.currentPeriodEnd,
                hook.provider,
                d.subscriptionRef,
                event.occurredAt,
              ],
            );
            if (changed) {
              await db.query(
                "select ak.audit('subscription.updated', 'workspace', $1::text, $1::uuid, null, null, $2)",
                [d.workspaceId, JSON.stringify({ plan: d.planKey, status: d.status })],
              );
              await db.query(
                `insert into ak.notifications (user_id, workspace_id, type, title, body, link, dedupe_key)
              select m.user_id, m.workspace_id, 'billing.subscription', 'Subscription updated', $2, '/billing', $3 from ak.memberships m
              where m.workspace_id = $1 and m.role_key = 'workspace_owner' and m.status = 'active'
                and not exists (select 1 from ak.notification_preferences p where p.user_id = m.user_id and p.type = 'billing.subscription' and not p.in_app) on conflict do nothing`,
                [
                  d.workspaceId,
                  `Your workspace is on ${plan.name} (${d.status.replace('_', ' ')}).`,
                  `webhook:${webhookId}`,
                ],
              );
            }
          }
          await db.query('update ak.webhook_events set processed_at = now() where id = $1', [webhookId]);
        });
      },
    ],

    [
      'files.purge',
      async (_job, signal) => {
        const old = await rows<{ id: string; objectKey: string }>(
          pool,
          `select id, object_key as "objectKey" from ak.files where status = 'deleted' and deleted_at < now() - make_interval(days => $1) order by deleted_at limit 200`,
          [fileRetentionDays],
        );
        for (const f of old) {
          signal.throwIfAborted();
          await storage.remove(f.objectKey); // removing twice is harmless
          await pool.query("update ak.files set status = 'purged' where id = $1", [f.id]);
        }
      },
    ],

    [
      'integration.sync',
      async (job, signal) => {
        const { syncRunId } = z.object({ syncRunId: z.uuid() }).parse(job.payload);
        // The tenant comes from the row, and must match the job's own scope.
        const run = await one<{
          workspaceId: string;
          integrationId: string;
          companyId: string | null;
          provider: string;
          secretRef: string | null;
          cursor: string | null;
          status: string;
          enabled: boolean;
        }>(
          pool,
          `select r.workspace_id as "workspaceId", i.id as "integrationId", i.company_id as "companyId", i.provider, i.secret_ref as "secretRef", r.cursor, r.status, i.status <> 'disconnected' and w.status = 'active' as enabled
         from ak.sync_runs r join ak.integrations i on i.id = r.integration_id join ak.workspaces w on w.id = r.workspace_id where r.id = $1`,
          [syncRunId],
        );
        if (!run || run.workspaceId !== job.workspaceId) throw new PermanentError('SCOPE_MISMATCH');
        if (run.status === 'succeeded') return;
        try {
          const adapter = adapters.get(run.provider);
          if (!run.enabled) throw new PermanentError('INTEGRATION_DISABLED');
          if (!adapter) throw new PermanentError('PROVIDER_NOT_AVAILABLE');
          await pool.query(
            "update ak.sync_runs set status = 'running', started_at = coalesce(started_at, now()) where id = $1",
            [syncRunId],
          );
          for (let cursor = run.cursor, done = false; !done;) {
            signal.throwIfAborted();
            const page = await adapter.syncPage({
              workspaceId: run.workspaceId,
              companyId: run.companyId,
              secretRef: run.secretRef,
              cursor,
              signal,
            });
            await pool.query(
              'update ak.sync_runs set cursor = $2, records_ok = records_ok + $3, records_failed = records_failed + $4 where id = $1',
              [syncRunId, page.cursor, page.ok, page.failed],
            );
            cursor = page.cursor;
            done = page.done;
          }
          await pool.query(
            "update ak.sync_runs set status = 'succeeded', finished_at = now() where id = $1",
            [syncRunId],
          );
          await pool.query(
            "update ak.integrations set status = 'connected', last_synced_at = now() where id = $1 and status <> 'disconnected'",
            [run.integrationId],
          );
        } catch (e) {
          if (e instanceof PermanentError || job.attempts >= job.maxAttempts) {
            await pool.query(
              "update ak.sync_runs set status = 'failed', error_code = $2, finished_at = now() where id = $1",
              [syncRunId, e instanceof PermanentError ? e.code : 'RETRIES_EXHAUSTED'],
            );
            await pool.query(
              "update ak.integrations set status = 'error' where id = $1 and status <> 'disconnected'",
              [run.integrationId],
            );
            await pool.query(
              `insert into ak.notifications (user_id, workspace_id, type, title, body, link, dedupe_key)
            select m.user_id, m.workspace_id, 'integration.sync_failed', 'A sync failed', 'Open Integrations to see what happened.', '/integrations', 'sync:' || $2 from ak.memberships m
            where m.workspace_id = $1 and m.role_key in ('workspace_owner', 'workspace_admin') and m.status = 'active'
              and not exists (select 1 from ak.notification_preferences p where p.user_id = m.user_id and p.type = 'integration.sync_failed' and not p.in_app) on conflict do nothing`,
              [run.workspaceId, syncRunId],
            );
          }
          throw e;
        }
      },
    ],
  ]);
}
export const enqueueSync = (pool: Pool, workspaceId: string, syncRunId: string) =>
  enqueue(pool, 'integration.sync', `sync:${syncRunId}`, { syncRunId }, workspaceId);
