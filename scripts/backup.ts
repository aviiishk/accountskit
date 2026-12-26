/**
 * Backs up one database into three files and a manifest, and checks that they can be read. It only reads the database.
 * It uses pg_dump from the Postgres image of docker-compose.yml, so nothing else needs to be installed.
 *
 *   npm run db:backup                                        the database in .env
 *   node --env-file=.env.production scripts/backup.ts        another one
 *   ... scripts/backup.ts --verify <folder>                  opens and checks an encrypted backup. Changes nothing
 *   ... scripts/backup.ts --keep-days 35                     also removes encrypted backups older than that
 *
 * The files hold personal data and password hashes. With BACKUP_PASSPHRASE they are encrypted, and stored documents are
 * copied as well; a hosted project is not backed up without it. They go into .local-files, which Git ignores: move them
 * somewhere safe. `scripts/restore.ts` brings them into a new project.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { databaseProblem, hostedDatabase } from '../packages/config/src/index.ts';
import { migrationPlan } from '../packages/database/src/index.ts';
import { storageFromConfig } from '../packages/files/src/index.ts';
import { copyDocuments, forgetDocuments, verifyDocuments } from './backup-documents.ts';
import { openBackup, passphraseProblem, privateFolder, sealFolder } from './backup-seal.ts';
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

/** The folder of the backup, or null when there is nothing to back up. */
export async function backup(
  address: string,
  log: (line: string) => void = () => {},
  root = '.local-files/backups',
  passphrase?: string,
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
    if (passphrase) {
      sealFolder(folder, passphrase);
      log('encrypted, opened again and compared');
    }
    return folder;
  } finally {
    await db.end();
  }
}

/** How many of the newest backups stay, however old they are: a schedule that stopped must not lead to having none. */
const ALWAYS_KEEP = 7;

/**
 * Removes encrypted backups of one source that are older than so many days. Anything else stays: other folders, backups
 * without encryption, and the newest ones.
 */
export function prune(root: string, source: string, days: number, now = Date.now()): string[] {
  const mine = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith(`${source}-`))
    .flatMap(({ name }) => {
      const list = join(root, name, 'manifest.json');
      if (!existsSync(list)) return [];
      const m = JSON.parse(readFileSync(list, 'utf8')) as Manifest;
      return m.sealed && m.source === source ? [{ name, at: Date.parse(m.takenAt) }] : [];
    })
    .sort((a, b) => b.at - a.at);
  const old = mine.slice(ALWAYS_KEEP).filter((b) => b.at < now - days * 86_400_000);
  for (const b of old) rmSync(join(root, b.name), { recursive: true });
  return old.map((b) => b.name);
}

async function main() {
  const { values } = parseArgs({ options: { verify: { type: 'string' }, 'keep-days': { type: 'string' } } });
  const passphrase = process.env['BACKUP_PASSPHRASE'];
  const weak = passphraseProblem(passphrase);
  if (weak) throw new Error(weak);
  if (values.verify) {
    const opened = openBackup(values.verify, passphrase);
    opened.close();
    console.log(`${values.verify}\nis complete and can be opened.`);
    const documents = join(values.verify, '..', `${opened.manifest.source}-documents`);
    if (passphrase && existsSync(documents))
      console.log(`${verifyDocuments(documents, passphrase)} copied documents can be opened.`);
    return;
  }
  const days = values['keep-days'] === undefined ? null : Number(values['keep-days']);
  if (days !== null && !(Number.isInteger(days) && days >= 7))
    throw new Error('--keep-days must be a whole number, 7 or more.');
  const address = process.env['MIGRATION_DATABASE_URL'];
  if (!address) throw new Error('MIGRATION_DATABASE_URL is not set.');
  if (!passphrase && !isLocalDatabase(address))
    throw new Error('BACKUP_PASSPHRASE is not set. A hosted project is only backed up with encryption.');
  const root = resolve('.local-files/backups');
  const folder = await backup(address, console.log, root, passphrase);
  if (!folder) {
    console.log('This database holds nothing of AccountsKit yet, so there is nothing to back up.');
    return;
  }
  console.log(`\nSaved in ${folder}`);
  if (!passphrase) {
    console.log('NOT ENCRYPTED, and stored documents are not in it: BACKUP_PASSPHRASE is not set.');
    return;
  }
  const { source } = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as Manifest;
  const documents = join(root, `${source}-documents`);
  const storage = storageFromConfig({
    FILE_STORAGE_DIR: process.env['FILE_STORAGE_DIR'] || '.local-files',
    SUPABASE_STORAGE_URL: process.env['SUPABASE_STORAGE_URL'],
    SUPABASE_STORAGE_KEY: process.env['SUPABASE_STORAGE_KEY'],
    SUPABASE_STORAGE_BUCKET: process.env['SUPABASE_STORAGE_BUCKET'] || 'documents',
  });
  const copied = await copyDocuments(address, storage, documents, passphrase);
  console.log(`Documents: ${copied.fresh} new copies, ${copied.known} copied before, in ${documents}`);
  if (days !== null) {
    const gone = prune(root, source, days);
    // A deleted document is still named by backups that were made before it was removed for good.
    const kept = days + Number(process.env['FILE_RETENTION_DAYS'] || 30) + 1;
    const forgotten = await forgetDocuments(address, documents, kept);
    console.log(`Removed ${gone.length} old backups and ${forgotten} copies of deleted documents.`);
  }
  console.log('Move both folders off this computer. Without BACKUP_PASSPHRASE nobody can open them.');
  if (copied.missing.length)
    throw new Error(
      `NOT COMPLETE. ${copied.missing.length} documents could not be copied: ${copied.missing.slice(0, 20).join(', ')}`,
    );
}
if (import.meta.main)
  await main().catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  });
