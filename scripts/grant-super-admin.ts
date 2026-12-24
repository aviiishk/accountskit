/** Creates the first super admin. Needs the schema owner's connection, so only someone who controls the database can run it. */
import { createPool, one, transaction } from '../packages/database/src/index.ts';

const url = process.env['MIGRATION_DATABASE_URL'];
const email = process.argv[2];
if (!url || !email)
  throw new Error('Usage: npm run admin:grant -- person@example.com (with MIGRATION_DATABASE_URL set)');
const pool = createPool(url, 1);
await transaction(pool, async (db) => {
  const user = await one<{ id: string }>(db, 'select id from ak.profiles where lower(email) = lower($1)', [
    email,
  ]);
  if (!user) throw new Error('No such user. They must sign up, confirm their email and sign in once first.');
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
  console.log(
    added
      ? 'Super admin granted. Two-step verification is required at the next admin sign-in.'
      : 'Already a super admin.',
  );
});
await pool.end();
