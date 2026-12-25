import { afterAll, beforeAll, expect, it } from 'vitest';
import { startPlatform, type Platform, type TestUser } from './harness.ts';

let p: Platform, W: Awaited<ReturnType<Platform['workspace']>>, limited: TestUser, second: string;
const usage = (u: TestUser, q = 'days=7') => p.call(u, 'GET', `/workspaces/${W.id}/usage?${q}`);
beforeAll(async () => {
  p = await startPlatform();
  W = await p.workspace('Trend');
  second = (
    await p.call(W.owner, 'POST', `/workspaces/${W.id}/companies`, { ...p.COMPANY, name: 'Second Company' })
  ).body.id;
  limited = await p.join(W, 'accountant');
  await p.call(W.owner, 'PATCH', `/workspaces/${W.id}/members/${await p.memberId(W, limited)}`, {
    companyIds: [second],
  });
  const launch = (company: string, daysAgo: number, times: number) =>
    p.owner.query(
      `insert into ak.tool_usage_events (workspace_id, company_id, tool_id, user_id, event, created_at)
       select $1, $2, (select id from ak.tools where slug = 'statement-to-tally'), $3, 'launched', now() - make_interval(days => $4) from generate_series(1, $5)`,
      [W.id, company, W.owner.id, daysAgo, times],
    );
  await launch(W.company, 0, 3);
  await launch(second, 0, 1);
  await launch(second, 2, 4);
  await launch(W.company, 9, 5); // the week before
  await launch(W.company, 40, 7); // neither
});
afterAll(() => p.stop());

it('counts launches by day and company, and the period before', async () => {
  const { status, body } = await usage(W.owner);
  expect(status).toBe(200);
  expect(body.daily.map((d: { total: number }) => d.total)).toEqual([0, 0, 0, 0, 4, 0, 4]);
  expect([body.total, body.previous]).toEqual([8, 5]);
  expect(body.companies).toEqual([
    { id: second, name: 'Second Company', total: 5 },
    { id: W.company, name: 'Trend Company', total: 3 },
  ]);
  expect((await usage(W.owner, 'days=91')).body.daily).toHaveLength(91);
});
it('leaves out companies that the person cannot open', async () => {
  const { body } = await usage(limited);
  expect([body.total, body.previous, body.companies.length]).toEqual([5, 0, 1]);
  const o = (await p.call(limited, 'GET', `/workspaces/${W.id}/overview`)).body;
  expect(o.storage).toBeNull();
});
it('refuses other periods and falls back to UTC for an unknown time zone', async () => {
  expect((await usage(W.owner, 'days=3650')).status).toBe(400);
  expect((await usage(W.owner, "days=7&tz=Mars'")).status).toBe(200);
});
it('reports the storage used by documents', async () => {
  await p.upload(W.owner, W.id, W.company, 'notes.csv', 'a,b\n1,2\n');
  const o = (await p.call(W.owner, 'GET', `/workspaces/${W.id}/overview`)).body;
  expect(o.storage).toEqual({ usedBytes: 8, limitBytes: 1024 ** 3 });
});
it('gives staff only the trends their role covers', async () => {
  const [root, auditor] = [await p.operator('super_admin'), await p.operator('security_reviewer')];
  const all = (await p.call(root, 'GET', '/admin/trends?days=7')).body;
  expect(all.users.at(-1).total).toBeGreaterThan(0);
  expect(all.workspaces.at(-1).total).toBe(1);
  expect(all.launches.at(-1).total).toBe(4);
  const some = (await p.call(auditor, 'GET', '/admin/trends?days=7')).body;
  const seen = (await p.call(auditor, 'GET', '/me')).body.platform.permissions;
  expect(some.users === null).toBe(!seen.includes('admin.users.read'));
  expect(some.launches === null).toBe(!seen.includes('admin.ops.read'));
});
