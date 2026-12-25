import type {
  createTool,
  jobQuery,
  Point,
  searchPage,
  setEntitlement,
  Trends,
  trendQuery,
  updateTool,
} from '@accountskit/contracts';
import { one, rows, type Db } from '@accountskit/database';
import type { z } from 'zod';
import { audit, requirePlatform } from './access.ts';
import { AppError, notFound } from './errors.ts';
import { decodeCursor, like, toPage } from './paging.ts';
import { fileRows, searchAudit } from './records.ts';
import { everyDay } from './trends.ts';

type Search = z.output<typeof searchPage>;
type Row = { id: string; cursorTime: string };

/** Counts from the live tables. "24h" and "7d" are rolling windows ending now (UTC). */
export async function overview(db: Db) {
  await requirePlatform(db, 'admin.access');
  const users = (await can(db, 'admin.users.read'))
    ? await one(
        db,
        `select count(*) as total, count(*) filter (where status = 'suspended') as suspended, count(*) filter (where created_at > now() - interval '7 days') as "new7d" from ak.profiles`,
      )
    : null;
  const workspaces = (await can(db, 'admin.workspaces.read'))
    ? await one(
        db,
        `select count(*) as total, count(*) filter (where status = 'suspended') as suspended, (select count(*) from ak.companies where status = 'active') as companies, (select count(*) from ak.tool_installations where status = 'enabled') as "toolInstallations" from ak.workspaces`,
      )
    : null;
  const subscriptions = workspaces
    ? await rows(
        db,
        'select p.name as plan, s.status, count(*) as total from ak.subscriptions s join ak.plans p on p.id = s.plan_id group by 1, 2 order by 3 desc',
      )
    : null;
  const ops = (await can(db, 'admin.ops.read'))
    ? await one(
        db,
        `select (select count(*) from ak.jobs where status = 'queued') as queued, (select count(*) from ak.jobs where status = 'running') as running, (select count(*) from ak.jobs where status = 'dead') as dead,
      (select extract(epoch from now() - min(available_at))::int from ak.jobs where status = 'queued' and available_at <= now()) as "oldestSeconds",
      (select count(*) from ak.integrations where status = 'error') as "integrationsFailing", (select count(*) from ak.integrations where status <> 'disconnected') as integrations,
      (select count(*) from ak.tool_usage_events where created_at > now() - interval '24 hours') as "launches24h",
      (select max(finished_at) from ak.jobs) as "lastFinishedAt"`,
      )
    : null;
  const activity = (await can(db, 'admin.audit.read'))
    ? await rows(
        db,
        `select a.id, a.occurred_at as "occurredAt", a.action, a.target_type as "targetType", a.result, p.email as "actorEmail" from ak.audit_events a left join ak.profiles p on p.id = a.actor_id where a.actor_type = 'platform' order by a.occurred_at desc limit 8`,
      )
    : null;
  return { users, workspaces, subscriptions, ops, activity };
}

const COUNTED = {
  users: ['admin.users.read', 'ak.profiles'],
  workspaces: ['admin.workspaces.read', 'ak.workspaces'],
  launches: ['admin.ops.read', 'ak.tool_usage_events'],
} as const;
/** New users, new workspaces and tool launches for each day. */
export async function trends(db: Db, q: z.output<typeof trendQuery>): Promise<Trends> {
  await requirePlatform(db, 'admin.access');
  const series = async (key: keyof typeof COUNTED): Promise<Point[] | null> => {
    const [permission, table] = COUNTED[key];
    if (!(await can(db, permission))) return null;
    const found = await rows<{ ago: number; total: number }>(
      db,
      `select (now() at time zone $2)::date - (created_at at time zone $2)::date as ago, count(*) as total
       from ${table} where created_at > now() - make_interval(days => $1::int + 1) group by 1`,
      [q.days, q.tz],
    );
    return everyDay(found, q);
  };
  return {
    users: await series('users'),
    workspaces: await series('workspaces'),
    launches: await series('launches'),
  };
}
const can = async (db: Db, perm: string) =>
  (await one<{ ok: boolean }>(db, 'select ak.platform_can($1) as ok', [perm]))!.ok;

export async function listUsers(db: Db, q: Search) {
  await requirePlatform(db, 'admin.users.read');
  return toPage(
    await rows<
      Row & {
        email: string;
        fullName: string | null;
        status: string;
        workspaces: number;
        createdAt: string;
        lastSeenAt: string;
      }
    >(
      db,
      `select p.id, p.email, p.full_name as "fullName", p.status, p.created_at as "createdAt", p.last_seen_at as "lastSeenAt", p.created_at::text as "cursorTime",
       (select count(*) from ak.memberships m where m.user_id = p.id and m.status = 'active') as workspaces
     from ak.profiles p where ($1::text is null or p.email ilike $1 or p.full_name ilike $1) and ($2::text is null or p.status = $2)
       and ($3::timestamptz is null or (p.created_at, p.id) < ($3::timestamptz, $4::uuid)) order by p.created_at desc, p.id desc limit $5`,
      [like(q.q), q.status ?? null, ...decodeCursor(q.cursor), q.limit + 1],
    ),
    q.limit,
  );
}
export async function getUser(db: Db, userId: string) {
  await requirePlatform(db, 'admin.users.read');
  const user = await one(
    db,
    'select id, email, full_name as "fullName", status, created_at as "createdAt", last_seen_at as "lastSeenAt" from ak.profiles where id = $1',
    [userId],
  );
  if (!user) throw notFound();
  const memberships = await rows(
    db,
    'select w.id as "workspaceId", w.name, m.role_key as role, m.status from ak.memberships m join ak.workspaces w on w.id = m.workspace_id where m.user_id = $1 order by m.created_at',
    [userId],
  );
  const history = (await can(db, 'admin.audit.read'))
    ? await rows(
        db,
        `select a.id, a.occurred_at as "occurredAt", a.action, a.reason, a.result, p.email as "actorEmail" from ak.audit_events a left join ak.profiles p on p.id = a.actor_id where a.target_type = 'user' and a.target_id = $1 order by a.occurred_at desc limit 25`,
        [userId],
      )
    : null;
  return { user, memberships, history };
}
export async function setUserStatus(db: Db, userId: string, status: string, reason: string) {
  await requirePlatform(db, 'admin.users.manage');
  await db.query('select ak.admin_set_user_status($1, $2, $3)', [userId, status, reason]);
}

export async function listWorkspaces(db: Db, q: Search) {
  await requirePlatform(db, 'admin.workspaces.read');
  return toPage(
    await rows<
      Row & {
        name: string;
        status: string;
        owner: string | null;
        members: number;
        companies: number;
        tools: number;
        createdAt: string;
      }
    >(
      db,
      `select w.id, w.name, w.status, w.created_at as "createdAt", w.created_at::text as "cursorTime",
       (select p.email from ak.memberships m join ak.profiles p on p.id = m.user_id where m.workspace_id = w.id and m.role_key = 'workspace_owner' and m.status = 'active' order by m.created_at limit 1) as owner,
       (select count(*) from ak.memberships m where m.workspace_id = w.id and m.status = 'active') as members,
       (select count(*) from ak.companies c where c.workspace_id = w.id) as companies,
       (select count(*) from ak.tool_installations i where i.workspace_id = w.id and i.status = 'enabled') as tools
     from ak.workspaces w where ($1::text is null or w.name ilike $1 or w.id::text = $6) and ($2::text is null or w.status = $2)
       and ($3::timestamptz is null or (w.created_at, w.id) < ($3::timestamptz, $4::uuid)) order by w.created_at desc, w.id desc limit $5`,
      [like(q.q), q.status ?? null, ...decodeCursor(q.cursor), q.limit + 1, q.q ?? null],
    ),
    q.limit,
  );
}
export async function getWorkspace(db: Db, ws: string) {
  await requirePlatform(db, 'admin.workspaces.read');
  const workspace = await one(
    db,
    'select id, name, status, created_at as "createdAt" from ak.workspaces where id = $1',
    [ws],
  );
  if (!workspace) throw notFound();
  const members = await rows(
    db,
    `select m.user_id as "userId", coalesce(p.email, '(hidden)') as email, m.role_key as role, m.status from ak.memberships m left join ak.profiles p on p.id = m.user_id where m.workspace_id = $1 order by m.created_at limit 200`,
    [ws],
  );
  const companies = await rows(
    db,
    'select id, name, country_code as "countryCode", currency, status from ak.companies where workspace_id = $1 order by name limit 200',
    [ws],
  );
  const tools = await rows(
    db,
    `select t.slug, t.name, t.entitlement_key as "entitlementKey", ak.has_entitlement($1, t.entitlement_key) as entitled, coalesce(i.status, 'not installed') as installation from ak.tools t left join ak.tool_installations i on i.tool_id = t.id and i.workspace_id = $1 order by t.name`,
    [ws],
  );
  const subscription = await one(
    db,
    'select p.name as plan, s.status, s.current_period_end as "currentPeriodEnd" from ak.subscriptions s join ak.plans p on p.id = s.plan_id where s.workspace_id = $1',
    [ws],
  );
  const overrides = await rows(
    db,
    'select id, entitlement_key as key, granted, reason, expires_at as "expiresAt", created_at as "createdAt" from ak.entitlement_overrides where workspace_id = $1 and revoked_at is null order by created_at desc',
    [ws],
  );
  return { workspace, members, companies, tools, subscription: subscription ?? null, overrides };
}
export async function setWorkspaceStatus(db: Db, ws: string, status: string, reason: string) {
  await requirePlatform(db, 'admin.workspaces.manage');
  await db.query('select ak.admin_set_workspace_status($1, $2, $3)', [ws, status, reason]);
}
export async function overrideEntitlement(db: Db, ws: string, e: z.output<typeof setEntitlement>) {
  await requirePlatform(db, 'admin.entitlements.manage');
  await db.query('select ak.admin_set_entitlement($1, $2, $3, $4, $5)', [
    ws,
    e.key,
    e.granted,
    e.reason,
    e.expiresAt ?? null,
  ]);
}

// ---------------------------------------------------------------- tool registry
const TOOL = `t.id, t.slug, t.name, t.description, t.category, t.icon_key as "iconKey", t.version, t.lifecycle, t.visibility, t.entry_route as "entryRoute", t.entitlement_key as "entitlementKey", t.company_scoped as "companyScoped", t.updated_at as "updatedAt"`;
export async function listRegistry(db: Db) {
  await requirePlatform(db, 'admin.access');
  return rows(
    db,
    `select ${TOOL}, (select count(*) from ak.tool_installations i where i.tool_id = t.id and i.status = 'enabled') as installations,
    (select count(*) from ak.tool_usage_events u where u.tool_id = t.id and u.created_at > now() - interval '7 days') as "launches7d" from ak.tools t order by t.name`,
  );
}
/** The route and entitlement key follow from the slug, so a registry entry can never point somewhere else. */
export async function addTool(db: Db, t: z.output<typeof createTool>): Promise<{ id: string }> {
  await requirePlatform(db, 'admin.tools.manage');
  const r = (await one<{ id: string }>(
    db,
    'insert into ak.tools (slug, name, description, category, icon_key, version, lifecycle, visibility, entry_route, entitlement_key, company_scoped) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id',
    [
      t.slug,
      t.name,
      t.description,
      t.category,
      t.iconKey,
      t.version,
      t.lifecycle,
      t.visibility,
      `/tools/${t.slug}`,
      `tool.${t.slug}`,
      t.companyScoped,
    ],
  ))!;
  await audit(db, {
    action: 'tool_registry.created',
    targetType: 'tool',
    targetId: t.slug,
    platform: true,
    metadata: { lifecycle: t.lifecycle, visibility: t.visibility },
  });
  return r;
}
const TOOL_COLUMNS = {
  name: 'name',
  description: 'description',
  category: 'category',
  iconKey: 'icon_key',
  version: 'version',
  lifecycle: 'lifecycle',
  visibility: 'visibility',
  companyScoped: 'company_scoped',
} as const;
export async function changeTool(db: Db, slug: string, patch: z.output<typeof updateTool>) {
  await requirePlatform(db, 'admin.tools.manage');
  const before = await one<Record<string, unknown>>(
    db,
    `select ${TOOL} from ak.tools t where t.slug = $1 for update`,
    [slug],
  );
  if (!before) throw notFound();
  const keys = (Object.keys(TOOL_COLUMNS) as (keyof typeof TOOL_COLUMNS)[]).filter(
    (k) => patch[k] !== undefined && patch[k] !== before[k],
  );
  if (!keys.length) return;
  await db.query(
    `update ak.tools set ${keys.map((k, i) => `${TOOL_COLUMNS[k]} = $${i + 2}`).join(', ')} where slug = $1`,
    [slug, ...keys.map((k) => patch[k])],
  );
  await audit(db, {
    action: 'tool_registry.updated',
    targetType: 'tool',
    targetId: slug,
    platform: true,
    metadata: Object.fromEntries(keys.map((k) => [k, { from: before[k], to: patch[k] }])),
  });
}
export async function setWorkspaceTool(db: Db, actorId: string, ws: string, slug: string, enabled: boolean) {
  await requirePlatform(db, 'admin.tools.manage');
  const done = await one(
    db,
    `insert into ak.tool_installations (workspace_id, tool_id, status, changed_by) select w.id, t.id, $3, $4 from ak.workspaces w, ak.tools t where w.id = $1 and t.slug = $2
    on conflict (workspace_id, tool_id) do update set status = excluded.status, changed_by = excluded.changed_by returning id`,
    [ws, slug, enabled ? 'enabled' : 'disabled', actorId],
  );
  if (!done) throw notFound();
  await audit(db, {
    action: enabled ? 'tool.enabled' : 'tool.disabled',
    targetType: 'tool',
    targetId: slug,
    workspaceId: ws,
    platform: true,
  });
}

// ---------------------------------------------------------------- platform access, audit, jobs, support
export async function listAssignments(db: Db) {
  await requirePlatform(db, 'admin.access.manage');
  return rows(
    db,
    `select a.id, a.user_id as "userId", p.email, a.role_key as role, a.reason, a.granted_at as "grantedAt", g.email as "grantedBy" from ak.platform_assignments a join ak.profiles p on p.id = a.user_id left join ak.profiles g on g.id = a.granted_by where a.revoked_at is null order by a.granted_at`,
  );
}
export async function grant(db: Db, email: string, role: string, reason: string) {
  await requirePlatform(db, 'admin.access.manage');
  const user = await one<{ id: string }>(db, 'select id from ak.profiles where lower(email) = $1', [email]);
  if (!user)
    throw new AppError(404, 'USER_NOT_FOUND', 'No user has this email address. They must sign up first.');
  await db.query('select ak.admin_grant_role($1, $2, $3)', [user.id, role, reason]);
}
export async function revoke(db: Db, assignmentId: string, reason: string) {
  await requirePlatform(db, 'admin.access.manage');
  await db.query('select ak.admin_revoke_role($1, $2)', [assignmentId, reason]);
}
export async function platformAudit(db: Db, q: Parameters<typeof searchAudit>[2]) {
  await requirePlatform(db, 'admin.audit.read');
  return searchAudit(db, null, q);
}
export async function listJobs(db: Db, q: z.output<typeof jobQuery>) {
  await requirePlatform(db, 'admin.ops.read');
  return toPage(
    await rows<Row>(
      db,
      `select id, type, status, attempts, max_attempts as "maxAttempts", last_error as "lastError", workspace_id as "workspaceId", available_at as "availableAt", created_at as "createdAt", finished_at as "finishedAt", created_at::text as "cursorTime" from ak.jobs
    where ($1::text is null or status = $1) and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid)) order by created_at desc, id desc limit $4`,
      [q.status ?? null, ...decodeCursor(q.cursor), q.limit + 1],
    ),
    q.limit,
  );
}
export async function retryJob(db: Db, jobId: string) {
  await requirePlatform(db, 'admin.ops.manage');
  await db.query('select ak.admin_retry_job($1)', [jobId]);
}
export async function listSupport(db: Db) {
  await requirePlatform(db, 'admin.access');
  return rows(
    db,
    `select s.id, s.workspace_id as "workspaceId", w.name as workspace, o.email as operator, s.operator_id = ak.uid() as mine, s.reason, s.duration_minutes as minutes, a.email as "approvedBy", s.expires_at as "expiresAt", s.created_at as "createdAt",
      case when s.revoked_at is not null then 'revoked' when s.approved_at is null then 'requested' when s.expires_at <= now() then 'expired' else 'active' end as state
    from ak.support_access s left join ak.workspaces w on w.id = s.workspace_id left join ak.profiles o on o.id = s.operator_id left join ak.profiles a on a.id = s.approved_by order by s.created_at desc limit 100`,
  );
}
export async function requestSupport(db: Db, ws: string, reason: string, minutes: number) {
  await requirePlatform(db, 'admin.support_access.request');
  return one(db, 'select ak.support_request($1, $2, $3) as id', [ws, reason, minutes]);
}
export async function approveSupport(db: Db, id: string) {
  await requirePlatform(db, 'admin.support_access.approve');
  await db.query('select ak.support_approve($1)', [id]);
}
export async function revokeSupport(db: Db, id: string) {
  await requirePlatform(db, 'admin.access');
  await db.query('select ak.support_revoke($1)', [id]);
}
/** The document list (names, sizes, dates) during active support access. Every look is audited in the customer's own log. */
export async function supportDocuments(
  db: Db,
  ws: string,
  p: { cursor?: string | undefined; limit: number },
) {
  await requirePlatform(db, 'admin.support_access.request');
  const active = await one<{ ok: boolean }>(
    db,
    "select ak.support_can_read($1, 'documents.metadata') as ok",
    [ws],
  );
  if (!active?.ok)
    throw new AppError(
      403,
      'SUPPORT_ACCESS_REQUIRED',
      'You need active, approved support access for this workspace.',
    );
  await audit(db, {
    action: 'support_access.documents_viewed',
    targetType: 'workspace',
    targetId: ws,
    workspaceId: ws,
    platform: true,
  });
  return fileRows(db, ws, p);
}
