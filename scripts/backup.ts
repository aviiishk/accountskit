/**
 * Backs up one database into three files and a manifest, and checks that they can be read. It only reads the database.
 * It uses pg_dump from the Postgres image of docker-compose.yml, so nothing else needs to be installed.
 *
 *   npm run db:backup                                        the database in .env
 *   node --env-file=.env.production scripts/backup.ts        another one
 *
 * The files hold personal data and password hashes. They go into .local-files, which Git ignores: encrypt them and move
 * them somewhere safe. `scripts/restore.ts` brings them into a new project.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { databaseProblem, hostedDatabase } from '../packages/config/src/index.ts';
import { migrationPlan } from '../packages/database/src/index.ts';
import {
  authVersion,
  checksum,
  countRows,
  FILES,
  isLocalDatabase,
  LEFT_BEHIND,
  pgTools,
  type Manifest,
} from './pg-tools.ts';

// Not in one command: with -t, pg_dump ignores -n without a word, and the customer data would be missing.
const PARTS: Record<(typeof FILES)[number], string[]> = {
  'auth-data.dump': [
    ...['-n', 'auth', '--data-only'],
    ...LEFT_BEHIND.map((t) => `--exclude-table-data=auth.${t}`),
  ],
  'ak.dump': ['-n', 'ak'],
  'ak-migrations.dump': ['-t', 'public.ak_migrations'],
};

/** A folder that only the current user can open. */
function privateFolder(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') return;
  const only = `${userInfo().username}:(OI)(CI)F`;
  if (spawnSync('icacls', [path, '/inheritance:r', '/grant:r', only]).status !== 0)
    throw new Error('The backup folder could not be closed to other users of this computer.');
}

/** The folder of the backup, or null when there is nothing to back up. */
export async function backup(
  address: string,
  log: (line: string) => void = () => {},
  root = '.local-files/backups',
): Promise<string | null> {
  const problem = databaseProblem(address, 'postgres');
  if (problem) throw new Error(`MIGRATION_DATABASE_URL ${problem}.`);
  if (!(await migrationPlan(address)).some((m) => m.state !== 'pending')) return null;
  const source = isLocalDatabase(address)
    ? 'local'
    : hostedDatabase(address)?.project || new URL(address).hostname;
  const takenAt = new Date().toISOString();
  const folder = resolve(root, `${source}-${takenAt.replace(/[:.]/g, '-')}`);
  const run = pgTools(address, folder);
  const db = new pg.Client({ connectionString: address, keepAlive: true });
  await db.connect();
  try {
    privateFolder(folder);
    // All parts and the counts show the same moment. Otherwise a person could be in one part and missing in another.
    await db.query('begin isolation level repeatable read read only');
    const moment = (await db.query<{ id: string }>('select pg_export_snapshot() as id')).rows[0]!.id;
    const rows = await countRows(db);
    // Side by side: a dump asks hundreds of small questions, and far from the database each one takes time.
    const done = await Promise.allSettled(
      FILES.map(async (file) => {
        await run('pg_dump', '-Fc', `--snapshot=${moment}`, ...PARTS[file], '-f', `/backup/${file}`);
        const list = await run('pg_restore', '--list', `/backup/${file}`);
        const tables = list.match(/ TABLE DATA /g)?.length ?? 0;
        if (!tables) throw new Error(`${file} holds no table. Do not rely on this backup.`);
        log(`${file.padEnd(20)} ${tables} tables`);
        return [file, checksum(join(folder, file))] as const;
      }),
    );
    const failure = done.find((d) => d.status === 'rejected');
    if (failure) throw failure.reason;
    const files = Object.fromEntries(done.flatMap((d) => (d.status === 'fulfilled' ? [d.value] : [])));
    const manifest: Manifest = {
      version: 1,
      source,
      takenAt,
      authVersion: await authVersion(db),
      files,
      rows,
    };
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    return folder;
  } finally {
    await db.end();
  }
}

async function main() {
  const address = process.env['MIGRATION_DATABASE_URL'];
  if (!address) throw new Error('MIGRATION_DATABASE_URL is not set.');
  const folder = await backup(address, console.log);
  if (!folder) {
    console.log('This database holds nothing of AccountsKit yet, so there is nothing to back up.');
    return;
  }
  console.log(`\nSaved in ${folder}\nEncrypt it, move it off this computer, and delete this copy.`);
  console.log('It holds password hashes. Stored documents are not in it.');
}
if (import.meta.main)
  await main().catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  });
