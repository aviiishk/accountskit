import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let W: Awaited<ReturnType<Platform['workspace']>>;
let root: TestUser, support: TestUser, billing: TestUser, reviewer: TestUser;
beforeAll(async () => {
  p = await startPlatform({ supportAccess: true });
  W = await p.workspace('Delta');
  [root, support, billing, reviewer] = [
    await p.operator('super_admin'),
    await p.operator('support_admin'),
    await p.operator('billing_admin'),
    await p.operator('security_reviewer'),
  ];
});
afterAll(() => p.stop());
const why = 'Testing this action';

describe('platform boundary', () => {
  const READS = [
    '/admin/overview',
    '/admin/trends',
    '/admin/users',
    '/admin/workspaces',
    '/admin/tools',
    '/admin/access',
    '/admin/audit',
    '/admin/jobs',
    '/admin/support/requests',
  ];
  it('keeps customers out, whatever their workspace role', async () => {
    for (const path of READS)
      expect([path, (await p.call({ ...W.owner, aal: 'aal2' }, 'GET', path)).status]).toEqual([path, 403]);
  });
  it('asks platform staff for a second factor', async () => {
    for (const path of READS) {
      const r = await p.call({ ...root, aal: 'aal1' }, 'GET', path);
      expect([path, r.status, r.body.error.code]).toEqual([path, 403, 'MFA_REQUIRED']);
      expect([path, (await p.call(root, 'GET', path)).status]).toEqual([path, 200]);
    }
  });
  it('gives each role only its own permissions', async () => {
    const cases: [TestUser, string, string, unknown, number][] = [
      [support, 'GET', '/admin/users', undefined, 200],
      [support, 'GET', '/admin/audit', undefined, 403],
      [support, 'GET', '/admin/jobs', undefined, 403],
      [support, 'PUT', `/admin/users/${W.owner.id}/status`, { status: 'suspended', reason: why }, 403],
      [support, 'PUT', `/admin/workspaces/${W.id}/status`, { status: 'suspended', reason: why }, 403],
      [billing, 'GET', '/admin/users', undefined, 403],
      [billing, 'GET', '/admin/access', undefined, 403],
      [billing, 'PATCH', '/admin/tools/statement-to-tally', { lifecycle: 'retired' }, 403],
      [reviewer, 'GET', '/admin/audit', undefined, 200],
      [reviewer, 'POST', '/admin/access', { email: W.owner.email, role: 'super_admin', reason: why }, 403],
    ];
    for (const [u, m, path, json, status] of cases)
      expect([m, path, (await p.call(u, m, path, json)).status]).toEqual([m, path, status]);
  });
  it('does not show customer documents to a super admin', async () => {
    await p.upload(W.owner, W.id, W.company, 'private-statement.csv');
    expect((await p.call(root, 'GET', `/workspaces/${W.id}/files`)).status).toBe(404);
    expect((await p.call(root, 'GET', `/admin/support/workspaces/${W.id}/documents`)).body.error.code).toBe(
      'SUPPORT_ACCESS_REQUIRED',
    );
    expect(JSON.stringify((await p.call(root, 'GET', `/admin/workspaces/${W.id}`)).body)).not.toContain(
      'private-statement',
    );
  });
});

describe('platform roles', () => {
  it('cannot be granted to or removed from yourself, and are audited', async () => {
    expect(
      (await p.call(root, 'POST', '/admin/access', { email: root.email, role: 'billing_admin', reason: why }))
        .body.error.code,
    ).toBe('SELF_ACTION');
    const u = await p.user('newstaff');
    await p.call({ ...u, aal: 'aal2' }, 'PUT', '/me/two-step', { enabled: true });
    expect(
      (await p.call(root, 'POST', '/admin/access', { email: u.email, role: 'support_admin', reason: why }))
        .status,
    ).toBe(204);
    const list = (await p.call(root, 'GET', '/admin/access')).body as {
      id: string;
      userId: string;
      role: string;
    }[];
    expect(
      (
        await p.call(root, 'POST', `/admin/access/${list.find((a) => a.userId === root.id)!.id}/revoke`, {
          reason: why,
        })
      ).status,
    ).toBe(404);
    expect((await p.call({ ...u, aal: 'aal2' }, 'GET', '/admin/users')).status).toBe(200);
    expect(
      (
        await p.call(root, 'POST', `/admin/access/${list.find((a) => a.userId === u.id)!.id}/revoke`, {
          reason: why,
        })
      ).status,
    ).toBe(204);
    expect((await p.call({ ...u, aal: 'aal2' }, 'GET', '/admin/users')).status).toBe(403);
    const log = (await p.call(root, 'GET', `/admin/audit?action=platform_role&targetId=${u.id}`)).body.items;
    expect(
      log.map((e: { action: string; reason: string; actorId: string }) => [e.action, e.reason, e.actorId]),
    ).toEqual([
      ['platform_role.revoked', why, root.id],
      ['platform_role.granted', why, root.id],
    ]);
  });
  it('never mixes with customer roles', async () => {
    await expect(
      p.owner.query("insert into ak.role_permissions values ('viewer', 'admin.access', 'customer')"),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      p.owner.query(
        "insert into ak.memberships (workspace_id, user_id, role_key) values ($1, $2, 'super_admin')",
        [W.id, root.id],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});

describe('suspension', () => {
  it('locks a user out at once and needs a reason', async () => {
    const u = await p.join(W, 'accountant');
    expect((await p.call(root, 'PUT', `/admin/users/${u.id}/status`, { status: 'suspended' })).status).toBe(
      400,
    );
    expect(
      (await p.call(root, 'PUT', `/admin/users/${u.id}/status`, { status: 'suspended', reason: why })).status,
    ).toBe(204);
    expect((await p.call(u, 'GET', '/me')).body.error.code).toBe('ACCOUNT_SUSPENDED');
    await p.call(root, 'PUT', `/admin/users/${u.id}/status`, { status: 'active', reason: why });
    expect((await p.call(u, 'GET', '/me')).status).toBe(200);
  });
  it('lets only someone who manages access suspend platform staff', async () => {
    const ops = await p.operator('operations_admin');
    expect(
      (await p.call(ops, 'PUT', `/admin/users/${root.id}/status`, { status: 'suspended', reason: why }))
        .status,
    ).toBe(403);
    expect(
      (await p.call(root, 'PUT', `/admin/users/${root.id}/status`, { status: 'suspended', reason: why }))
        .status,
    ).toBe(409);
  });
  it('freezes a workspace but still tells its members why', async () => {
    await p.call(root, 'PUT', `/admin/workspaces/${W.id}/status`, { status: 'suspended', reason: why });
    expect((await p.call(W.owner, 'GET', `/workspaces/${W.id}/overview`)).body.error.code).toBe(
      'WORKSPACE_SUSPENDED',
    );
    expect((await p.call(W.owner, 'GET', '/me')).body.workspaces[0].status).toBe('suspended');
    await p.call(root, 'PUT', `/admin/workspaces/${W.id}/status`, { status: 'active', reason: why });
    expect((await p.call(W.owner, 'GET', `/workspaces/${W.id}/overview`)).status).toBe(200);
  });
});

describe('tool registry and entitlements', () => {
  it('adds a new tool without code changes, invisible until released and entitled', async () => {
    const t = {
      slug: 'gst-helper',
      name: 'GST helper',
      description: 'Test tool',
      category: 'Tax',
      iconKey: 'receipt',
      version: '0.1.0',
      lifecycle: 'draft',
      visibility: 'hidden',
      companyScoped: false,
    };
    expect((await p.call(root, 'POST', '/admin/tools', t)).status).toBe(201);
    expect((await p.call(root, 'POST', '/admin/tools', t)).status).toBe(409);
    const state = async () =>
      (await p.call(W.owner, 'GET', `/workspaces/${W.id}/tools`)).body.find(
        (x: { slug: string }) => x.slug === 'gst-helper',
      )?.state;
    expect(await state()).toBeUndefined();
    await p.call(root, 'PATCH', '/admin/tools/gst-helper', { lifecycle: 'beta', visibility: 'customer' });
    expect(await state()).toBe('not_entitled');
    expect(
      (await p.call(W.owner, 'PUT', `/workspaces/${W.id}/tools/gst-helper/installation`, { enabled: true }))
        .status,
    ).toBe(402);
    expect(
      (
        await p.call(billing, 'PUT', `/admin/workspaces/${W.id}/entitlements`, {
          key: 'tool.gst-helper',
          granted: true,
          reason: why,
          expiresAt: null,
        })
      ).status,
    ).toBe(204);
    expect(await state()).toBe('not_installed');
    await p.call(W.owner, 'PUT', `/workspaces/${W.id}/tools/gst-helper/installation`, { enabled: true });
    expect(await state()).toBe('available');
    await p.owner.query("update ak.entitlement_overrides set expires_at = now() - interval '1 second'");
    expect(await state()).toBe('not_entitled');
  });
  it('can take an entitlement away', async () => {
    await p.call(root, 'PUT', `/admin/workspaces/${W.id}/entitlements`, {
      key: 'tool.statement-to-tally',
      granted: false,
      reason: why,
    });
    expect(
      (
        await p.call(W.owner, 'POST', `/workspaces/${W.id}/tools/statement-to-tally/launch`, {
          companyId: W.company,
        })
      ).status,
    ).toBe(402);
    await p.call(root, 'PUT', `/admin/workspaces/${W.id}/entitlements`, {
      key: 'tool.statement-to-tally',
      granted: null,
      reason: why,
    });
    expect(
      (
        await p.call(W.owner, 'POST', `/workspaces/${W.id}/tools/statement-to-tally/launch`, {
          companyId: W.company,
        })
      ).status,
    ).toBe(200);
  });
});

describe('support access', () => {
  it('needs a second person, is visible to the customer, shows names only, and expires', async () => {
    const docs = () => p.call(support, 'GET', `/admin/support/workspaces/${W.id}/documents`);
    const id = (
      await p.call(support, 'POST', '/admin/support/requests', {
        workspaceId: W.id,
        reason: 'Ticket 42: upload problem',
        minutes: 30,
      })
    ).body.id;
    expect((await docs()).status).toBe(403);
    expect((await p.call(support, 'POST', `/admin/support/requests/${id}/approve`)).status).toBe(403);
    expect((await p.call(reviewer, 'POST', `/admin/support/requests/${id}/approve`)).status).toBe(204);
    const seen = await docs();
    expect(seen.body.items[0].name).toBe('private-statement.csv');
    expect(
      (await p.call(support, 'POST', `/workspaces/${W.id}/files/${seen.body.items[0].id}/download`)).status,
    ).toBe(404);
    expect((await p.call(root, 'GET', `/admin/support/workspaces/${W.id}/documents`)).status).toBe(403); // one operator's grant is theirs alone
    expect(
      (await p.call(W.owner, 'GET', '/notifications')).body.items.map((n: { type: string }) => n.type),
    ).toContain('security.support_access');
    const log = (
      await p.call(W.owner, 'GET', `/workspaces/${W.id}/audit?action=support_access`)
    ).body.items.map((e: { action: string }) => e.action);
    expect(log).toEqual(
      expect.arrayContaining([
        'support_access.requested',
        'support_access.approved',
        'support_access.documents_viewed',
      ]),
    );
    await p.owner.query(
      "update ak.support_access set approved_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where id = $1",
      [id],
    );
    expect((await docs()).status).toBe(403);
  });
  it('can be ended early', async () => {
    const id = (
      await p.call(support, 'POST', '/admin/support/requests', {
        workspaceId: W.id,
        reason: 'Ticket 43: another look',
        minutes: 30,
      })
    ).body.id;
    await p.call(reviewer, 'POST', `/admin/support/requests/${id}/approve`);
    expect((await p.call(support, 'GET', `/admin/support/workspaces/${W.id}/documents`)).status).toBe(200);
    expect((await p.call(reviewer, 'POST', `/admin/support/requests/${id}/revoke`)).status).toBe(204);
    expect((await p.call(support, 'GET', `/admin/support/workspaces/${W.id}/documents`)).status).toBe(403);
  });
  it('refuses to approve your own request even with every permission', async () => {
    const id = (
      await p.call(root, 'POST', '/admin/support/requests', {
        workspaceId: W.id,
        reason: 'Trying it on my own',
        minutes: 30,
      })
    ).body.id;
    expect((await p.call(root, 'POST', `/admin/support/requests/${id}/approve`)).status).toBe(404);
  });
  it('is off unless it is switched on', async () => {
    const q = await startPlatform();
    expect(
      (await q.call(await q.operator('super_admin'), 'GET', '/admin/support/requests')).body.error.code,
    ).toBe('SUPPORT_ACCESS_DISABLED');
    await q.stop();
  });
});
