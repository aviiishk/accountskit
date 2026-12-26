/**
 * Removes the demo accounts and the workspaces they created. Everything else in the database stays. It is one
 * transaction: when a demo account is tied to somebody else's data, nothing is removed and the reason is shown.
 */
import { rmSync } from 'node:fs';
import { createPool, rows, transaction } from '../../packages/database/src/index.ts';
import { DEMO_DOMAIN, LOGINS_FILE } from './accounts.ts';
import { demoTarget } from './guard.ts';
import { openAuth, openPlatform } from './platform.ts';

const target = demoTarget();
const auth = openAuth(target);
const { storage, close } = openPlatform(target);
const owner = createPool(target.ownerUrl, 1);
const ids = (list: { id: string }[]) => list.map((r) => r.id);
try {
  const like = `%@${DEMO_DOMAIN}`;
  const accounts = ids(await rows(owner, 'select id from auth.users where email like $1', [like]));
  const { files, spaces } = await transaction(owner, async (db) => {
    const people = ids(await rows(db, 'select id from ak.profiles where email like $1', [like]));
    const spaces = ids(await rows(db, 'select id from ak.workspaces where created_by = any($1)', [people]));
    const files = await rows<{ key: string }>(
      db,
      "select object_key as key from ak.files where workspace_id = any($1) and status <> 'purged'",
      [spaces],
    );
    // Audit events cannot be deleted by anyone but the database's owner, and here only the demo ones are.
    await db.query('alter table ak.audit_events disable trigger audit_append_only');
    await db.query(
      `delete from ak.audit_events where workspace_id = any($1)
         or (workspace_id is null and (actor_id = any($2) or target_id = any($2::text[])))`,
      [spaces, people],
    );
    await db.query('alter table ak.audit_events enable trigger audit_append_only');
    // The lines of an approved invoice are locked, also for the owner.
    await db.query('alter table ak.invoice_lines disable trigger guard');
    await db.query('delete from ak.invoice_lines where workspace_id = any($1)', [spaces]);
    await db.query('alter table ak.invoice_lines enable trigger guard');
    for (const table of [
      'workpaper_events',
      'workpapers',
      'invoice_events',
      'invoices',
      'invoice_settings',
      'tool_usage_events',
      'files',
      'entitlement_overrides',
      'subscriptions',
      'support_access',
      'sync_runs',
      'integrations',
      'jobs',
      'notifications',
      'invitations',
      'memberships', // and with them the companies each member may see
      'tool_installations',
      'companies',
    ])
      await db.query(`delete from ak.${table} where workspace_id = any($1)`, [spaces]);
    await db.query('delete from ak.workspaces where id = any($1)', [spaces]);
    for (const table of ['memberships', 'notifications', 'notification_preferences', 'platform_assignments'])
      await db.query(`delete from ak.${table} where user_id = any($1)`, [people]);
    await db.query("delete from ak.tools where slug = 'demo-gst-reconciliation'");
    await db.query('delete from ak.profiles where id = any($1)', [people]);
    return { files, spaces };
  });
  for (const f of files) await storage.remove(f.key);
  for (const id of accounts) await auth.admin('DELETE', `/users/${id}`);
  rmSync(LOGINS_FILE, { force: true });
  console.log(`Removed ${accounts.length} demo account(s) and ${spaces.length} demo workspace(s).`);
} catch (e) {
  const { code, table } = e as { code?: string; table?: string };
  if (code !== '23503') throw e;
  throw new Error(
    `Nothing was removed: a demo account is still used by other data, in ${table}. Undo that in the app first.`,
    { cause: e },
  );
} finally {
  await Promise.all([close(), owner.end()]);
}
