import type {
  AuditItem,
  auditQuery,
  Billing,
  FileItem,
  NotificationItem,
  Page,
} from '@accountskit/contracts';
import { one, rows, type Db } from '@accountskit/database';
import type { z } from 'zod';
import { audit, requireCompany, requireWorkspace, type Actor } from './access.ts';
import { AppError, notFound } from './errors.ts';
import { decodeCursor, toPage } from './paging.ts';

type Paging = { cursor?: string | undefined; limit: number };
type WithCursor<T> = T & { cursorTime: string };

// ---------------------------------------------------------------- documents
const FILE = `f.id, f.name, f.mime_type as "mimeType", f.size_bytes as "sizeBytes", f.company_id as "companyId", coalesce(p.full_name, p.email) as "uploadedBy", f.created_at as "createdAt", f.created_at::text as "cursorTime"`;
interface FileFilter {
  q?: string | undefined;
  companyId?: string | undefined;
}
export async function fileRows(db: Db, ws: string, p: Paging & FileFilter): Promise<Page<FileItem>> {
  return toPage(
    await rows<WithCursor<FileItem>>(
      db,
      `select ${FILE} from ak.files f left join ak.profiles p on p.id = f.uploaded_by
    where f.workspace_id = $1 and f.status = 'ready' and ($2::timestamptz is null or (f.created_at, f.id) < ($2::timestamptz, $3::uuid))
      and ($5::text is null or strpos(lower(f.name), lower($5)) > 0) and ($6::text is null or f.company_id is not distinct from nullif($6, 'none')::uuid)
    order by f.created_at desc, f.id desc limit $4`,
      [ws, ...decodeCursor(p.cursor), p.limit + 1, p.q || null, p.companyId ?? null],
    ),
    p.limit,
  );
}
export async function listFiles(db: Db, ws: string, p: Paging & FileFilter) {
  await requireWorkspace(db, ws, 'documents.read');
  return fileRows(db, ws, p);
}
export interface NewFile {
  id: string;
  workspaceId: string;
  companyId: string | null;
  objectKey: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}
export async function addFile(db: Db, actor: Actor, f: NewFile, limitBytes: number) {
  await requireCompany(db, f.workspaceId, f.companyId, 'documents.upload');
  const used = (await one<{ n: number }>(db, 'select ak.storage_used($1) as n', [f.workspaceId]))!.n;
  if (used + f.sizeBytes > limitBytes)
    throw new AppError(
      413,
      'STORAGE_FULL',
      'This workspace has no room for the document. Deleted documents free their space after the retention period.',
    );
  await db.query(
    'insert into ak.files (id, workspace_id, company_id, object_key, name, mime_type, size_bytes, sha256, uploaded_by) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [f.id, f.workspaceId, f.companyId, f.objectKey, f.name, f.mimeType, f.sizeBytes, f.sha256, actor.id],
  );
  await audit(db, {
    action: 'document.uploaded',
    targetType: 'file',
    targetId: f.id,
    workspaceId: f.workspaceId,
    companyId: f.companyId,
    metadata: { mimeType: f.mimeType, sizeBytes: f.sizeBytes },
  });
}
/** Being allowed to see the row is not enough: support access shows the list, never the content. */
export async function readableFile(
  db: Db,
  ws: string,
  fileId: string,
  action?: 'document.download_link',
): Promise<{ objectKey: string; name: string; mimeType: string }> {
  await requireWorkspace(db, ws, 'documents.read');
  const f = await one<{ objectKey: string; name: string; mimeType: string; companyId: string | null }>(
    db,
    `select object_key as "objectKey", name, mime_type as "mimeType", company_id as "companyId" from ak.files where workspace_id = $1 and id = $2 and status = 'ready' and ak.can_company(workspace_id, company_id, 'documents.read')`,
    [ws, fileId],
  );
  if (!f) throw notFound();
  if (action)
    await audit(db, {
      action,
      targetType: 'file',
      targetId: fileId,
      workspaceId: ws,
      companyId: f.companyId,
    });
  return f;
}
export async function deleteFile(db: Db, ws: string, fileId: string) {
  await requireWorkspace(db, ws, 'documents.delete');
  if (
    !(await one(
      db,
      "update ak.files set status = 'deleted', deleted_at = now() where workspace_id = $1 and id = $2 and status = 'ready' returning id",
      [ws, fileId],
    ))
  )
    throw notFound();
  await audit(db, { action: 'document.deleted', targetType: 'file', targetId: fileId, workspaceId: ws });
}

// ---------------------------------------------------------------- notifications
export async function listNotifications(db: Db, actor: Actor, p: Paging): Promise<Page<NotificationItem>> {
  return toPage(
    await rows<WithCursor<NotificationItem>>(
      db,
      `select id, type, title, body, link, workspace_id as "workspaceId", read_at as "readAt", created_at as "createdAt", created_at::text as "cursorTime" from ak.notifications
    where user_id = $1 and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid)) order by created_at desc, id desc limit $4`,
      [actor.id, ...decodeCursor(p.cursor), p.limit + 1],
    ),
    p.limit,
  );
}
export async function markRead(db: Db, actor: Actor, ids: string[] | 'all') {
  await db.query(
    'update ak.notifications set read_at = now() where user_id = $1 and read_at is null and ($2::uuid[] is null or id = any($2))',
    [actor.id, ids === 'all' ? null : ids],
  );
}
export async function getPreferences(db: Db, actor: Actor): Promise<Record<string, boolean>> {
  return Object.fromEntries(
    (
      await rows<{ type: string; in_app: boolean }>(
        db,
        'select type, in_app from ak.notification_preferences where user_id = $1',
        [actor.id],
      )
    ).map((r) => [r.type, r.in_app]),
  );
}
export async function setPreference(db: Db, actor: Actor, type: string, inApp: boolean) {
  await db.query(
    'insert into ak.notification_preferences (user_id, type, in_app) values ($1, $2, $3) on conflict (user_id, type) do update set in_app = excluded.in_app',
    [actor.id, type, inApp],
  );
}

// ---------------------------------------------------------------- billing, integrations, audit
export async function getBilling(db: Db, ws: string, providerConnected: boolean): Promise<Billing> {
  await requireWorkspace(db, ws, 'billing.read');
  const s = await one<{ key: string; name: string; description: string; status: string; end: string | null }>(
    db,
    'select p.key, p.name, p.description, s.status, s.current_period_end as "end" from ak.subscriptions s join ak.plans p on p.id = s.plan_id where s.workspace_id = $1',
    [ws],
  );
  const keys = await rows<{ name: string }>(
    db,
    "select t.name from ak.tools t where t.visibility = 'customer' and ak.has_entitlement($1, t.entitlement_key) order by t.name",
    [ws],
  );
  return {
    plan: s ? { key: s.key, name: s.name, description: s.description } : null,
    status: s?.status ?? null,
    currentPeriodEnd: s?.end ?? null,
    providerConnected,
    entitlements: keys.map((k) => k.name),
  };
}
export async function listIntegrations(db: Db, ws: string) {
  await requireWorkspace(db, ws, 'integrations.read');
  return rows(
    db,
    `select i.id, i.provider, i.status, i.last_synced_at as "lastSyncedAt", c.name as company,
      (select json_build_object('status', r.status, 'ok', r.records_ok, 'failed', r.records_failed, 'errorCode', r.error_code, 'at', r.created_at) from ak.sync_runs r where r.integration_id = i.id order by r.created_at desc limit 1) as "lastRun"
    from ak.integrations i left join ak.companies c on c.id = i.company_id where i.workspace_id = $1 order by i.created_at limit 200`,
    [ws],
  );
}
export async function searchAudit(
  db: Db,
  ws: string | null,
  q: z.output<typeof auditQuery>,
): Promise<Page<AuditItem>> {
  if (ws) await requireWorkspace(db, ws, 'audit.read');
  return toPage(
    await rows<WithCursor<AuditItem>>(
      db,
      `select a.id, a.occurred_at as "occurredAt", a.actor_id as "actorId", p.email as "actorEmail", a.actor_type as "actorType", a.action, a.target_type as "targetType", a.target_id as "targetId",
      a.workspace_id as "workspaceId", a.result, a.reason, a.request_id as "requestId", a.metadata, a.occurred_at::text as "cursorTime"
    from ak.audit_events a left join ak.profiles p on p.id = a.actor_id
    where ($1::uuid is null or a.workspace_id = $1) and ($2::timestamptz is null or (a.occurred_at, a.id) < ($2::timestamptz, $3::uuid))
      and ($5::text is null or starts_with(a.action, $5)) and ($6::uuid is null or a.actor_id = $6) and ($7::text is null or a.target_id = $7)
      and ($8::text is null or a.result = $8) and ($9::timestamptz is null or a.occurred_at >= $9) and ($10::timestamptz is null or a.occurred_at < $10)
    order by a.occurred_at desc, a.id desc limit $4`,
      [
        ws,
        ...decodeCursor(q.cursor),
        q.limit + 1,
        q.action || null,
        q.actorId ?? null,
        q.targetId || null,
        q.result ?? null,
        q.from ?? null,
        q.to ?? null,
      ],
    ),
    q.limit,
  );
}
