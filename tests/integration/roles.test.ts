import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withActor, type Db } from '../../packages/database/src/index.ts';
import { renameWorkspace, updateMemberIn } from '../../packages/platform-core/src/index.ts';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform;
let W: Awaited<ReturnType<Platform['workspace']>>;
let viewer: TestUser, accountant: TestUser, admin: TestUser;
beforeAll(async () => {
  p = await startPlatform();
  W = await p.workspace('Gamma');
  [viewer, accountant, admin] = [
    await p.join(W, 'viewer'),
    await p.join(W, 'accountant'),
    await p.join(W, 'workspace_admin'),
  ];
});
afterAll(() => p.stop());
const at = (path: string) => `/workspaces/${W.id}${path}`;

describe('customer roles', () => {
  it('lets a viewer read but never write', async () => {
    expect((await p.call(viewer, 'GET', at('/overview'))).status).toBe(200);
    expect((await p.call(viewer, 'GET', at('/files'))).status).toBe(200);
    const writes: [string, string, unknown?][] = [
      ['PATCH', '', { name: 'New name' }],
      ['POST', '/companies', { ...p.COMPANY, name: 'Nope' }],
      ['PATCH', `/companies/${W.company}`, { name: 'Nope' }],
      ['POST', '/invitations', { email: 'a@example.test', role: 'viewer' }],
      ['PUT', '/tools/statement-to-tally/installation', { enabled: false }],
      ['PATCH', `/members/${await p.memberId(W, accountant)}`, { role: 'viewer' }],
    ];
    for (const [m, path, json] of writes)
      expect([m, path, (await p.call(viewer, m, at(path), json)).status]).toEqual([m, path, 403]);
    expect(
      (await p.call(viewer, 'POST', at('/tools/statement-to-tally/launch'), { companyId: W.company })).body
        .error.code,
    ).toBe('TOOL_NO_PERMISSION');
    expect((await p.upload(viewer, W.id, W.company)).status).toBe(403);
    expect((await p.call(viewer, 'GET', at('/audit'))).status).toBe(403);
    expect((await p.call(viewer, 'GET', at('/billing'))).status).toBe(403);
  });
  it('ignores roles, entitlements and identities that the client claims', async () => {
    const forged = await p.token(viewer, {
      role: 'service_role',
      app_metadata: { role: 'workspace_owner', platform: 'super_admin' },
    });
    const headers = {
      authorization: `Bearer ${forged}`,
      'content-type': 'application/json',
      'x-user-id': W.owner.id,
      'x-role': 'workspace_owner',
    };
    expect((await p.raw(at(''), { method: 'PATCH', headers, body: '{"name":"Taken over"}' })).status).toBe(
      403,
    );
    expect((await p.raw('/admin/overview', { headers })).status).toBe(403);
    // Unknown fields are refused rather than dropped.
    expect(
      (
        await p.call(accountant, 'POST', at('/tools/statement-to-tally/launch'), {
          companyId: W.company,
          entitled: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (await p.call(viewer, 'PATCH', '/me', { fullName: 'V', status: 'active', role: 'workspace_owner' }))
        .status,
    ).toBe(400);
  });
  it('stops people from raising their own role, and admins from touching owners', async () => {
    const adminMember = await p.memberId(W, admin),
      ownerMember = await p.memberId(W, W.owner);
    expect(
      (await p.call(admin, 'PATCH', at(`/members/${adminMember}`), { role: 'workspace_owner' })).status,
    ).toBe(409);
    expect((await p.call(admin, 'PATCH', at(`/members/${ownerMember}`), { status: 'revoked' })).status).toBe(
      403,
    );
    expect(
      (
        await p.call(admin, 'PATCH', at(`/members/${await p.memberId(W, viewer)}`), {
          role: 'workspace_owner',
        })
      ).status,
    ).toBe(403);
    expect(
      (await p.call(admin, 'POST', at('/invitations'), { email: 'b@example.test', role: 'workspace_owner' }))
        .status,
    ).toBe(403);
    expect(
      (await p.call(W.owner, 'PATCH', at(`/members/${ownerMember}`), { status: 'revoked' })).body.error.code,
    ).toBe('LAST_OWNER');
    // The database refuses the same thing without the API in front of it.
    await expect(
      withActor(p.pool, { userId: admin.id, aal: 'aal1', requestId: 't' }, (db) =>
        db.query("update ak.memberships set role_key = 'workspace_owner' where user_id = ak.uid()"),
      ),
    ).rejects.toThrow('AK_SELF_ROLE_CHANGE');
  });
  it('keeps one owner when two owners remove each other at the same time', async () => {
    const X = await p.workspace('Race');
    const second = await p.join(X, 'workspace_owner');
    const [m1, m2] = [await p.memberId(X, X.owner), await p.memberId(X, second)];
    const r = await Promise.all([
      p.call(X.owner, 'PATCH', `/workspaces/${X.id}/members/${m2}`, { status: 'revoked' }),
      p.call(second, 'PATCH', `/workspaces/${X.id}/members/${m1}`, { status: 'revoked' }),
    ]);
    const left = await p.owner.query(
      "select count(*)::int as n from ak.memberships where workspace_id = $1 and role_key = 'workspace_owner' and status = 'active'",
      [X.id],
    );
    expect([r.filter((x) => x.status === 204).length, left.rows[0].n]).toEqual([1, 1]);
  });
  it('reports and records nothing when access is lost between the check and the change', async () => {
    const X = await p.workspace('Lost');
    const second = await p.join(X, 'workspace_owner');
    const [mine, theirs] = [await p.memberId(X, second), await p.memberId(X, X.owner)];
    const changes = {
      member: (db: Db) =>
        updateMemberIn(db, { ...second, recentCode: false }, X.id, theirs, { status: 'revoked' }),
      name: (db: Db) => renameWorkspace(db, X.id, 'Renamed'),
    };
    for (const [what, change] of Object.entries(changes)) {
      await p.owner.query("update ak.memberships set status = 'active' where id = $1", [mine]);
      const result = withActor(p.pool, { userId: second.id, aal: 'aal1', requestId: 'lost' }, (db) =>
        change({
          query: async (sql: string, params: unknown[]) => {
            // The other owner is faster: they remove this person just before the change.
            if (sql.startsWith('update ak.'))
              await p.owner.query("update ak.memberships set status = 'revoked' where id = $1", [mine]);
            return db.query(sql, params);
          },
        } as unknown as Db),
      );
      await expect(result, what).rejects.toMatchObject({ status: 404 });
    }
    const said = await p.owner.query("select action from ak.audit_events where request_id = 'lost'");
    expect(said.rows).toEqual([]);
  });
  it('ends access as soon as a membership is revoked, with the same token', async () => {
    const u = await p.join(W, 'accountant');
    expect((await p.call(u, 'GET', at('/overview'))).status).toBe(200);
    await p.call(W.owner, 'PATCH', at(`/members/${await p.memberId(W, u)}`), { status: 'revoked' });
    expect((await p.call(u, 'GET', at('/overview'))).status).toBe(404);
    expect((await p.call(u, 'GET', '/me')).body.workspaces).toEqual([]);
  });
});

describe('invitations', () => {
  it('works once, only for the invited address, and stores no token', async () => {
    const invited = await p.user('invited'),
      other = await p.user('other');
    const { url } = (
      await p.call(W.owner, 'POST', at('/invitations'), { email: invited.email, role: 'viewer' })
    ).body;
    const token = url.split('#')[1];
    expect((await p.call(other, 'POST', '/invitations/accept', { token })).status).toBe(404);
    expect((await p.call(invited, 'POST', '/invitations/accept', { token })).status).toBe(200);
    expect((await p.call(invited, 'POST', '/invitations/accept', { token })).status).toBe(404);
    expect(JSON.stringify((await p.owner.query('select * from ak.invitations')).rows)).not.toContain(token);
    const notes = (await p.call(W.owner, 'GET', '/notifications')).body.items;
    expect(notes[0]).toMatchObject({ type: 'membership.accepted', readAt: null });
  });
  it('stops working when it expires or is withdrawn', async () => {
    const u = await p.user('late');
    const first = (await p.call(W.owner, 'POST', at('/invitations'), { email: u.email, role: 'viewer' }))
      .body;
    await p.owner.query("update ak.invitations set expires_at = now() - interval '1 minute' where id = $1", [
      first.id,
    ]);
    expect((await p.call(u, 'POST', '/invitations/accept', { token: first.url.split('#')[1] })).status).toBe(
      404,
    );
    const second = (await p.call(W.owner, 'POST', at('/invitations'), { email: u.email, role: 'viewer' }))
      .body;
    expect((await p.call(W.owner, 'DELETE', at(`/invitations/${second.id}`))).status).toBe(204);
    expect((await p.call(u, 'POST', '/invitations/accept', { token: second.url.split('#')[1] })).status).toBe(
      404,
    );
  });
});

describe('tool launch', () => {
  const launch = (u: TestUser) =>
    p.call(u, 'POST', at('/tools/statement-to-tally/launch'), { companyId: W.company });
  const state = async () =>
    (await p.call(accountant, 'GET', at('/tools'))).body.find((t: any) => t.slug === 'statement-to-tally')
      .state;
  it('checks lifecycle, installation, entitlement and company on every launch', async () => {
    const ok = await launch(accountant);
    expect([ok.status, ok.body.entryRoute]).toEqual([200, '/tools/statement-to-tally']);
    expect(
      (await p.call(accountant, 'POST', at('/tools/statement-to-tally/launch'), { companyId: null })).body
        .error.code,
    ).toBe('COMPANY_REQUIRED');

    await p.call(W.owner, 'PUT', at('/tools/statement-to-tally/installation'), { enabled: false });
    expect([(await launch(accountant)).body.error.code, await state()]).toEqual([
      'TOOL_NOT_INSTALLED',
      'not_installed',
    ]);
    await p.call(W.owner, 'PUT', at('/tools/statement-to-tally/installation'), { enabled: true });

    await p.owner.query("update ak.tools set lifecycle = 'maintenance'");
    expect([(await launch(accountant)).status, await state()]).toEqual([503, 'maintenance']);
    await p.owner.query("update ak.tools set lifecycle = 'retired'");
    expect((await launch(accountant)).status).toBe(404);
    await p.owner.query("update ak.tools set lifecycle = 'active'");

    await p.owner.query("update ak.subscriptions set status = 'canceled' where workspace_id = $1", [W.id]);
    expect([(await launch(W.owner)).status, (await launch(W.owner)).body.error.code, await state()]).toEqual([
      402,
      'TOOL_NOT_ENTITLED',
      'not_entitled',
    ]);
    await p.owner.query(
      "update ak.subscriptions set status = 'active', current_period_end = now() - interval '1 day' where workspace_id = $1",
      [W.id],
    );
    expect((await launch(W.owner)).status).toBe(402);
    await p.owner.query('update ak.subscriptions set current_period_end = null where workspace_id = $1', [
      W.id,
    ]);
    expect((await launch(accountant)).status).toBe(200);
  });
  it('records launches without any statement content', async () => {
    const e = (
      await p.owner.query(
        "select metadata, target_id from ak.audit_events where action = 'tool.launched' limit 1",
      )
    ).rows[0];
    expect(e).toEqual({ metadata: {}, target_id: 'statement-to-tally' });
    expect((await p.call(W.owner, 'GET', at('/overview'))).body.recentLaunches[0]).toMatchObject({
      slug: 'statement-to-tally',
      company: 'Gamma Company',
    });
  });
});

describe('audit log', () => {
  it('pages through every event once', async () => {
    const seen: string[] = [];
    let cursor: string | null = '';
    do {
      const r: { items: { id: string }[]; nextCursor: string | null } = (
        await p.call(W.owner, 'GET', at(`/audit?limit=3&cursor=${cursor}`))
      ).body;
      seen.push(...r.items.map((i) => i.id));
      cursor = r.nextCursor;
    } while (cursor);
    const total = (
      await p.owner.query('select count(*)::int as n from ak.audit_events where workspace_id = $1', [W.id])
    ).rows[0].n;
    expect([seen.length, new Set(seen).size]).toEqual([total, total]);
  });
  it('cannot be changed, even by the schema owner', async () => {
    await expect(p.owner.query("update ak.audit_events set action = 'x'")).rejects.toThrow('append-only');
    await expect(p.owner.query('delete from ak.audit_events')).rejects.toThrow('append-only');
  });
});
