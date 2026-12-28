import { readFileSync } from 'node:fs';
/** Regression tests for the production-readiness review. Each one failed, or was impossible to write, before its fix. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let W: Awaited<ReturnType<Platform['workspace']>>;
beforeAll(async () => {
  p = await startPlatform({ storageMb: 1 });
  W = await p.workspace('Epsilon');
});
afterAll(() => p.stop());
const why = 'Testing this action';
const at = (path: string) => `/workspaces/${W.id}${path}`;
const invite = async (by: TestUser, email: string, more: object = {}) =>
  p.call(by, 'POST', at('/invitations'), { email, role: 'accountant', ...more });
const accept = (u: TestUser, r: { body: { url: string } }) =>
  p.call(u, 'POST', '/invitations/accept', { token: r.body.url.split('#')[1] });
const twoStep = (u: TestUser, enabled: boolean) => p.call(u, 'PUT', '/me/two-step', { enabled });

describe('two-step verification', () => {
  it('makes a password-only session useless once a person has turned it on', async () => {
    const u = await p.join(W, 'accountant');
    expect((await twoStep(u, true)).status).toBe(403); // only a session that used a code can turn it on
    expect((await twoStep({ ...u, aal: 'aal2' }, true)).status).toBe(204);
    for (const [method, path] of [
      ['GET', '/me'],
      ['GET', at('/files')],
      ['PUT', '/me/two-step'],
    ] as const) {
      const r = await p.call(u, method, path, method === 'PUT' ? { enabled: false } : undefined);
      expect([path, r.status, r.body.error.code]).toEqual([path, 403, 'MFA_REQUIRED']);
    }
    expect((await p.call({ ...u, aal: 'aal2' }, 'GET', at('/files'))).status).toBe(200);
    expect((await twoStep({ ...u, aal: 'aal2' }, false)).status).toBe(204);
    expect((await p.call(u, 'GET', '/me')).status).toBe(200);
    const log = await p.owner.query(
      "select action from ak.audit_events where target_id = $1 and action like 'account.%' order by occurred_at",
      [u.id],
    );
    expect(log.rows.map((r) => r.action)).toEqual(['account.two_step_on', 'account.two_step_off']);
  });
  it('must be on before a platform role is granted, and stays on while the role lasts', async () => {
    const root = await p.operator('super_admin');
    const u = await p.user('colleague');
    const grant = () =>
      p.call(root, 'POST', '/admin/access', { email: u.email, role: 'support_admin', reason: why });
    expect((await grant()).body.error.code).toBe('TWO_STEP_FIRST');
    await twoStep({ ...u, aal: 'aal2' }, true);
    expect((await grant()).status).toBe(204);
    expect((await twoStep({ ...u, aal: 'aal2' }, false)).body.error.code).toBe('STAFF_TWO_STEP');
  });
  it('asks platform staff for a new code after 12 hours', async () => {
    const root = await p.operator('super_admin');
    const call = async (hours: number) =>
      p.raw('/admin/users', {
        headers: {
          authorization: `Bearer ${await p.token(root, {
            amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - hours * 3600 }],
          })}`,
        },
      });
    expect((await call(11)).status).toBe(200);
    const old = await call(13);
    expect([old.status, old.body.error.code]).toEqual([403, 'MFA_REQUIRED']);
  });
  it('opens the customer side with a recovery code, but never the platform side', async () => {
    const byList = async (who: typeof W.owner, method: string, path: string, body?: object) =>
      p.raw(path, {
        method,
        headers: {
          authorization: `Bearer ${await p.token(
            { ...who, aal: 'aal2' },
            { amr: [{ method: 'mfa/recovery_code', timestamp: Math.floor(Date.now() / 1000) }] },
          )}`,
          'content-type': 'application/json',
        },
        ...(body && { body: JSON.stringify(body) }),
      });
    const root = await p.operator('super_admin');
    const me = await byList(root, 'GET', '/me');
    expect([me.status, me.body.platform.permissions]).toEqual([200, []]);
    expect((await byList(root, 'GET', '/admin/users')).status).toBe(403);
    const off = await byList(root, 'PUT', '/me/two-step', { enabled: false });
    expect(off.body.error.code, 'staff keep it on').toBe('STAFF_TWO_STEP');

    // Somebody who lost their phone turns it off with a code from the list.
    const u = await p.join(W, 'accountant');
    await twoStep({ ...u, aal: 'aal2' }, true);
    expect((await byList(u, 'GET', at('/files'))).status).toBe(200);
    expect((await byList(u, 'PUT', '/me/two-step', { enabled: false })).status).toBe(204);
    expect((await p.call(u, 'GET', '/me')).status, 'the password is enough again').toBe(200);
  });
});

describe('invitations', () => {
  it('stop working when the person who sent them is removed, demoted or suspended', async () => {
    const lost: ((admin: TestUser) => Promise<unknown>)[] = [
      async (a) => p.call(W.owner, 'PATCH', at(`/members/${await p.memberId(W, a)}`), { status: 'revoked' }),
      async (a) => p.call(W.owner, 'PATCH', at(`/members/${await p.memberId(W, a)}`), { role: 'viewer' }),
      async (a) => p.owner.query("update ak.profiles set status = 'suspended' where id = $1", [a.id]),
    ];
    for (const lose of lost) {
      const admin = await p.join(W, 'workspace_admin');
      const friend = await p.user('friend');
      const sent = await invite(admin, friend.email, { role: 'workspace_admin' });
      expect(sent.status).toBe(201);
      await lose(admin);
      expect((await accept(friend, sent)).status).toBe(404);
    }
  });
  it('can be limited to some companies from the first moment', async () => {
    const second = (await p.call(W.owner, 'POST', at('/companies'), { ...p.COMPANY, name: 'Second Company' }))
      .body.id as string;
    const u = await p.user('limited');
    await accept(u, await invite(W.owner, u.email, { companyIds: [second] }));
    const names = (await p.call(u, 'GET', '/me')).body.workspaces[0].companies.map(
      (c: { name: string }) => c.name,
    );
    expect(names).toEqual(['Second Company']);

    const other = await p.workspace('Zeta');
    expect((await invite(W.owner, 'x@example.test', { companyIds: [other.company] })).status).toBe(404);
    expect(
      (await invite(W.owner, 'x@example.test', { role: 'workspace_admin', companyIds: [second] })).status,
    ).toBe(400);
  });
});

describe('documents', () => {
  it('opens a download link only for the person who asked for it', async () => {
    const colleague = await p.join(W, 'accountant');
    const file = (await p.upload(W.owner, W.id, W.company)).body.id as string;
    const path = (await p.call(W.owner, 'POST', at(`/files/${file}/download`))).body.path.replace(
      '/api/v1',
      '',
    );
    expect((await p.call(colleague, 'GET', at('/files'))).body.items).toHaveLength(1);
    expect((await p.call(colleague, 'GET', path)).status).toBe(403);
    expect((await p.call(W.owner, 'GET', path)).status).toBe(200);
  });
  it('stops at the storage limit, and leaves nothing behind', async () => {
    const big = 'x'.repeat(700_000);
    const first = await p.upload(W.owner, W.id, W.company, 'big.txt', big);
    expect(first.status).toBe(201);
    const r = await p.upload(W.owner, W.id, W.company, 'big-2.txt', big);
    expect([r.status, r.body.error.code]).toEqual([413, 'STORAGE_FULL']);
    // A deleted document still takes up space until the worker removes it.
    await p.call(W.owner, 'DELETE', at(`/files/${first.body.id}`));
    expect((await p.upload(W.owner, W.id, W.company, 'big-3.txt', big)).status).toBe(413);
    const other = await p.workspace('Eta');
    expect((await p.upload(other.owner, other.id, other.company, 'big.txt', big)).status).toBe(201);
  });
});

describe('database', () => {
  it('protects the audit log from being emptied', async () => {
    await expect(p.owner.query('truncate ak.audit_events')).rejects.toThrow('append-only');
  });
  it('lets nobody but the platform roles run its functions', async () => {
    const open = await p.owner.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'ak' and has_function_privilege('public', p.oid, 'execute')`,
    );
    expect(open.rows).toEqual([]);
  });
  it('has row-level security on every table, including the list of migrations', async () => {
    const open = await p.owner.query(
      `select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind in ('r', 'p') and n.nspname in ('ak', 'public') and not c.relrowsecurity`,
    );
    expect(open.rows).toEqual([]);
  });
  it('passes the check that the owner runs after a migration', async () => {
    const { rows: checks } = await p.owner.query(readFileSync('docs/production/verify-database.sql', 'utf8'));
    expect(checks.length).toBeGreaterThan(15);
    // Only the last line looks at data, and this database has some.
    expect(checks.filter((c) => !c.ok && !c.what.startsWith('customer tables'))).toEqual([]);
    expect(checks.at(-1)).toMatchObject({ what: expect.stringContaining('customer tables'), ok: false });
  });
  it('explains an email address that already belongs to another account', async () => {
    const u = await p.user('first');
    const r = await p.call({ id: crypto.randomUUID(), email: u.email, aal: 'aal1' }, 'GET', '/me');
    expect([r.status, r.body.error.code]).toEqual([409, 'EMAIL_IN_USE']);
  });
});
