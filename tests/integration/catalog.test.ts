import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  CUSTOMER_PERMISSIONS,
  CUSTOMER_ROLES,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLES,
} from '../../packages/contracts/src/index.ts';
import { migrate } from '../../packages/database/src/index.ts';
import { databaseUrl, startPlatform, type Platform } from './harness.ts';

let p: Platform;
beforeAll(async () => void (p = await startPlatform()));
afterAll(() => p.stop());

it('has the same permissions and roles in code and database', async () => {
  const db = await p.owner.query(
    "select r.key, r.domain, coalesce(array_agg(rp.permission_key order by rp.permission_key), '{}') as perms from ak.roles r left join ak.role_permissions rp on rp.role_key = r.key group by r.key, r.domain order by r.key",
  );
  const code = [
    ...Object.entries(CUSTOMER_ROLES).map(([key, r]) => ({
      key,
      domain: 'customer',
      perms: [...r.permissions].sort(),
    })),
    ...Object.entries(PLATFORM_ROLES).map(([key, r]) => ({
      key,
      domain: 'platform',
      perms: [...r.permissions].sort(),
    })),
  ].sort((a, b) => (a.key < b.key ? -1 : 1));
  expect(db.rows).toEqual(code);
  expect((await p.owner.query('select key from ak.permissions')).rows.map((r) => r.key).sort()).toEqual(
    [...CUSTOMER_PERMISSIONS, ...PLATFORM_PERMISSIONS].sort(),
  );
});
it('applies migrations only once', async () => {
  const name = (await p.owner.query('select current_database() as n')).rows[0].n;
  expect(await migrate(databaseUrl('postgres', name))).toBe(0);
});
