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
