import pg from 'pg';
import { migrate } from '../packages/database/src/index.ts';

const url = process.env['MIGRATION_DATABASE_URL'];
if (!url)
  throw new Error('MIGRATION_DATABASE_URL is not set (copy .env.example to .env for local development)');
console.log(`${await migrate(url, console.log)} migration(s) applied`);

// Let the runtime roles sign in when their passwords are supplied.
const db = new pg.Client({ connectionString: url });
await db.connect();
for (const [role, password] of [
  ['ak_api', process.env['AK_API_DB_PASSWORD']],
  ['ak_worker', process.env['AK_WORKER_DB_PASSWORD']],
] as const) {
  if (password) await db.query(`alter role ${role} login password ${db.escapeLiteral(password)}`);
}
await db.end();
