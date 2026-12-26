import pg from 'pg';
import { LIMITS } from './roles.ts';

export type Db = pg.ClientBase;
export type Pool = pg.Pool;
export { closeMigrationList, migrate, migrationPlan, type PlannedMigration } from './migrate.ts';
export { LIMITS, prepareRoles, scramVerifier, type RolePasswords } from './roles.ts';

// bigint columns here are counts and byte sizes, all far below 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export function createPool(connectionString: string, max = 10): Pool {
  const pool = new pg.Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    ...LIMITS,
  });
  pool.on('error', () => {}); // an idle connection dropped; the next query reconnects or reports the failure
  return pool;
}

export async function transaction<T>(pool: Pool, fn: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  let broken: Error | undefined;
  try {
    await db.query('begin');
    const result = await fn(db);
    await db.query('commit');
    return result;
  } catch (e) {
    await db.query('rollback').catch((r: Error) => (broken = r));
    throw e;
  } finally {
    db.release(broken);
  }
}

export interface ActorContext {
  userId: string;
  aal: string;
  requestId: string;
}

/** Runs fn in one transaction whose row-level security context is this verified user. */
export function withActor<T>(pool: Pool, actor: ActorContext, fn: (db: Db) => Promise<T>): Promise<T> {
  return transaction(pool, async (db) => {
    await db.query(
      "select set_config('ak.user_id', $1, true), set_config('ak.aal', $2, true), set_config('ak.request_id', $3, true)",
      [actor.userId, actor.aal, actor.requestId],
    );
    return fn(db);
  });
}

export async function rows<T>(db: Db | Pool, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await (db as pg.Pool).query(sql, params)).rows as T[];
}
export async function one<T>(db: Db | Pool, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(db, sql, params))[0];
}
