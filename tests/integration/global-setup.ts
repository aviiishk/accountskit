import pg from 'pg';
import { migrate } from '../../packages/database/src/index.ts';
import { ADMIN_URL, databaseUrl, PASSWORDS, TEMPLATE } from './harness.ts';

/** Builds one migrated template; every test file gets its own copy of it. */
export default async function setup() {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect().catch((e: Error) => {
    throw new Error(
      `The tests need Postgres at ${new URL(ADMIN_URL).host}. Run: npm run stack:up (${e.message})`,
    );
  });
  const old = await admin.query("select datname from pg_database where datname like 'ak_test_%'");
  for (const { datname } of old.rows) await admin.query(`drop database "${datname}" with (force)`);
  await admin.query(`create database ${TEMPLATE}`);
  await migrate(databaseUrl('postgres', TEMPLATE));
  for (const [role, password] of Object.entries(PASSWORDS))
    await admin.query(`alter role ${role} login password '${password}'`);
  await admin.end();
}
