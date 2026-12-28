import { createHash, randomBytes } from 'node:crypto';
import type {
  Company,
  Invitation,
  Me,
  Member,
  Overview,
  Page,
  PlatformPermission,
  Usage,
  WorkspaceSummary,
} from '@accountskit/contracts';
import type {
  acceptInvitation,
  createCompany,
  createInvitation,
  trendQuery,
  updateCompany,
  updateMember,
} from '@accountskit/contracts';
import { one, rows, type Db } from '@accountskit/database';
import type { z } from 'zod';
import { audit, requireCompany, requireWorkspace, type Actor } from './access.ts';
import { AppError, notFound } from './errors.ts';
import { everyDay } from './trends.ts';

const COMPANY = `id, name, legal_name as "legalName", gstin, country_code as "countryCode", currency, timezone, fy_start_month as "fyStartMonth", status`;

export async function getMe(db: Db, actor: Actor): Promise<Me> {
  const user = await one<Me['user']>(
    db,
    'select id, email, full_name as "fullName" from ak.profiles where id = $1',
    [actor.id],
  );
  const spaces = await rows<Omit<WorkspaceSummary, 'companies'>>(
    db,
    `select w.id, w.name, w.status, m.role_key as role,
       (select array_agg(permission_key order by permission_key) from ak.role_permissions where role_key = m.role_key) as permissions
     from ak.memberships m join ak.workspaces w on w.id = m.workspace_id
     where m.user_id = $1 and m.status = 'active' order by w.created_at`,
    [actor.id],
  );
  const companies = await rows<Company & { workspaceId: string }>(
    db,
    `select ${COMPANY}, workspace_id as "workspaceId" from ak.companies where workspace_id = any($1) order by name`,
    [spaces.map((s) => s.id)],
  );
  const roles = await rows<{ role: string }>(
    db,
    'select role_key as role from ak.platform_assignments where user_id = $1 and revoked_at is null',
    [actor.id],
  );
  const perms = await rows<{ key: PlatformPermission }>(
    db,
    "select key from ak.permissions where domain = 'platform' and ak.platform_can(key) order by key",
  );
  const unread = await one<{ n: number }>(
    db,
    'select count(*) as n from ak.notifications where user_id = $1 and read_at is null',
    [actor.id],
  );
  return {
    user: user!,
    workspaces: spaces.map((s) => ({
      ...s,
      companies: companies.filter((c) => c.workspaceId === s.id).map(({ workspaceId: _w, ...c }) => c),
    })),
    platform: {
      assigned: roles.length > 0,
      roles: roles.map((r) => r.role),
      permissions: perms.map((p) => p.key),
    },
    unreadNotifications: unread!.n,
  };
}

export async function updateMe(db: Db, actor: Actor, fullName: string) {
  await db.query('update ak.profiles set full_name = $2 where id = $1', [actor.id, fullName]);
}

export async function setTwoStep(db: Db, enabled: boolean) {
  await db.query('select ak.set_two_step($1)', [enabled]);
}

export async function createWorkspace(db: Db, name: string): Promise<{ id: string }> {
  return (await one<{ id: string }>(db, 'select ak.create_workspace($1) as id', [name]))!;
}
export async function renameWorkspace(db: Db, ws: string, name: string) {
  await requireWorkspace(db, ws, 'workspace.update');
  // No row: the person lost access after the check above. Nothing changed, so nothing may be recorded.
  if (!(await one(db, 'update ak.workspaces set name = $2 where id = $1 returning id', [ws, name])))
    throw notFound();
  await audit(db, {
    action: 'workspace.updated',
    targetType: 'workspace',
    targetId: ws,
    workspaceId: ws,
    metadata: { fields: ['name'] },
  });
}

export async function leaveWorkspace(db: Db, ws: string) {
  await db.query('select ak.leave_workspace($1)', [ws]);
}

export async function createCompanyIn(
  db: Db,
  actor: Actor,
  ws: string,
  c: z.output<typeof createCompany>,
): Promise<{ id: string }> {
  await requireWorkspace(db, ws, 'company.create');
  const r = (await one<{ id: string }>(
    db,
    `insert into ak.companies (workspace_id, name, legal_name, country_code, currency, timezone, fy_start_month, created_by, gstin)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
    [
      ws,
      c.name,
      c.legalName ?? null,
      c.countryCode,
      c.currency,
      c.timezone,
      c.fyStartMonth,
      actor.id,
      c.gstin ?? null,
    ],
  ))!;
  await audit(db, {
    action: 'company.created',
    targetType: 'company',
    targetId: r.id,
    workspaceId: ws,
    companyId: r.id,
  });
  return r;
}
const COMPANY_COLUMNS = {
  name: 'name',
  legalName: 'legal_name',
  gstin: 'gstin',
  countryCode: 'country_code',
  currency: 'currency',
  timezone: 'timezone',
  fyStartMonth: 'fy_start_month',
  status: 'status',
} as const;
export async function updateCompanyIn(
  db: Db,
  ws: string,
  company: string,
  patch: z.output<typeof updateCompany>,
) {
  await requireWorkspace(db, ws, 'company.update');
  const keys = (Object.keys(COMPANY_COLUMNS) as (keyof typeof COMPANY_COLUMNS)[]).filter(
    (k) => patch[k] !== undefined,
  );
  if (!keys.length) throw new AppError(400, 'VALIDATION_FAILED', 'Nothing to change.');
  const done = await one(
    db,
    `update ak.companies set ${keys.map((k, i) => `${COMPANY_COLUMNS[k]} = $${i + 3}`).join(', ')} where workspace_id = $1 and id = $2 returning id`,
    [ws, company, ...keys.map((k) => patch[k])],
  );
  if (!done) throw notFound();
  await audit(db, {
    action: 'company.updated',
    targetType: 'company',
    targetId: company,
    workspaceId: ws,
    companyId: company,
    metadata: { fields: keys },
  });
}

export async function listMembers(db: Db, ws: string): Promise<Member[]> {
  await requireWorkspace(db, ws, 'workspace.members.read');
  return rows<Member>(
    db,
    `select m.id, m.user_id as "userId", p.email, p.full_name as "fullName", m.role_key as role, m.status, m.created_at as "createdAt",
       case when m.all_companies then null else array(select company_id from ak.membership_companies where membership_id = m.id) end as "companyIds"
     from ak.memberships m join ak.profiles p on p.id = m.user_id where m.workspace_id = $1 and m.status = 'active' order by m.created_at limit 500`,
    [ws],
  );
}

export async function updateMemberIn(
  db: Db,
  actor: Actor,
  ws: string,
  memberId: string,
  patch: z.output<typeof updateMember>,
) {
  const current = await one<{ userId: string; role: string; allCompanies: boolean }>(
    db,
    `select user_id as "userId", role_key as role, all_companies as "allCompanies" from ak.memberships where workspace_id = $1 and id = $2 and status = 'active'`,
    [ws, memberId],
  );
  await requireWorkspace(db, ws, 'workspace.members.manage');
  if (!current) throw notFound();
  const role = patch.role ?? current.role;
  const wholeWorkspace = role === 'workspace_owner' || role === 'workspace_admin';
  if (wholeWorkspace && patch.companyIds)
    throw new AppError(400, 'VALIDATION_FAILED', 'Owners and admins always see every company.');
  const all =
    wholeWorkspace || (patch.companyIds === undefined ? current.allCompanies : patch.companyIds === null);
  const done = await one(
    db,
    'update ak.memberships set role_key = $3, all_companies = $4, status = $5 where workspace_id = $1 and id = $2 returning id',
    [ws, memberId, role, all, patch.status ?? 'active'],
  );
  if (!done) throw notFound(); // the person lost access after the check above, for example to another owner
  if (all || patch.companyIds)
    await db.query('delete from ak.membership_companies where membership_id = $1', [memberId]);
  if (patch.companyIds?.length)
    await db.query(
      'insert into ak.membership_companies (workspace_id, membership_id, company_id) select $1, $2, unnest($3::uuid[]) on conflict do nothing',
      [ws, memberId, patch.companyIds],
    );
  await audit(db, {
    action: patch.status === 'revoked' ? 'membership.revoked' : 'membership.updated',
    targetType: 'user',
    targetId: current.userId,
    workspaceId: ws,
    metadata: {
      fromRole: current.role,
      toRole: role,
      companies: all ? 'all' : (patch.companyIds ?? 'unchanged'),
    },
  });
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** How long an invitation that nobody used stays in the list, so that it can be sent again. */
const EXPIRED_DAYS = 30;
export async function listInvitations(db: Db, ws: string): Promise<Invitation[]> {
  await requireWorkspace(db, ws, 'workspace.members.read');
  return rows<Invitation>(
    db,
    `select id, email, role_key as role, company_ids as "companyIds", expires_at as "expiresAt", created_at as "createdAt" from ak.invitations where workspace_id = $1 and accepted_at is null and revoked_at is null and expires_at > now() - make_interval(days => ${EXPIRED_DAYS}) order by created_at desc limit 200`,
    [ws],
  );
}
/** Enough for any real team. More in one day looks like somebody sending advertisements through us. */
const INVITATIONS_PER_DAY = 100;
/** The token is returned once: for the email, and for the inviter to share if the email does not arrive. */
export async function invite(
  db: Db,
  actor: Actor,
  ws: string,
  input: z.output<typeof createInvitation>,
  action: 'invitation.created' | 'invitation.resent' = 'invitation.created',
): Promise<{ id: string; token: string; workspace: string; inviter: string }> {
  await requireWorkspace(db, ws, 'workspace.members.invite');
  const member = await one(
    db,
    "select 1 from ak.memberships m join ak.profiles p on p.id = m.user_id where m.workspace_id = $1 and m.status = 'active' and lower(p.email) = $2",
    [ws, input.email],
  );
  if (member) throw new AppError(409, 'ALREADY_MEMBER', 'This person is already a member.');
  const context = (await one<{ today: number; workspace: string; inviter: string }>(
    db,
    `select (select count(*) from ak.invitations where workspace_id = $1 and created_at > now() - interval '1 day') as today,
       w.name as workspace, coalesce(p.full_name, p.email) as inviter from ak.workspaces w, ak.profiles p where w.id = $1 and p.id = $2`,
    [ws, actor.id],
  ))!;
  if (context.today >= INVITATIONS_PER_DAY)
    throw new AppError(
      429,
      'INVITATION_LIMIT',
      'This workspace has sent many invitations today. Try again tomorrow.',
    );
  const token = randomBytes(32).toString('base64url');
  await db.query(
    'update ak.invitations set revoked_at = now() where workspace_id = $1 and lower(email) = $2 and accepted_at is null and revoked_at is null',
    [ws, input.email],
  );
  const r = (await one<{ id: string }>(
    db,
    "insert into ak.invitations (workspace_id, email, role_key, token_hash, invited_by, company_ids, expires_at) values ($1, $2, $3, $4, $5, $6, now() + interval '7 days') returning id",
    [ws, input.email, input.role, hash(token), actor.id, input.companyIds ?? null],
  ))!;
  await audit(db, {
    action,
    targetType: 'invitation',
    targetId: r.id,
    workspaceId: ws,
    metadata: { role: input.role, companies: input.companyIds ?? 'all' },
  });
  return { id: r.id, token, workspace: context.workspace, inviter: context.inviter };
}
/**
 * The same invitation with a new link and seven new days. The old link stops working, because we keep only its hash and
 * could not send it a second time. Whoever sends it again must be allowed to give that role today.
 */
export async function resendInvitation(db: Db, actor: Actor, ws: string, invitationId: string) {
  await requireWorkspace(db, ws, 'workspace.members.invite');
  const old = await one<z.output<typeof createInvitation>>(
    db,
    `select email, role_key as role, company_ids as "companyIds" from ak.invitations
     where workspace_id = $1 and id = $2 and accepted_at is null and revoked_at is null for update`,
    [ws, invitationId],
  );
  if (!old) throw notFound();
  return { ...(await invite(db, actor, ws, old, 'invitation.resent')), email: old.email, role: old.role };
}
export async function withdrawInvitation(db: Db, ws: string, invitationId: string) {
  await requireWorkspace(db, ws, 'workspace.members.invite');
  if (
    !(await one(
      db,
      'update ak.invitations set revoked_at = now() where workspace_id = $1 and id = $2 and accepted_at is null and revoked_at is null returning id',
      [ws, invitationId],
    ))
  )
    throw notFound();
  await audit(db, {
    action: 'invitation.withdrawn',
    targetType: 'invitation',
    targetId: invitationId,
    workspaceId: ws,
  });
}
export async function accept(
  db: Db,
  input: z.output<typeof acceptInvitation>,
): Promise<{ workspaceId: string }> {
  return (await one<{ workspaceId: string }>(db, 'select ak.accept_invitation($1) as "workspaceId"', [
    hash(input.token),
  ]))!;
}

export async function getOverview(db: Db, ws: string, storageLimit: number): Promise<Overview> {
  await requireWorkspace(db, ws, 'workspace.read');
  const c = (await one<{
    tools: number;
    members: number | null;
    total: number;
    failing: number;
    documents: number;
    bytes: number | null;
  }>(
    db,
    `select (select count(*) from ak.tool_installations i join ak.tools t on t.id = i.tool_id where i.workspace_id = $1 and i.status = 'enabled') as tools,
       case when ak.can($1, 'workspace.members.read') then (select count(*) from ak.memberships where workspace_id = $1 and status = 'active') end as members,
       (select count(*) from ak.integrations where workspace_id = $1 and status <> 'disconnected') as total,
       (select count(*) from ak.integrations where workspace_id = $1 and status = 'error') as failing,
       (select count(*) from ak.files where workspace_id = $1 and status = 'ready') as documents,
       case when ak.can($1, 'documents.read') and exists (select 1 from ak.memberships where workspace_id = $1 and user_id = ak.uid() and status = 'active' and all_companies)
         then (select coalesce(sum(size_bytes), 0)::float8 from ak.files where workspace_id = $1 and status = 'ready') end as bytes`,
    [ws],
  ))!;
  const recent = await rows<Overview['recentLaunches'][number]>(
    db,
    `select t.name as tool, t.slug, c.name as company, coalesce(p.full_name, p.email) as "user", u.created_at as at
     from ak.tool_usage_events u join ak.tools t on t.id = u.tool_id left join ak.companies c on c.id = u.company_id left join ak.profiles p on p.id = u.user_id
     where u.workspace_id = $1 order by u.created_at desc limit 6`,
    [ws],
  );
  return {
    toolsEnabled: c.tools,
    members: c.members,
    integrations: { total: c.total, failing: c.failing },
    documents: c.documents,
    storage: c.bytes === null ? null : { usedBytes: c.bytes, limitBytes: storageLimit },
    recentLaunches: recent,
  };
}

/** Launches per day and per company. Row security leaves out companies that the person cannot open. */
export async function getUsage(db: Db, ws: string, q: z.output<typeof trendQuery>): Promise<Usage> {
  await requireWorkspace(db, ws, 'tools.read');
  const found = await rows<{ ago: number; id: string | null; name: string | null; total: number }>(
    db,
    `select (now() at time zone $3)::date - (u.created_at at time zone $3)::date as ago, u.company_id as id, c.name, count(*) as total
     from ak.tool_usage_events u left join ak.companies c on c.id = u.company_id
     where u.workspace_id = $1 and u.created_at > now() - make_interval(days => $2::int * 2 + 1) group by 1, 2, 3`,
    [ws, q.days, q.tz],
  );
  const now = found.filter((r) => r.ago < q.days);
  const companies = new Map<string | null, Usage['companies'][number]>();
  for (const { id, name, total } of now) {
    const c = companies.get(id);
    if (c) c.total += total;
    else companies.set(id, { id, name, total });
  }
  const sum = (list: { total: number }[]) => list.reduce((n, r) => n + r.total, 0);
  return {
    daily: everyDay(now, q),
    total: sum(now),
    previous: sum(found.filter((r) => r.ago >= q.days && r.ago < q.days * 2)),
    companies: [...companies.values()].sort((a, b) => b.total - a.total),
  };
}
export type { Page };
export { requireCompany };
