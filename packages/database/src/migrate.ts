import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const DIR = join(import.meta.dirname, '../../../supabase/migrations');

/** Every migration file in order. The checksum does not depend on how Git writes line ends. */
const files = () =>
  readdirSync(DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => {
      const sql = readFileSync(join(DIR, name), 'utf8').replaceAll('\r\n', '\n');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });

export interface PlannedMigration {
  name: string;
  checksum: string;
  state: 'applied' | 'pending' | 'changed after it was applied';
}
/** What `migrate` would do. Read-only: it does not even create the list of applied migrations. */
export async function migrationPlan(connectionString: string): Promise<PlannedMigration[]> {
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query('begin read only');
    const known = (await db.query("select to_regclass('public.ak_migrations') is not null as yes")).rows[0]
      .yes;
    const applied = new Map<string, string>(
      known
        ? (await db.query('select name, checksum from public.ak_migrations')).rows.map((r) => [
            r.name,
            r.checksum,
          ])
        : [],
    );
    return files().map(({ name, checksum }) => ({
      name,
      checksum,
      state: !applied.has(name)
        ? 'pending'
        : applied.get(name) === checksum
          ? 'applied'
          : 'changed after it was applied',
    }));
  } finally {
    await db.end();
  }
}

/**
 * Hosted Supabase publishes the "public" schema and grants its API roles rights on every new table there. A backup does
 * not know about those rights, so this is needed after a restore as well.
 */
export async function closeMigrationList(db: pg.ClientBase): Promise<void> {
  await db.query(
    `revoke all on public.ak_migrations from public; alter table public.ak_migrations enable row level security;
     do $$ declare r text; begin
       for r in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
         execute format('revoke all on public.ak_migrations from %I', r);
       end loop;
     end $$`,
  );
}

/** Applies pending migrations in order, each in its own transaction. An applied file must never change. */
export async function migrate(
  connectionString: string,
  log: (line: string) => void = () => {},
): Promise<number> {
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query("select pg_advisory_lock(hashtext('accountskit-migrations'))");
    await db.query(
      'create table if not exists public.ak_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())',
    );
    await closeMigrationList(db);
    const applied = new Map(
      (await db.query('select name, checksum from public.ak_migrations')).rows.map((r) => [
        r.name as string,
        r.checksum as string,
      ]),
    );
    let count = 0;
    for (const { name, sql, checksum } of files()) {
      if (applied.has(name)) {
        if (applied.get(name) !== checksum)
          throw new Error(`${name} was changed after it was applied. Add a new migration instead.`);
        continue;
      }
      await db.query('begin');
      try {
        await db.query(sql);
        await db.query('insert into public.ak_migrations (name, checksum) values ($1, $2)', [name, checksum]);
        await db.query('commit');
      } catch (e) {
        await db.query('rollback');
        throw new Error(`${name} failed: ${(e as Error).message}`, { cause: e });
      }
      log(`applied ${name}`);
      count++;
    }
    return count;
  } finally {
    await db.end();
  }
}
