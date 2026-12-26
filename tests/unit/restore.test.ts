import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checksum, FILES, LEFT_BEHIND, safeError } from '../../scripts/pg-tools.ts';
import { readBackup, restoreRefusal } from '../../scripts/restore.ts';

const at = (ref: string) =>
  `postgres://postgres.${ref}:hidden-value@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=ca.crt`;
const passwords = { ak_api: 'a'.repeat(32), ak_worker: 'b'.repeat(32) };

describe('a restore', () => {
  it('goes only into the named, new project, with both role passwords', () => {
    expect(restoreRefusal(at('new'), 'new', passwords, 'old')).toBeNull();
    expect(restoreRefusal(at('new'), undefined, passwords, 'old')).toMatch(/--project new/);
    expect(restoreRefusal(at('new'), 'old', passwords, 'old')).toMatch(/leads to new/);
    expect(restoreRefusal(at('old'), 'old', passwords, 'old')).toMatch(/this very project/);
    expect(restoreRefusal(at('new'), 'new', { ak_api: passwords.ak_api }, 'old')).toMatch(/must be set/);
  });
  it('leaves open sessions and the list that only Supabase may write', () => {
    for (const t of ['schema_migrations', 'sessions', 'refresh_tokens', 'one_time_tokens'])
      expect(LEFT_BEHIND).toContain(t);
    for (const t of ['users', 'identities', 'mfa_factors']) expect(LEFT_BEHIND).not.toContain(t);
  });
});

describe('a backup folder', () => {
  let dir: string;
  const manifest = (change: object = {}) =>
    writeFileSync(
      join(dir, 'manifest.json'),
      JSON.stringify({
        version: 1,
        source: 'old',
        rows: {},
        files: Object.fromEntries(FILES.map((f) => [f, checksum(join(dir, f))])),
        ...change,
      }),
    );
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ak-restore-'));
    for (const f of FILES) writeFileSync(join(dir, f), f);
    manifest();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is accepted when it is complete', () => expect(readBackup(dir).source).toBe('old'));
  it('is refused when a file is missing, was changed, or has no manifest', () => {
    writeFileSync(join(dir, 'ak.dump'), 'something else');
    expect(() => readBackup(dir)).toThrow('ak.dump is damaged');
    rmSync(join(dir, 'ak.dump'));
    expect(() => readBackup(dir)).toThrow('ak.dump is missing');
    rmSync(join(dir, 'manifest.json'));
    expect(() => readBackup(dir)).toThrow('no readable manifest');
  });
  it('is refused when another version made it', () => {
    manifest({ version: 2 });
    expect(() => readBackup(dir)).toThrow('another version');
  });
});

describe('an error of pg_restore', () => {
  it('is shown without values, rows or commands', () => {
    const hash = '$2a$10$abcdefghijklmnopqrstuv';
    const shown = [
      [
        `pg_restore: error: could not execute query: ERROR:  permission denied for table schema_migrations\nCommand was: COPY auth.schema_migrations`,
        'permission denied for table schema_migrations',
      ],
      [
        `pg_restore: error: COPY failed for table "users": ERROR:  duplicate key value violates unique constraint "users_pkey"\nDETAIL:  Key (id)=(secret-id)\nCONTEXT:  COPY users, line 1: "${hash}"`,
        'table users: duplicate key value violates unique constraint',
      ],
      [
        `pg_restore: error: COPY failed for table "users": ERROR:  invalid input syntax for type uuid: "${hash}"`,
        'table users: invalid input syntax for type uuid',
      ],
      [
        `pg_restore: error: could not execute query: ERROR:  column "scope" of relation "providers" does not exist`,
        'column "scope" of relation "providers" does not exist',
      ],
      [`something odd ${hash}`, 'the tool stopped without a reason that is safe to show'],
    ];
    for (const [stderr, text] of shown) expect(safeError(stderr!)).toBe(text);
  });
});
