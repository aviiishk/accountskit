import type { CustomerPermission, PlatformPermission } from '@accountskit/contracts';
import { one, type Db } from '@accountskit/database';
import { AppError, forbidden, notFound } from './errors.ts';

export interface Actor {
  id: string;
  email: string;
  aal: string;
  /** The second factor was used within the last 12 hours. */
  recentCode: boolean;
}

/**
 * Creates the profile on first use. A suspended account stops here, whatever its token says. So does a password-only
 * session of someone who has two-step verification on.
 */
export async function requireActiveUser(db: Db, actor: Actor): Promise<void> {
  const p = await one<{ status: string; twoStep: boolean }>(
    db,
    'select status, two_step_since is not null as "twoStep" from ak.ensure_profile($1)',
    [actor.email],
  );
  if (p?.status !== 'active')
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact support.');
  if (p.twoStep && actor.aal !== 'aal2')
    throw new AppError(403, 'MFA_REQUIRED', 'Sign in again with the code from your authenticator app.');
}

/** Someone who is not a member gets 404, so that nobody can find out which workspaces exist. */
export async function requireWorkspace(db: Db, ws: string, permission: CustomerPermission): Promise<void> {
  const r = await one<{ member: boolean; allowed: boolean; status: string | null }>(
    db,
    'select ak.is_member($1) as member, ak.can($1, $2) as allowed, (select status from ak.workspaces where id = $1) as status',
    [ws, permission],
  );
  if (!r?.member) throw notFound();
  if (r.status === 'suspended')
    throw new AppError(403, 'WORKSPACE_SUSPENDED', 'This workspace is suspended. Contact support.');
  if (!r.allowed) throw forbidden();
}

export async function requireCompany(
  db: Db,
  ws: string,
  company: string | null,
  permission: CustomerPermission,
): Promise<void> {
  await requireWorkspace(db, ws, permission);
  const r = await one<{ allowed: boolean; found: boolean }>(
    db,
    "select ak.can_company($1, $2, $3) as allowed, ($2::uuid is null or exists (select 1 from ak.companies where workspace_id = $1 and id = $2 and status = 'active')) as found",
    [ws, company, permission],
  );
  if (!r?.found) throw notFound();
  if (!r.allowed) throw forbidden();
}

export async function requirePlatform(db: Db, permission: PlatformPermission): Promise<void> {
  const r = await one<{ allowed: boolean; aal: string | null; assigned: boolean }>(
    db,
    "select ak.platform_can($1) as allowed, current_setting('ak.aal', true) as aal, exists (select 1 from ak.platform_assignments where user_id = ak.uid() and revoked_at is null) as assigned",
    [permission],
  );
  if (r?.allowed) return;
  if (r?.assigned && r.aal !== 'aal2')
    throw new AppError(403, 'MFA_REQUIRED', 'Two-step verification is required.');
  throw forbidden();
}

interface AuditInput {
  action: string;
  targetType: string;
  targetId?: string | null;
  workspaceId?: string | null;
  companyId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
  platform?: boolean;
  result?: 'success' | 'denied' | 'failure';
}
export async function audit(db: Db, a: AuditInput): Promise<void> {
  await db.query('select ak.audit($1, $2, $3, $4, $5, $6, $7, $8, $9)', [
    a.action,
    a.targetType,
    a.targetId ?? null,
    a.workspaceId ?? null,
    a.companyId ?? null,
    a.reason ?? null,
    JSON.stringify(a.metadata ?? {}),
    a.platform ? 'platform' : 'user',
    a.result ?? 'success',
  ]);
}
