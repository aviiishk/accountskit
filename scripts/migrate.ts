/**
 * Applies the database migrations, and gives the two runtime roles their time limits and passwords.
 *
 *   npm run db:migrate                          the database in .env, on this computer
 *   npm run db:migrate -- --plan                shows what would happen, changes nothing
 *   npm run db:migrate -- --project <ref>       needed for any other server. It must name the project in the address
 */
import { parseArgs } from 'node:util';
import pg from 'pg';
import { databaseProblem, hostedDatabase, isLocal } from '../packages/config/src/index.ts';
import { migrate, migrationPlan, prepareRoles } from '../packages/database/src/index.ts';

/** Why this must not run, or null. One wrong line in an environment file must not be enough to change production. */
export function refusal(url: string, project: string | undefined, passwords: (string | undefined)[]) {
  const problem = databaseProblem(url, 'postgres');
  if (problem) return `MIGRATION_DATABASE_URL ${problem}.`;
  const web = url.replace(/^postgres(ql)?:/, 'http:');
  if (isLocal(web)) return null;
  const target = hostedDatabase(url)?.project || new URL(web).hostname;
  if (project !== target)
    return project
      ? `--project says ${project}, but MIGRATION_DATABASE_URL leads to ${target}.`
      : `MIGRATION_DATABASE_URL leads to ${target}, which is not on this computer. Look at --plan first, make a backup, and then add --project ${target}.`;
  if (hostedDatabase(url) && new URL(web).port === '6543')
    return 'use the session pooler (port 5432). The transaction pooler cannot stop two migrations from running at once.';
  if (passwords.some((p) => p && (p.length < 32 || p.includes('local-dev-only'))))
    return 'AK_API_DB_PASSWORD and AK_WORKER_DB_PASSWORD must be generated, with at least 32 characters.';
  if (passwords[0] && passwords[0] === passwords[1])
    return 'AK_API_DB_PASSWORD and AK_WORKER_DB_PASSWORD must be different.';
  return null;
}

async function main() {
  const { values } = parseArgs({ options: { plan: { type: 'boolean' }, project: { type: 'string' } } });
  const url = process.env['MIGRATION_DATABASE_URL'];
  if (!url)
    throw new Error('MIGRATION_DATABASE_URL is not set (copy .env.example to .env for local development)');

  if (values.plan) {
    const problem = databaseProblem(url, 'postgres');
    if (problem) throw new Error(`MIGRATION_DATABASE_URL ${problem}.`);
    const plan = await migrationPlan(url);
    for (const m of plan) console.log(`${m.name}  ${m.state}  sha256 ${m.checksum}`);
    console.log(`${plan.filter((m) => m.state === 'pending').length} pending. Nothing was changed.`);
    if (plan.some((m) => m.state.startsWith('changed'))) process.exitCode = 1;
    return;
  }

  const passwords = {
    ak_api: process.env['AK_API_DB_PASSWORD'],
    ak_worker: process.env['AK_WORKER_DB_PASSWORD'],
  };
  const why = refusal(url, values.project, [passwords.ak_api, passwords.ak_worker]);
  if (why) throw new Error(`Nothing was changed: ${why}`);
  console.log(`${await migrate(url, console.log)} migration(s) applied`);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await prepareRoles(db, passwords);
  } finally {
    await db.end();
  }
}
if (import.meta.main)
  await main().catch((e: Error) => {
    console.error(e.message); // never the stack or the address, which holds the password
    process.exitCode = 1;
  });
