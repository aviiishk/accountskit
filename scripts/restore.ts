/**
 * Brings a backup of `backup.ts` into a NEW, EMPTY Supabase project: people with their passwords and two-step codes, and
 * all data of AccountsKit. It never writes over anything, and never into the project that the backup came from.
 *
 *   node --env-file=<file of the new project> scripts/restore.ts <backup folder> --project <ref of the new project>
 *
 * The file needs MIGRATION_DATABASE_URL, AK_API_DB_PASSWORD and AK_WORKER_DB_PASSWORD. Everybody has to sign in again.
 * Stored documents, and the settings of the project, are not in a backup: see docs/runbooks/database-restore.md.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { hostedDatabase } from '../packages/config/src/index.ts';
import {
  closeMigrationList,
  migrationPlan,
  prepareRoles,
  type RolePasswords,
} from '../packages/database/src/index.ts';
import { refusal } from './migrate.ts';
import {
  authVersion,
  checksum,
  countRows,
  FILES,
  isLocalDatabase,
  pgTools,
  type Manifest,
} from './pg-tools.ts';

/** The manifest of a backup whose files are complete and unchanged. */
export function readBackup(folder: string): Manifest {
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as Manifest;
  } catch {
    throw new Error('This folder has no readable manifest.json, so it is not a backup of db:backup.');
  }
  if (manifest.version !== 1) throw new Error('The backup was made by another version of db:backup.');
  for (const file of FILES) {
    let found = '';
    try {
      found = checksum(join(folder, file));
    } catch {
      throw new Error(`${file} is missing.`);
    }
    if (found !== manifest.files[file]) throw new Error(`${file} is damaged or was changed.`);
  }
  return manifest;
}

/** Why this must not run, or null. */
export function restoreRefusal(
  address: string,
  project: string | undefined,
  passwords: RolePasswords,
  source: string,
): string | null {
  const both = [passwords.ak_api, passwords.ak_worker];
  const why = refusal(address, project, both);
  if (why) return why;
  if (both.some((p) => !p)) return 'AK_API_DB_PASSWORD and AK_WORKER_DB_PASSWORD must be set.';
  if (hostedDatabase(address)?.project === source)
    return 'the backup came from this very project. Restore into a new one, and keep this one until the cause is known.';
  return null;
}

/** What a database already holds, or null when it is a Supabase project that nobody has used. */
export async function occupied(db: pg.ClientBase): Promise<string | null> {
  const found = (
    await db.query<{ auth: boolean; ak: boolean }>(
      `select to_regclass('auth.users') is not null as auth,
         to_regnamespace('ak') is not null or to_regclass('public.ak_migrations') is not null as ak`,
    )
  ).rows[0]!;
  if (!found.auth) return 'it has no Supabase Auth, so accounts cannot be restored';
  if (found.ak) return 'it already holds AccountsKit';
  if ((await db.query('select from auth.users limit 1')).rowCount) return 'it already has sign-in accounts';
  return null;
}

export async function restore(
  address: string,
  folder: string,
  project: string | undefined,
  passwords: RolePasswords,
  log: (line: string) => void = () => {},
): Promise<void> {
  const manifest = readBackup(folder);
  const why = restoreRefusal(address, project, passwords, manifest.source);
  if (why) throw new Error(`Nothing was changed: ${why}`);
  const run = pgTools(address, folder);
  const db = new pg.Client({ connectionString: address, keepAlive: true });
  await db.connect();
  try {
    const holds = await occupied(db);
    if (holds) throw new Error(`Nothing was changed: ${holds}. Use a new, empty project.`);
    if ((await authVersion(db)) < manifest.authVersion)
      throw new Error(
        'Nothing was changed: Supabase Auth is older in this project than in the backup. Update it, or use a newer project.',
      );
    // No backup holds roles. The files give rights to these two, so they must exist first.
    for (const role of ['ak_api', 'ak_worker'])
      await db.query(
        `do $$ begin if not exists (select from pg_roles where rolname = '${role}') then create role ${role} nologin nobypassrls; end if; end $$`,
      );
    for (const file of FILES) {
      // Accounts come first: they depend on Supabase's version of Auth, and until they are in, the project holds nothing.
      await run(
        ...['pg_restore', '--single-transaction', '--exit-on-error'],
        ...['-d', new URL(address).pathname.slice(1) || 'postgres', `/backup/${file}`],
      );
      log(`${file.padEnd(20)} restored`);
    }
    await closeMigrationList(db);
    await prepareRoles(db, passwords);
    const now = await countRows(db);
    const names = new Set([...Object.keys(manifest.rows), ...Object.keys(now)]);
    const wrong = [...names].filter((n) => (manifest.rows[n] ?? 0) !== (now[n] ?? 0));
    if (wrong.length)
      throw new Error(
        `NOT COMPLETE. The number of rows differs in: ${wrong.join(', ')}. Do not use this project.`,
      );
    log(`${names.size} counts are equal to the backup, ${now['auth.users']} accounts`);
    if (now['profiles without an account'])
      log(`${now['profiles without an account']} profiles had no account when the backup was made`);
  } finally {
    await db.end();
  }
  const pending = (await migrationPlan(address)).filter((m) => m.state === 'pending').length;
  if (pending) log(`${pending} newer migration(s) are pending: run scripts/migrate.ts next`);
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { project: { type: 'string' } },
    allowPositionals: true,
  });
  const address = process.env['MIGRATION_DATABASE_URL'];
  const [folder] = positionals;
  if (!address || !folder)
    throw new Error(
      'Usage: node --env-file=<file of the new project> scripts/restore.ts <backup folder> --project <ref>',
    );
  const passwords = {
    ak_api: process.env['AK_API_DB_PASSWORD'],
    ak_worker: process.env['AK_WORKER_DB_PASSWORD'],
  };
  await restore(address, folder, values.project, passwords, console.log);
  console.log('\nRestored. Everybody has to sign in again. Stored documents need their own copy.');
  if (!isLocalDatabase(address)) console.log('Next: docs/runbooks/database-restore.md, step 5.');
}
if (import.meta.main)
  await main().catch((e: Error) => {
    console.error(e.message); // never the stack or the address, which holds the password
    process.exitCode = 1;
  });
