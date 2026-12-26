import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rows, withActor } from '../../packages/database/src/index.ts';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

/**
 * Every role against every table of a tenant, straight in SQL with no application checks. Tables and columns are read
 * from the database, so a new table without its rules fails here.
 */
let p: Platform;
let A: Awaited<ReturnType<Platform['workspace']>>;
let B: typeof A;
let tables: string[];
let editable: { table: string; column: string }[];
const people: Record<string, TestUser> = {};

const key = (table: string) => (table === 'workspaces' ? 'id' : 'workspace_id');
const as = <T>(u: TestUser, fn: Parameters<typeof withActor<T>>[2]) =>
  withActor(p.pool, { userId: u.id, aal: u.aal, requestId: 'matrix' }, fn);
const visible = async (u: TestUser, ws: string) => {
  const found: string[] = [];
  for (const t of tables)
    if ((await as(u, (db) => rows(db, `select 1 from ak.${t} where ${key(t)} = $1 limit 1`, [ws]))).length)
      found.push(t);
  return found;
};
/** Tables where this person can change at least one row of the workspace, tried column by column and undone. */
const changeable = async (u: TestUser, ws: string) => {
  const found = new Set<string>();
  for (const { table, column } of editable) {
    const changed = await as(u, async (db) => {
      await db.query('savepoint try');
      const n = await db
        .query(`update ak.${table} set ${column} = ${column} where ${key(table)} = $1`, [ws])
        .then((r) => r.rowCount ?? 0)
        .catch((e: { code?: string }) => {
          if (e.code === '42501') return 0;
          if (e.code === 'P0001') return 1; // a rule such as "only owners change owners": the row was within reach
          throw e;
        });
      await db.query('rollback to try');
      return n;
    });
    if (changed) found.add(table);
  }
  return [...found].sort();
};

beforeAll(async () => {
  p = await startPlatform({ supportAccess: true });
  [A, B] = [await p.workspace('MatrixA'), await p.workspace('MatrixB')];
  const superAdmin = await p.operator('super_admin');
  for (const w of [A, B]) {
    await p.upload(w.owner, w.id, w.company);
    await p.call(w.owner, 'POST', `/workspaces/${w.id}/tools/statement-to-tally/launch`, {
      companyId: w.company,
    });
    const books = `/workspaces/${w.id}/companies/${w.company}`;
    const line = {
      description: 'x',
      hsn: null,
      quantity: null,
      unit: null,
      unitPrice: null,
      amount: 100,
      gstRate: null,
      ledger: null,
    };
    const none = {
      supplierGstin: null,
      buyerGstin: null,
      dueDate: null,
      placeOfSupply: null,
      supplierLedger: null,
      purchaseLedger: null,
      note: null,
    };
    const tax = { cgst: 0, sgst: 0, igst: 0, cess: 0, roundOff: 0 };
    const data = {
      ...none,
      ...tax,
      supplierName: 'S',
      invoiceNumber: '1',
      invoiceDate: '2026-12-01',
      currency: 'INR',
      lines: [line],
      taxable: 100,
      total: 100,
    };
    await p.call(w.owner, 'POST', `${books}/invoices`, { fileId: null, data, reading: {} });
    const names = (await p.call(w.owner, 'GET', `${books}/invoice-settings`)).body;
    await p.call(w.owner, 'PUT', `${books}/invoice-settings`, names);
    const empty = { source: 'test', docs: [] };
    await p.call(w.owner, 'POST', `${books}/workpapers`, {
      tool: 'gst-reconciliation',
      title: 'November',
      data: {
        period: '2026-11',
        tolerance: 100,
        books: empty,
        portal: empty,
        confirmed: [],
        rejected: [],
        notes: {},
      },
    });
    const limited = await p.join(w, 'accountant'); // also leaves a notification for the owner
    await p.call(w.owner, 'PATCH', `/workspaces/${w.id}/members/${await p.memberId(w, limited)}`, {
      companyIds: [w.company],
    });
    await p.call(w.owner, 'POST', `/workspaces/${w.id}/invitations`, {
      email: `open-${w.id}@example.test`,
      role: 'viewer',
    });
    await p.owner.query(
      `with i as (insert into ak.integrations (workspace_id, provider, created_by) values ($1, 'test', $2) returning id)
       insert into ak.sync_runs (workspace_id, integration_id) select $1, id from i`,
      [w.id, w.owner.id],
    );
    await p.owner.query(
      "insert into ak.jobs (type, workspace_id, idempotency_key) values ('test', $1::uuid, 'matrix:' || $1)",
      [w.id],
    );
    await p.owner.query(
      "insert into ak.entitlement_overrides (workspace_id, entitlement_key, granted, reason, created_by) values ($1, 'tool.other', true, 'test setup', $2)",
      [w.id, superAdmin.id],
    );
    await p.owner.query(
      "insert into ak.support_access (workspace_id, operator_id, reason, duration_minutes) values ($1, $2, 'test setup only', 30)",
      [w.id, superAdmin.id],
    );
  }
  Object.assign(people, {
    owner: A.owner,
    admin: await p.join(A, 'workspace_admin'),
    accountant: await p.join(A, 'accountant'),
    viewer: await p.join(A, 'viewer'),
    superAdmin,
    support: await p.operator('support_admin'),
  });
  tables = (
    await p.owner.query(
      "select table_name from information_schema.columns where table_schema = 'ak' and column_name = 'workspace_id' union select 'workspaces' order by 1",
    )
  ).rows.map((r) => r.table_name as string);
  editable = (
    await p.owner.query(
      `select table_name as "table", column_name as "column" from information_schema.column_privileges
       where table_schema = 'ak' and grantee = 'ak_api' and privilege_type = 'UPDATE' and table_name = any($1) order by 1, 2`,
      [tables],
    )
  ).rows;
});
afterAll(() => p.stop());

const EVERY_MEMBER = [
  'companies',
  'files',
  'integrations',
  'invoice_events',
  'invoice_lines',
  'invoice_settings',
  'invoices',
  'memberships',
  'subscriptions',
  'sync_runs',
  'tool_installations',
  'tool_usage_events',
  'workpaper_events',
  'workpapers',
  'workspaces',
];

describe('roles and tables', () => {
  it('has a row of both workspaces in every table, so that seeing nothing means something', async () => {
    expect(tables.length).toBeGreaterThanOrEqual(16);
    for (const w of [A, B])
      for (const t of tables)
        expect([
          t,
          (await p.owner.query(`select 1 from ak.${t} where ${key(t)} = $1`, [w.id])).rowCount,
        ]).toEqual([t, expect.toSatisfy((n: number) => n > 0)]);
  });
  it('shows each customer role its own workspace only', async () => {
    const without = (...hidden: string[]) => EVERY_MEMBER.filter((t) => !hidden.includes(t));
    const all = [
      ...EVERY_MEMBER,
      'audit_events',
      'invitations',
      'membership_companies',
      'support_access',
    ].sort();
    const expected: Record<string, string[]> = {
      owner: [...all, 'notifications'].sort(), // their own notifications
      admin: all,
      accountant: without('subscriptions'),
      viewer: without('subscriptions'),
    };
    for (const [role, own] of Object.entries(expected)) {
      expect([role, await visible(people[role]!, A.id)]).toEqual([role, own]);
      expect([role, await visible(people[role]!, B.id)]).toEqual([role, []]);
    }
  });
  it('lets each customer role change its own workspace only, as far as the role allows', async () => {
    const manager = [
      'companies',
      'files',
      'integrations',
      'invitations',
      'invoices',
      'memberships',
      'tool_installations',
      'workspaces',
    ];
    const expected: Record<string, string[]> = {
      // Ledger names and working papers can only be saved under one's own name, and here the owner saved them last.
      owner: [...manager, 'notifications', 'invoice_settings', 'workpapers'].sort(),
      admin: manager,
      accountant: ['invoices'],
      viewer: [],
    };
    for (const [role, own] of Object.entries(expected)) {
      expect([role, await changeable(people[role]!, A.id)]).toEqual([role, own]);
      expect([role, await changeable(people[role]!, B.id)]).toEqual([role, []]);
    }
  });
  it('never shows platform staff the documents or private messages of a customer', async () => {
    const seen = await visible(people['superAdmin']!, B.id);
    for (const t of [
      'files',
      'notifications',
      'invitations',
      'membership_companies',
      'invoices',
      'invoice_lines',
      'invoice_events',
      'invoice_settings',
      'workpapers',
      'workpaper_events',
    ])
      expect(seen).not.toContain(t);
    expect(seen).toContain('workspaces'); // the test does look with real platform permissions
    const support = await visible(people['support']!, B.id);
    for (const t of [
      'files',
      'invoices',
      'invoice_lines',
      'invoice_events',
      'invoice_settings',
      'workpapers',
    ])
      expect(support).not.toContain(t);
    // The one table is the switch that turns a tool on or off for a workspace, which is an audited admin action.
    expect(await changeable(people['superAdmin']!, B.id)).toEqual(['tool_installations']);
    expect(await changeable(people['support']!, B.id)).toEqual([]);
  });
  it('gives platform staff nothing without the second factor', async () => {
    for (const role of ['superAdmin', 'support'])
      expect([role, await visible({ ...people[role]!, aal: 'aal1' }, B.id)]).toEqual([role, []]);
  });
});

describe('the runtime roles', () => {
  it('have time limits of their own, because a connection pooler drops those of the client', async () => {
    const r = await p.owner.query(
      "select rolname, rolconfig from pg_roles where rolname in ('ak_api', 'ak_worker') order by 1",
    );
    for (const { rolconfig } of r.rows)
      expect(rolconfig).toEqual(['statement_timeout=10000', 'idle_in_transaction_session_timeout=15000']);
    expect(r.rows).toHaveLength(2);
  });
});
