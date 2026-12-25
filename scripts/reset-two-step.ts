/**
 * For someone who lost their authenticator app: turns their two-step verification off. Run it only after checking who
 * they are (see docs/runbooks/incident-response.md). It needs the schema owner's connection. Platform roles are
 * revoked at the same time, because a role without a second factor would be open to whoever knows the password.
 */
import { databaseProblem } from '../packages/config/src/index.ts';
import { createPool, one, rows, transaction } from '../packages/database/src/index.ts';

const url = process.env['MIGRATION_DATABASE_URL'];
const [email, reason] = process.argv.slice(2);
if (!url || !email || !reason || reason.trim().length < 5)
  throw new Error(
    'Usage: npm run two-step:reset -- person@example.com "how you checked who they are" (with MIGRATION_DATABASE_URL set)',
  );
const problem = databaseProblem(url, 'postgres');
if (problem) throw new Error(`MIGRATION_DATABASE_URL ${problem}.`);
const pool = createPool(url, 1);
try {
  await transaction(pool, async (db) => {
    const user = await one<{ id: string }>(
      db,
      'update ak.profiles set two_step_since = null where lower(email) = lower($1) returning id',
      [email],
    );
    if (!user) throw new Error('No such user.');
    const factors = await rows(db, 'delete from auth.mfa_factors where user_id = $1 returning id', [user.id]);
    const roles = await rows(
      db,
      'update ak.platform_assignments set revoked_at = now() where user_id = $1 and revoked_at is null returning id',
      [user.id],
    );
    await db.query("select ak.audit('account.two_step_reset', 'user', $1, null, null, $2, $3)", [
      user.id,
      reason,
      JSON.stringify({ platformRolesRevoked: roles.length }),
    ]);
    await db.query(
      "insert into ak.notifications (user_id, type, title, body, link) values ($1, 'security.two_step', 'Two-step verification was reset', 'Support turned it off at your request. Turn it on again with your new device.', '/settings')",
      [user.id],
    );
    console.log(
      `Turned off (${factors.length} authenticator removed, ${roles.length} platform role(s) revoked).`,
    );
  });
} finally {
  await pool.end();
}
