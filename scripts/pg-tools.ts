/** What `backup.ts` and `restore.ts` share: PostgreSQL's own tools from the image of docker-compose.yml, and the manifest. */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type pg from 'pg';
import { isLocal } from '../packages/config/src/index.ts';

const execute = promisify(execFile);
const IMAGE = /image: (postgres:\S+)/.exec(readFileSync('docker-compose.yml', 'utf8'))![1]!;

export const isLocalDatabase = (address: string) => isLocal(address.replace(/^postgres(ql)?:/, 'http:'));

/**
 * The tools print the failed command and the row it was about, which can be a password hash. So only the first error is
 * passed on, up to the first value in it.
 */
export function safeError(stderr: string): string {
  const line = stderr.split('\n').find((l) => /error:/i.test(l)) ?? '';
  const [, reason = ''] = /\b(?:ERROR|FATAL):\s+(.*)$/.exec(line) ?? [];
  const table = /COPY failed for table "(\w+)"/.exec(line)?.[1];
  const known =
    /^(permission denied for \w+ \w+|column "\w+" of relation "\w+" does not exist|\w+ "\w+" (?:does not exist|already exists))/.exec(
      reason,
    )?.[1];
  const kind = known ?? /^[a-z -]+/i.exec(reason)?.[0].trim();
  return [table && `table ${table}`, kind || 'the tool stopped without a reason that is safe to show']
    .filter(Boolean)
    .join(': ');
}

/** Runs a tool against one database. The address goes into the environment, because every program can read arguments. */
export function pgTools(address: string, folder: string) {
  const url = new URL(address);
  const local = isLocalDatabase(address);
  // Docker on Linux reaches this computer through its own network, Docker Desktop through a special name.
  const shared = local && process.platform === 'linux';
  const certificate = url.searchParams.get('sslrootcert');
  const connection: Record<string, string> = {
    PGHOST: local && !shared ? 'host.docker.internal' : url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
    ...(certificate && { PGSSLMODE: 'verify-full', PGSSLROOTCERT: '/ca.crt' }),
  };
  return async (...command: string[]): Promise<string> => {
    const args = [
      ...['run', '--rm', '-v', `${resolve(folder)}:/backup`],
      ...(shared ? ['--network', 'host'] : []),
      ...(certificate ? ['-v', `${resolve(certificate)}:/ca.crt:ro`] : []),
      ...Object.keys(connection).flatMap((k) => ['-e', k]),
      IMAGE,
      ...command,
    ];
    const options = { env: { ...process.env, ...connection }, maxBuffer: 64 * 1024 * 1024 };
    try {
      return (await execute('docker', args, options)).stdout;
    } catch (e) {
      // The error itself quotes the whole command.
      const { code, stderr } = e as { code?: string | number; stderr?: string };
      throw new Error(
        typeof code === 'number'
          ? `${command[0]} failed: ${safeError(stderr ?? '')}`
          : `Docker could not be started (${code}).`,
      );
    }
  };
}

export const checksum = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

export interface Manifest {
  version: 1;
  /** Project reference, or "local". */
  source: string;
  takenAt: string;
  /** The last change that Supabase made to its Auth tables. An older Auth has no place for all of the data. */
  authVersion: string;
  files: Record<string, string>;
  rows: Record<string, number>;
  /** The files are encrypted. The checksums are those of the files inside. */
  sealed?: true;
}
export const FILES = ['auth-data.dump', 'ak.dump', 'ak-migrations.dump'] as const;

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

/**
 * Tables of Supabase Auth whose rows stay behind. `schema_migrations` belongs to Supabase, and only Supabase may write
 * it. The others hold what signs somebody in right now. A new project has other signing keys, so everybody signs in
 * again, and a stolen backup does not hold open sessions. A table that Supabase adds later is in the backup.
 */
export const LEFT_BEHIND = [
  'schema_migrations',
  'sessions',
  'refresh_tokens',
  'mfa_amr_claims',
  'mfa_challenges',
  'webauthn_challenges',
  'one_time_tokens',
  'flow_state',
  'saml_relay_states',
  'oauth_authorizations',
  'oauth_client_states',
];

export const authVersion = async (db: pg.ClientBase) =>
  (await db.query<{ v: string }>("select coalesce(max(version), '') as v from auth.schema_migrations"))
    .rows[0]!.v;

/** Rows in every table of a backup, and how many profiles have no sign-in account. Names and numbers only. */
export async function countRows(db: pg.ClientBase): Promise<Record<string, number>> {
  const { rows: tables } = await db.query<{ s: string; t: string }>(
    `select schemaname as s, tablename as t from pg_tables
     where schemaname = 'ak' or (schemaname = 'auth' and tablename <> all($1))
       or (schemaname = 'public' and tablename = 'ak_migrations') order by 1, 2`,
    [LEFT_BEHIND],
  );
  const counts: Record<string, number> = {};
  const count = async (name: string, sql: string) => {
    counts[name] = Number((await db.query<{ n: string }>(`select count(*) as n ${sql}`)).rows[0]!.n);
  };
  for (const { s, t } of tables) await count(`${s}.${t}`, `from "${s}"."${t}"`);
  await count(
    'profiles without an account',
    'from ak.profiles p where not exists (select from auth.users u where u.id = p.id)',
  );
  return counts;
}
