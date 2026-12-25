/**
 * Backs up the AccountsKit data of one database into three files, and checks that they can be read. It only reads the
 * database. It uses pg_dump from the Postgres image of docker-compose.yml, so nothing else needs to be installed.
 *
 *   npm run db:backup                                        the database in .env
 *   node --env-file=.env.production scripts/backup.ts        another one
 *
 * The files hold personal data. They go into .local-files, which Git ignores: encrypt them and move them somewhere safe.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { databaseProblem, hostedDatabase, isLocal } from '../packages/config/src/index.ts';
import { migrationPlan } from '../packages/database/src/index.ts';

const IMAGE = /image: (postgres:\S+)/.exec(readFileSync('docker-compose.yml', 'utf8'))![1]!;
// Not in one command: with -t, pg_dump ignores -n without a word, and the customer data would be missing.
const PARTS = {
  'ak.dump': ['-n', 'ak'],
  'ak-migrations.dump': ['-t', 'public.ak_migrations'],
  'auth-data.dump': ['-n', 'auth', '--data-only'],
};

async function main() {
  const address = process.env['MIGRATION_DATABASE_URL'];
  if (!address) throw new Error('MIGRATION_DATABASE_URL is not set.');
  const problem = databaseProblem(address, 'postgres');
  if (problem) throw new Error(`MIGRATION_DATABASE_URL ${problem}.`);
  if (!(await migrationPlan(address)).some((m) => m.state !== 'pending')) {
    console.log('This database holds nothing of AccountsKit yet, so there is nothing to back up.');
    return;
  }
  const url = new URL(address);
  const local = isLocal(address.replace(/^postgres(ql)?:/, 'http:'));
  const certificate = url.searchParams.get('sslrootcert');
  const name = local ? 'local' : hostedDatabase(address)?.project || url.hostname;
  const folder = resolve('.local-files/backups', `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  mkdirSync(folder, { recursive: true });

  // In the environment and not in the arguments, which every program on this computer can read.
  const pg: Record<string, string> = {
    PGHOST: local ? 'host.docker.internal' : url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
    ...(certificate && { PGSSLMODE: 'verify-full', PGSSLROOTCERT: '/ca.crt' }),
  };
  const run = (...command: string[]) => {
    const r = spawnSync(
      'docker',
      [
        ...['run', '--rm', '--add-host=host.docker.internal:host-gateway', '-v', `${folder}:/out`],
        ...(certificate ? ['-v', `${resolve(certificate)}:/ca.crt:ro`] : []),
        ...Object.keys(pg).flatMap((k) => ['-e', k]),
        IMAGE,
        ...command,
      ],
      { env: { ...process.env, ...pg }, encoding: 'utf8' },
    );
    if (r.status !== 0) throw new Error(`${command[0]} failed: ${(r.stderr || String(r.error)).trim()}`);
    return r.stdout;
  };
  for (const [file, what] of Object.entries(PARTS)) {
    run('pg_dump', '-Fc', ...what, '-f', `/out/${file}`);
    const tables = run('pg_restore', '--list', `/out/${file}`).match(/ TABLE DATA /g)?.length ?? 0;
    if (!tables) throw new Error(`${file} holds no table. Do not rely on this backup.`);
    console.log(`${file.padEnd(20)} ${tables} tables`);
  }
  console.log(`\nSaved in ${join(folder)}\nEncrypt it, move it off this computer, and delete this copy.`);
  console.log('Stored documents are not in it.');
}
await main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
