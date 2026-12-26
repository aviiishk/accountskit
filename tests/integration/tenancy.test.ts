import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rows, withActor } from '../../packages/database/src/index.ts';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let A: Awaited<ReturnType<Platform['workspace']>>;
let B: typeof A;
let fileB: string;
beforeAll(async () => {
  p = await startPlatform();
  A = await p.workspace('Alpha');
  B = await p.workspace('Beta');
  fileB = (await p.upload(B.owner, B.id, B.company)).body.id;
  await p.call(B.owner, 'POST', `/workspaces/${B.id}/invitations`, {
    email: 'someone@example.test',
    role: 'viewer',
  });
  await p.owner.query(
    "with i as (insert into ak.integrations (workspace_id, provider, created_by) values ($1, 'test', $2) returning id) insert into ak.sync_runs (workspace_id, integration_id) select $1, id from i",
    [B.id, B.owner.id],
  );
  await p.call(B.owner, 'POST', `/workspaces/${B.id}/tools/statement-to-tally/launch`, {
    companyId: B.company,
  });
});
afterAll(() => p.stop());
const as = <T>(u: TestUser, fn: Parameters<typeof withActor<T>>[2]) =>
  withActor(p.pool, { userId: u.id, aal: u.aal, requestId: 'test' }, fn);

describe('workspace isolation through the API', () => {
  it('hides every workspace B route from the owner of A, for reads and writes', async () => {
    const calls: [string, string, unknown?][] = [
      ['GET', '/overview'],
      ['GET', '/usage'],
      ['PATCH', '', { name: 'Taken over' }],
      ['GET', '/members'],
      ['GET', '/invitations'],
      ['GET', '/tools'],
      ['GET', '/files'],
      ['GET', '/billing'],
      ['GET', '/integrations'],
      ['GET', '/audit'],
      ['POST', '/companies', { ...p.COMPANY, name: 'Planted' }],
      ['PATCH', `/companies/${B.company}`, { name: 'Changed' }],
      ['POST', '/invitations', { email: A.owner.email, role: 'viewer' }],
      ['PUT', '/tools/statement-to-tally/installation', { enabled: false }],
      ['POST', '/tools/statement-to-tally/launch', { companyId: B.company }],
      ['POST', `/files/${fileB}/download`],
      ['GET', `/files/${fileB}/content?token=x.1.y`],
      ['DELETE', `/files/${fileB}`],
      ['GET', `/companies/${B.company}/invoices`],
      ['GET', `/companies/${B.company}/invoice-settings`],
      ['GET', `/companies/${B.company}/invoices/register?from=2026-11-01&to=2026-11-30`],
      ['GET', `/companies/${B.company}/workpapers?tool=gst-reconciliation`],
      ['GET', `/companies/${B.company}/workpapers?tool=bank-reconciliation`],
      ['GET', `/companies/${B.company}/workpapers?tool=tds-assistant`],
      ['GET', `/companies/${B.company}/workpapers?tool=ledger-cleanup`],
      ['POST', `/companies/${B.company}/invoices/export`, { ids: 'approved', format: 'csv' }],
    ];
    for (const [method, path, json] of calls) {
      const r = await p.call(A.owner, method, `/workspaces/${B.id}${path}`, json);
      expect([method, path, path.includes('content') ? 'refused' : r.status]).toEqual([
        method,
        path,
        path.includes('content') ? 'refused' : 404,
      ]);
      expect(r.status).toBeGreaterThanOrEqual(400);
    }
    expect((await p.upload(A.owner, B.id, B.company)).status).toBe(404);
  });
  it("cannot reach B's records through A's own workspace", async () => {
    expect((await p.call(A.owner, 'POST', `/workspaces/${A.id}/files/${fileB}/download`)).status).toBe(404);
    expect((await p.call(A.owner, 'DELETE', `/workspaces/${A.id}/files/${fileB}`)).status).toBe(404);
    expect(
      (await p.call(A.owner, 'PATCH', `/workspaces/${A.id}/companies/${B.company}`, { name: 'Changed' }))
        .status,
    ).toBe(404);
    expect(
      (
        await p.call(A.owner, 'POST', `/workspaces/${A.id}/tools/statement-to-tally/launch`, {
          companyId: B.company,
        })
      ).status,
    ).toBe(404);
    expect((await p.upload(A.owner, A.id, B.company)).status).toBe(404);
    const memberB = await p.memberId(B, B.owner);
    expect(
      (await p.call(A.owner, 'PATCH', `/workspaces/${A.id}/members/${memberB}`, { status: 'revoked' }))
        .status,
    ).toBe(404);
  });
  it('gives the same answer for a foreign workspace and one that does not exist', async () => {
    const real = await p.call(A.owner, 'GET', `/workspaces/${B.id}/overview`);
    const none = await p.call(A.owner, 'GET', '/workspaces/00000000-0000-4000-8000-000000000000/overview');
    expect([real.status, real.body.error.code, real.body.error.message]).toEqual([
      none.status,
      none.body.error.code,
      none.body.error.message,
    ]);
  });
});

describe('workspace isolation in the database, with no application checks', () => {
  it("shows none of B's rows to A in any table", async () => {
    const tables = (
      await p.owner.query(
        "select table_name from information_schema.columns where table_schema = 'ak' and column_name = 'workspace_id'",
      )
    ).rows.map((r) => r.table_name as string);
    expect(tables.length).toBeGreaterThan(12);
    for (const t of tables.filter((x) => x !== 'jobs')) {
      const seen = await as(A.owner, (db) =>
        rows(db, `select 1 from ak.${t} where workspace_id = $1`, [B.id]),
      );
      expect([t, seen.length]).toEqual([t, 0]);
    }
    expect(await as(A.owner, (db) => rows(db, 'select 1 from ak.jobs'))).toEqual([]);
    expect(await as(A.owner, (db) => rows(db, 'select id from ak.workspaces'))).toEqual([{ id: A.id }]);
    expect(await as(A.owner, (db) => rows(db, 'select id from ak.profiles'))).toEqual([{ id: A.owner.id }]);
    // The same query as B's owner does find rows, so the check above is not passing by accident.
    expect(
      (await as(B.owner, (db) => rows(db, 'select 1 from ak.files where workspace_id = $1', [B.id]))).length,
    ).toBe(1);
  });
  it("blocks writes into B's rows", async () => {
    for (const sql of [
      `update ak.workspaces set name = 'X' where id = '${B.id}'`,
      `update ak.companies set name = 'X' where workspace_id = '${B.id}'`,
      `update ak.files set status = 'deleted' where workspace_id = '${B.id}'`,
      `update ak.memberships set status = 'revoked' where workspace_id = '${B.id}'`,
      `update ak.integrations set status = 'disconnected' where workspace_id = '${B.id}'`,
    ]) {
      expect([sql, await as(A.owner, async (db) => (await db.query(sql)).rowCount)]).toEqual([sql, 0]);
    }
    for (const sql of [
      `insert into ak.companies (workspace_id, name, country_code, currency, timezone, fy_start_month, created_by) values ('${B.id}', 'Plant', 'IN', 'INR', 'UTC', 4, '${A.owner.id}')`,
      `insert into ak.files (id, workspace_id, object_key, name, mime_type, size_bytes, sha256, uploaded_by) values (gen_random_uuid(), '${B.id}', 'k', 'n', 'm', 1, 's', '${A.owner.id}')`,
    ]) {
      await expect(as(A.owner, (db) => db.query(sql))).rejects.toMatchObject({ code: '42501' });
    }
  });
  it('shows nothing at all when no user is set', async () => {
    for (const t of [
      'workspaces',
      'companies',
      'memberships',
      'files',
      'audit_events',
      'profiles',
      'notifications',
    ])
      expect([t, (await p.pool.query(`select 1 from ak.${t}`)).rowCount]).toEqual([t, 0]);
  });
  it('gives the API role no way to skip or rewrite the rules', async () => {
    const role = (
      await p.owner.query(
        "select rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname = 'ak_api'",
      )
    ).rows[0];
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false });
    const open = await p.owner.query(
      "select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'ak' and relkind = 'r' and not relrowsecurity",
    );
    expect(open.rows).toEqual([]);
    for (const sql of [
      "update ak.profiles set status = 'active'",
      "insert into ak.platform_assignments (user_id, role_key, reason) values (ak.uid(), 'super_admin', 'because')",
      "insert into ak.memberships (workspace_id, user_id, role_key) values ('" +
        B.id +
        "', ak.uid(), 'workspace_owner')",
      "insert into ak.entitlement_overrides (workspace_id, entitlement_key, granted, reason, created_by) values ('" +
        A.id +
        "', 'tool.x', true, 'because', ak.uid())",
      "update ak.subscriptions set status = 'active'",
      "insert into ak.audit_events (actor_type, action, target_type) values ('user', 'x', 'y')",
      'delete from ak.audit_events',
      'select * from ak.webhook_events',
    ]) {
      await expect(
        as(A.owner, (db) => db.query(sql)),
        sql,
      ).rejects.toMatchObject({ code: '42501' });
    }
  });
});

describe('company access inside a workspace', () => {
  it('limits an accountant to the companies they are given', async () => {
    const second = (
      await p.call(A.owner, 'POST', `/workspaces/${A.id}/companies`, { ...p.COMPANY, name: 'Second Company' })
    ).body.id;
    const u = await p.join(A, 'accountant');
    expect(
      (
        await p.call(A.owner, 'PATCH', `/workspaces/${A.id}/members/${await p.memberId(A, u)}`, {
          companyIds: [second],
        })
      ).status,
    ).toBe(204);
    const fileA = (await p.upload(A.owner, A.id, A.company)).body.id;
    const me = (await p.call(u, 'GET', '/me')).body;
    expect(me.workspaces[0].companies.map((c: { id: string }) => c.id)).toEqual([second]);
    expect(
      (
        await p.call(u, 'POST', `/workspaces/${A.id}/tools/statement-to-tally/launch`, {
          companyId: A.company,
        })
      ).status,
    ).toBeGreaterThanOrEqual(403);
    expect((await p.call(u, 'POST', `/workspaces/${A.id}/files/${fileA}/download`)).status).toBe(404);
    expect((await p.call(u, 'GET', `/workspaces/${A.id}/files`)).body.items).toEqual([]);
    expect(
      (await p.call(u, 'POST', `/workspaces/${A.id}/tools/statement-to-tally/launch`, { companyId: second }))
        .status,
    ).toBe(200);
    // Another workspace's company cannot be put on the list.
    expect(
      (
        await p.call(A.owner, 'PATCH', `/workspaces/${A.id}/members/${await p.memberId(A, u)}`, {
          companyIds: [B.company],
        })
      ).status,
    ).toBe(409);
  });
});

describe('files', () => {
  it('downloads only with a valid link and current access', async () => {
    const viewer = await p.join(B, 'viewer');
    const link = (
      await p.call(viewer, 'POST', `/workspaces/${B.id}/files/${fileB}/download`)
    ).body.path.replace('/api/v1', '');
    const ok = await p.call(viewer, 'GET', link);
    expect([ok.status, ok.body]).toEqual([200, 'a,b\n1,2\n']);
    expect(ok.headers.get('content-disposition')).toMatch(/^attachment/);
    expect((await p.call(A.owner, 'GET', link)).status).toBe(403); // the link leaked to someone else
    expect((await p.call(viewer, 'GET', link.replace(/.$/, link.endsWith('A') ? 'B' : 'A'))).status).toBe(
      403,
    );
    await p.call(B.owner, 'PATCH', `/workspaces/${B.id}/members/${await p.memberId(B, viewer)}`, {
      status: 'revoked',
    });
    expect((await p.call(viewer, 'GET', link)).status).toBe(404); // access ended while the link was still fresh
  });
  it('accepts only known types whose content matches', async () => {
    expect((await p.upload(A.owner, A.id, null, 'page.html', '<script>1</script>')).status).toBe(415);
    expect((await p.upload(A.owner, A.id, null, 'fake.pdf', 'not a pdf')).status).toBe(415);
    expect(
      (
        await p.upload(
          A.owner,
          A.id,
          null,
          'photo.csv',
          new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
        )
      ).status,
    ).toBe(415);
    expect((await p.upload(A.owner, A.id, null, 'big.csv', 'x'.repeat(10 * 1024 * 1024 + 1))).status).toBe(
      413,
    );
    expect((await p.upload(A.owner, A.id, null, '../../etc/list.csv')).status).toBe(201);
    expect(
      (await p.call(A.owner, 'GET', `/workspaces/${A.id}/files`)).body.items.map(
        (f: { name: string }) => f.name,
      ),
    ).toContain('list.csv');
  });
});
