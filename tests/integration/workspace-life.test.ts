import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mail } from '../../packages/integrations/src/index.ts';
import { startPlatform, type Platform } from './harness.ts';

let p: Platform;
const sent: Mail[] = [];
let broken = false;
beforeAll(async () => {
  p = await startPlatform({
    mailer: {
      send: async (m) => {
        if (broken) throw new Error('connect ECONNREFUSED');
        sent.push(m);
      },
    },
  });
});
beforeEach(() => {
  sent.length = 0;
  broken = false;
});
afterAll(() => p.stop());

describe('invitation emails', () => {
  it('carry the same one-time link that the inviter sees', async () => {
    const w = await p.workspace('Mail');
    await p.call(w.owner, 'PATCH', '/me', { fullName: 'Asha <b>Rao</b>' });
    const r = await p.call(w.owner, 'POST', `/workspaces/${w.id}/invitations`, {
      email: 'New.Person@Example.test',
      role: 'accountant',
    });
    expect(r.body).toMatchObject({ emailed: true, url: expect.stringContaining('/invite#') });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('new.person@example.test');
    expect(sent[0]!.text).toContain(r.body.url);
    expect(sent[0]!.html).toContain(r.body.url);
    expect(sent[0]!.html).toContain('Asha &lt;b&gt;Rao&lt;/b&gt;');
    expect(p.logs.join('\n')).not.toContain(r.body.url.split('#')[1]);
  });
  it('leave the link usable when the mail server does not answer', async () => {
    const w = await p.workspace('Broken');
    broken = true;
    const someone = await p.user('someone');
    const r = await p.call(w.owner, 'POST', `/workspaces/${w.id}/invitations`, {
      email: someone.email,
      role: 'viewer',
    });
    expect([r.status, r.body.emailed]).toEqual([201, false]);
    const token = String(r.body.url).split('#')[1];
    expect((await p.call(someone, 'POST', '/invitations/accept', { token })).status).toBe(200);
  });
  it('are not sent for a refused invitation', async () => {
    const w = await p.workspace('Refused');
    const viewer = await p.join(w, 'viewer');
    sent.length = 0;
    const invite = { email: 'x@example.test', role: 'viewer' };
    expect((await p.call(viewer, 'POST', `/workspaces/${w.id}/invitations`, invite)).status).toBe(403);
    expect(sent).toEqual([]);
  });
  it('stop at a daily limit, so that a workspace cannot send advertisements', async () => {
    const w = await p.workspace('Many');
    await p.owner.query(
      `insert into ak.invitations (workspace_id, email, role_key, token_hash, invited_by, expires_at, revoked_at)
       select $1, n || '@example.test', 'viewer', 'many' || n, $2, now(), now() from generate_series(1, 100) n`,
      [w.id, w.owner.id],
    );
    const r = await p.call(w.owner, 'POST', `/workspaces/${w.id}/invitations`, {
      email: 'late@example.test',
      role: 'viewer',
    });
    expect([r.status, r.body.error.code]).toEqual([429, 'INVITATION_LIMIT']);
    expect(sent).toEqual([]);
  });
});

describe('sending an invitation again', () => {
  const token = (r: { body: any }) => String(r.body.url).split('#')[1];
  it('gives a new link with new days, and ends the old link', async () => {
    const w = await p.workspace('Again');
    const someone = await p.user('again');
    const path = `/workspaces/${w.id}/invitations`;
    const first = await p.call(w.owner, 'POST', path, {
      email: someone.email,
      role: 'accountant',
      companyIds: [w.company],
    });
    await p.owner.query("update ak.invitations set expires_at = now() - interval '2 days' where id = $1", [
      first.body.id,
    ]);
    expect((await p.call(someone, 'POST', '/invitations/accept', { token: token(first) })).status).toBe(404);
    const listed = (await p.call(w.owner, 'GET', path)).body;
    expect(listed, 'an expired one stays in the list').toHaveLength(1);
    expect(new Date(listed[0].expiresAt).getTime()).toBeLessThan(Date.now());

    sent.length = 0;
    const again = await p.call(w.owner, 'POST', `${path}/${first.body.id}/resend`);
    expect([again.status, again.body.emailed]).toEqual([201, true]);
    expect(sent.map((m) => m.to)).toEqual([someone.email]);
    expect(sent[0]!.text).toContain(again.body.url);
    expect(token(again)).not.toBe(token(first));
    const open = (await p.call(w.owner, 'GET', path)).body;
    expect(open).toMatchObject([
      { id: again.body.id, email: someone.email, role: 'accountant', companyIds: [w.company] },
    ]);
    expect(new Date(open[0].expiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect((await p.call(someone, 'POST', '/invitations/accept', { token: token(again) })).status).toBe(200);
    expect(
      (await p.call(w.owner, 'POST', `${path}/${again.body.id}/resend`)).status,
      'accepted ones are over',
    ).toBe(404);
    const log = await p.call(w.owner, 'GET', `/workspaces/${w.id}/audit?action=invitation.resent`);
    expect(log.body.items).toMatchObject([{ targetId: again.body.id }]);
    expect(p.logs.join('\n')).not.toContain(token(again));
  });
  it('is only for those who may invite, and only within their workspace', async () => {
    const [w, other] = [await p.workspace('Mine'), await p.workspace('Theirs')];
    const path = `/workspaces/${w.id}/invitations`;
    const made = await p.call(w.owner, 'POST', path, { email: 'o@example.test', role: 'workspace_owner' });
    const again = `${path}/${made.body.id}/resend`;
    const [viewer, admin] = [await p.join(w, 'viewer'), await p.join(w, 'workspace_admin')];
    sent.length = 0;
    expect((await p.call(viewer, 'POST', again)).status).toBe(403);
    const refused = await p.call(admin, 'POST', again);
    expect([refused.status, refused.body.error.code]).toEqual([403, 'OWNER_ONLY']);
    expect((await p.call(other.owner, 'POST', again)).status).toBe(404);
    const across = `/workspaces/${other.id}/invitations/${made.body.id}/resend`;
    expect((await p.call(other.owner, 'POST', across)).status).toBe(404);
    expect(sent).toEqual([]);
    expect((await p.call(w.owner, 'GET', path)).body[0].id, 'a refused try changes nothing').toBe(
      made.body.id,
    );
  });
});

describe('the GSTIN of a company', () => {
  const GSTIN = '27AAPFU0939F1ZV';
  it('is checked, kept without spaces, and used by the tools until they get their own', async () => {
    const w = await p.workspace('Gstin');
    const path = `/workspaces/${w.id}/companies/${w.company}`;
    const save = (gstin: string | null) => p.call(w.owner, 'PATCH', path, { gstin });
    for (const wrong of ['27AAPFU0939F1ZW', '99AAPFU0939F1ZV', 'ABC']) {
      const r = await save(wrong);
      expect([wrong, r.status, r.body.error.details[0].path]).toEqual([wrong, 400, 'gstin']);
    }
    expect((await save(' 27aapfu0939f1zv ')).status).toBe(204);
    const kept = async () =>
      (await p.call(w.owner, 'GET', '/me')).body.workspaces.find((x: any) => x.id === w.id).companies[0]
        .gstin;
    expect(await kept()).toBe(GSTIN);

    const settings = `${path}/invoice-settings`;
    const read = async () => (await p.call(w.owner, 'GET', settings)).body;
    expect((await read()).companyGstin).toBe(GSTIN);
    // Saving the ledger names does not freeze today's number into the tool.
    expect((await p.call(w.owner, 'PUT', settings, await read())).status).toBe(204);
    expect((await save(null)).status).toBe(204);
    expect([await kept(), (await read()).companyGstin]).toEqual([null, null]);
    const bad = await p.call(w.owner, 'PUT', settings, {
      ...(await read()),
      companyGstin: '27AAPFU0939F1ZW',
    });
    expect([bad.status, bad.body.error.details[0].path]).toEqual([400, 'companyGstin']);
  });
});

describe('leaving a workspace', () => {
  it('ends the access at once and is recorded', async () => {
    const w = await p.workspace('Leave');
    const viewer = await p.join(w, 'viewer');
    expect((await p.call(viewer, 'POST', `/workspaces/${w.id}/leave`)).status).toBe(204);
    expect((await p.call(viewer, 'GET', `/workspaces/${w.id}/overview`)).status).toBe(404);
    expect((await p.call(viewer, 'POST', `/workspaces/${w.id}/leave`)).status).toBe(404);
    const log = await p.call(w.owner, 'GET', `/workspaces/${w.id}/audit?action=membership.left`);
    expect(log.body.items).toMatchObject([{ actorId: viewer.id, metadata: { role: 'viewer' } }]);
  });
  it('is refused to the last owner, and allowed once there is another', async () => {
    const w = await p.workspace('Last');
    const r = await p.call(w.owner, 'POST', `/workspaces/${w.id}/leave`);
    expect([r.status, r.body.error.code]).toEqual([409, 'LAST_OWNER']);
    await p.join(w, 'workspace_owner');
    expect((await p.call(w.owner, 'POST', `/workspaces/${w.id}/leave`)).status).toBe(204);
  });
  it('does not tell a stranger whether the workspace exists', async () => {
    const w = await p.workspace('Hidden');
    const stranger = await p.user('stranger');
    expect((await p.call(stranger, 'POST', `/workspaces/${w.id}/leave`)).status).toBe(404);
  });
});

describe('finding documents', () => {
  it('filters by name and company, and never beyond what the person may see', async () => {
    const w = await p.workspace('Docs');
    const other = (
      await p.call(w.owner, 'POST', `/workspaces/${w.id}/companies`, { ...p.COMPANY, name: 'Other' })
    ).body.id as string;
    await p.upload(w.owner, w.id, w.company, 'GST 100%.csv');
    await p.upload(w.owner, w.id, other, 'gst-other.csv');
    await p.upload(w.owner, w.id, null, 'shared.csv');
    const limited = await p.join(w, 'accountant');
    await p.call(w.owner, 'PATCH', `/workspaces/${w.id}/members/${await p.memberId(w, limited)}`, {
      companyIds: [w.company],
    });
    const names = async (u: typeof limited, q: string) =>
      (await p.call(u, 'GET', `/workspaces/${w.id}/files?${q}`)).body.items.map(
        (f: { name: string }) => f.name,
      );
    expect(await names(w.owner, 'q=GST')).toEqual(['gst-other.csv', 'GST 100%.csv']);
    expect(await names(w.owner, 'q=%25')).toEqual(['GST 100%.csv']); // a sign, not a wildcard
    expect(await names(w.owner, 'companyId=none')).toEqual(['shared.csv']);
    expect(await names(w.owner, `companyId=${other}`)).toEqual(['gst-other.csv']);
    expect(await names(limited, 'q=gst')).toEqual(['GST 100%.csv']);
    expect(await names(limited, `companyId=${other}`)).toEqual([]);
    expect((await p.call(limited, 'GET', `/workspaces/${w.id}/files?companyId=x`)).status).toBe(400);
  });
});

describe('a company', () => {
  it('is closed for work while it is archived, loses nothing, and opens again', async () => {
    const w = await p.workspace('Archive');
    const { id: file } = (await p.upload(w.owner, w.id, w.company)).body;
    const admin = await p.join(w, 'workspace_admin');
    const accountant = await p.join(w, 'accountant');
    const at = `/workspaces/${w.id}/companies/${w.company}`;
    const set = async (u: typeof admin, status: string) => (await p.call(u, 'PATCH', at, { status })).status;
    const works = async () => [
      (
        await p.call(accountant, 'POST', `/workspaces/${w.id}/tools/statement-to-tally/launch`, {
          companyId: w.company,
        })
      ).status,
      (await p.call(accountant, 'GET', `${at}/invoices`)).status,
      (await p.upload(accountant, w.id, w.company, 'later.csv')).status,
    ];
    expect(await set(accountant, 'archived')).toBe(403);
    expect(await set(admin, 'deleted')).toBe(400);
    expect(await works()).toEqual([200, 200, 201]);
    expect(await set(admin, 'archived')).toBe(204);
    expect(await works()).toEqual([404, 404, 404]);
    const files = async () => (await p.call(w.owner, 'GET', `/workspaces/${w.id}/files`)).body.items;
    expect((await files()).map((f: { id: string }) => f.id)).toContain(file);
    expect(await set(admin, 'active')).toBe(204);
    expect(await works()).toEqual([200, 200, 201]);
    const { rows } = await p.owner.query(
      "select count(*)::int as n from ak.audit_events where workspace_id = $1 and action = 'company.updated'",
      [w.id],
    );
    expect(rows[0].n).toBe(2);
  });
});

describe('a workspace', () => {
  it('is renamed by those who manage it, for everybody', async () => {
    const w = await p.workspace('Rename');
    const viewer = await p.join(w, 'viewer');
    const rename = (u: typeof viewer, name: string) => p.call(u, 'PATCH', `/workspaces/${w.id}`, { name });
    expect((await rename(viewer, 'Mine now')).status).toBe(403);
    expect((await rename(w.owner, ' ')).status).toBe(400);
    expect((await rename(w.owner, 'Better Name')).status).toBe(204);
    expect((await p.call(viewer, 'GET', '/me')).body.workspaces[0].name).toBe('Better Name');
  });
});

describe('notifications', () => {
  it('are one’s own: read one by one or all at once, and never by somebody else', async () => {
    const w = await p.workspace('Notes');
    const [first] = [await p.join(w, 'viewer'), await p.join(w, 'viewer')];
    const list = async () => (await p.call(w.owner, 'GET', '/notifications')).body.items;
    const unread = async () => (await p.call(w.owner, 'GET', '/me')).body.unreadNotifications;
    const [newest] = await list();
    expect(newest).toMatchObject({ type: 'membership.accepted', link: '/members', readAt: null });
    expect((await p.call(first, 'GET', '/notifications')).body.items).toEqual([]);
    await p.call(first, 'POST', '/notifications/read', { ids: [newest.id] }); // somebody else’s: nothing happens
    await p.call(first, 'POST', '/notifications/read', { ids: 'all' });
    expect(await unread()).toBe(2);
    expect((await p.call(w.owner, 'POST', '/notifications/read', { ids: [newest.id] })).status).toBe(204);
    expect(await unread()).toBe(1);
    await p.call(w.owner, 'POST', '/notifications/read', { ids: 'all' });
    expect(await unread()).toBe(0);
    expect(await list()).toHaveLength(2);
    expect((await p.call(w.owner, 'POST', '/notifications/read', { ids: ['x'] })).status).toBe(400);
  });
  it('of a kind that was switched off do not arrive, except about security', async () => {
    const w = await p.workspace('Quiet');
    const off = (type: string) =>
      p.call(w.owner, 'PUT', '/notifications/preferences', { type, inApp: false });
    expect((await off('membership.accepted')).status).toBe(204);
    expect((await off('security.two_step')).status).toBe(400);
    expect((await p.call(w.owner, 'GET', '/notifications/preferences')).body).toEqual({
      'membership.accepted': false,
    });
    await p.join(w, 'viewer');
    expect((await p.call(w.owner, 'GET', '/notifications')).body.items).toEqual([]);
  });
});
