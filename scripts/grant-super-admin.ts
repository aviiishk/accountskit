/** Creates the first super admin. Needs the schema owner's connection, so only someone who controls the database can run it. */
import { databaseProblem } from '../packages/config/src/index.ts';
import { createPool, one, transaction } from '../packages/database/src/index.ts';

const url = process.env['MIGRATION_DATABASE_URL'];
const email = process.argv[2];
if (!url || !email)
  throw new Error('Usage: npm run admin:grant -- person@example.com (with MIGRATION_DATABASE_URL set)');
const problem = databaseProblem(url, 'postgres');
if (problem) throw new Error(`MIGRATION_DATABASE_URL ${problem}.`);
const pool = createPool(url, 1);
await transaction(pool, async (db) => {
  const user = await one<{ id: string; twoStep: boolean }>(
    db,
    'select id, two_step_since is not null as "twoStep" from ak.profiles where lower(email) = lower($1)',
    [email],
  );
  if (!user) throw new Error('No such user. They must sign up, confirm their email and sign in once first.');
  // Otherwise whoever knows the password could register their own phone and take the role.
  if (!user.twoStep)
    throw new Error('They must turn on two-step verification in Settings, in the customer app, first.');
  const why = 'Bootstrap from the command line';
  const added = await one(
    db,
    "insert into ak.platform_assignments (user_id, role_key, reason) values ($1, 'super_admin', $2) on conflict do nothing returning id",
    [user.id, why],
  );
  if (added)
    await db.query(
      "select ak.audit('platform_role.granted', 'user', $1, null, null, $2, '{\"role\":\"super_admin\"}')",
      [user.id, why],
    );
  console.log(added ? 'Super admin granted.' : 'Already a super admin.');
});
await pool.end();
