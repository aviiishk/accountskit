/**
 * Creates the demo accounts and their sample data. It only adds what is missing: run it as often as you like. People are
 * created by Supabase Auth, and everything they do goes through the real API with their own session.
 */
import { execFileSync } from 'node:child_process';
import type {
  Invitation,
  Me,
  Member,
  Page,
  FileItem,
  Tool,
  Usage,
} from '../../packages/contracts/src/index.ts';
import { createPool, one } from '../../packages/database/src/index.ts';
import {
  DEMO_DOMAIN,
  GROUP_WORKSPACE,
  LOGINS_FILE,
  MANUFACTURING,
  newLogins,
  PEOPLE,
  readLogins,
  saveLogins,
  SERVICES,
  SERVICES_WORKSPACE,
  TRADING,
  type Person,
} from './accounts.ts';
import { demoTarget } from './guard.ts';
import { openAuth, openPlatform } from './platform.ts';
import { CHECKLIST, MANUFACTURING_STATEMENT, SERVICES_LEDGERS, TRADING_STATEMENT } from './samples.ts';
import { totp } from './totp.ts';

const target = demoTarget();
const auth = openAuth(target);
const { call, close } = openPlatform(target);
const owner = createPool(target.ownerUrl, 1);
const logins = readLogins() ?? newLogins();
saveLogins(logins);

/** Makes sure that the account exists and that the saved password opens it. */
async function signIn(p: Person): Promise<string> {
  const attempt = () =>
    auth.send('POST', '/token?grant_type=password', undefined, { email: p.email, password: logins.password });
  let r = await attempt();
  if (!r.ok) {
    const known = await one<{ id: string }>(owner, 'select id from auth.users where email = $1', [p.email]);
    const account = { password: logins.password, email_confirm: true };
    if (known) await auth.admin('PUT', `/users/${known.id}`, account);
    else await auth.admin('POST', '/users', { email: p.email, ...account });
    r = await attempt();
  }
  if (!r.ok) throw new Error(`${p.email} cannot sign in (${r.status}).`);
  const token: string = r.body.access_token;
  return p.staff ? secondStep(p, token, r.body.user) : token;
}

/** The same enrolment as in Settings, with a code computed here instead of on a phone. */
async function secondStep(
  p: Person,
  token: string,
  user: { factors?: { id: string; status: string }[] },
): Promise<string> {
  let factor = user.factors?.find((f) => f.status === 'verified')?.id;
  if (factor && !logins.authenticatorSecrets[p.key])
    throw new Error(
      `${p.email} has an authenticator that ${LOGINS_FILE} does not know. Run: npm run db:reset:demo`,
    );
  if (!factor) {
    for (const f of user.factors ?? []) await auth.must('DELETE', `/factors/${f.id}`, token);
    const made = await auth.must('POST', '/factors', token, {
      factor_type: 'totp',
      friendly_name: 'Authenticator app',
      issuer: 'AccountsKit',
    });
    factor = made.id as string;
    logins.authenticatorSecrets[p.key] = made.totp.secret;
    saveLogins(logins);
  }
  const challenge = await auth.must('POST', `/factors/${factor}/challenge`, token, {});
  const session = await auth.must('POST', `/factors/${factor}/verify`, token, {
    challenge_id: challenge.id,
    code: totp(logins.authenticatorSecrets[p.key]!),
  });
  await call(session.access_token, 'PUT', '/me/two-step', { enabled: true });
  return session.access_token;
}

const session: Record<string, string> = {};
async function people() {
  for (const p of PEOPLE) {
    session[p.key] = await signIn(p);
    await call(session[p.key]!, 'PATCH', '/me', { fullName: p.name });
  }
}

async function staff() {
  const [first, ...others] = PEOPLE.filter((p) => p.staff);
  // The first super admin comes from the command line, exactly as in a new installation.
  execFileSync(process.execPath, ['scripts/grant-super-admin.ts', first!.email], { stdio: 'pipe' });
  const root = session[first!.key]!;
  const given = await call<{ email: string; role: string }[]>(root, 'GET', '/admin/access');
  for (const p of others)
    if (!given.some((g) => g.email === p.email && g.role === p.staff))
      await call(root, 'POST', '/admin/access', {
        email: p.email,
        role: p.staff,
        reason: 'Demo account for local development',
      });
  const slug = 'demo-gst-reconciliation';
  const tools = await call<{ slug: string }[]>(root, 'GET', '/admin/tools');
  if (!tools.some((t) => t.slug === slug))
    await call(root, 'POST', '/admin/tools', {
      slug,
      name: 'Demo: GST reconciliation',
      description: 'A sample registry entry. It does not exist as a tool, and customers do not see it.',
      category: 'Accounting',
      iconKey: 'file-spreadsheet',
      version: '0.1.0',
      lifecycle: 'draft',
      visibility: 'hidden',
      companyScoped: true,
    });
}

/** The workspace with its companies and members. Returns the companies' ids by name. */
async function workspace(name: string, companies: [name: string, legalName: string][]) {
  const boss = session['owner']!;
  const mine = (await call<Me>(boss, 'GET', '/me')).workspaces.find((w) => w.name === name);
  const id = mine?.id ?? (await call<{ id: string }>(boss, 'POST', '/workspaces', { name })).id;
  const company: Record<string, string> = Object.fromEntries(
    (mine?.companies ?? []).map((c) => [c.name, c.id]),
  );
  for (const [companyName, legalName] of companies)
    company[companyName] ??= (
      await call<{ id: string }>(boss, 'POST', `/workspaces/${id}/companies`, {
        name: companyName,
        legalName,
        countryCode: 'IN',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        fyStartMonth: 4,
      })
    ).id;
  const members = await call<Member[]>(boss, 'GET', `/workspaces/${id}/members`);
  for (const p of PEOPLE) {
    const role = p.member?.[name as keyof typeof p.member];
    if (!role || members.some((m) => m.email === p.email)) continue;
    const { url } = await call<{ url: string }>(boss, 'POST', `/workspaces/${id}/invitations`, {
      email: p.email,
      role,
      companyIds: p.key === 'accountant' && company[TRADING] ? [company[TRADING]] : null,
    });
    await call(session[p.key]!, 'POST', '/invitations/accept', { token: url.split('#')[1] });
  }
  // A workspace made before a tool existed does not have it. The owner switches it on, as on the My Tools page.
  for (const t of await call<Tool[]>(boss, 'GET', `/workspaces/${id}/tools`))
    if (t.state === 'not_installed')
      await call(boss, 'PUT', `/workspaces/${id}/tools/${t.slug}/installation`, { enabled: true });
  return { id, company };
}

async function upload(who: string, ws: string, company: string | null, name: string, text: string) {
  const form = new FormData();
  form.set('file', new File([text], name));
  if (company) form.set('companyId', company);
  await call(session[who]!, 'POST', `/workspaces/${ws}/files`, form);
}

/** One real launch, and a made-up history before it. The history cannot come from the API, which always writes "now". */
async function toolUse(ws: string, companies: string[], who: string) {
  const usage = await call<Usage>(session['owner']!, 'GET', `/workspaces/${ws}/usage?days=30`);
  if (usage.total) return;
  await call(session[who]!, 'POST', `/workspaces/${ws}/tools/statement-to-tally/launch`, {
    companyId: companies[0],
  });
  await owner.query(
    `insert into ak.tool_usage_events (workspace_id, company_id, tool_id, user_id, event, created_at)
     select $1, ($2::uuid[])[1 + (d + n) % cardinality($2::uuid[])], t.id, p.id, 'launched', now() - make_interval(days => d, mins => n * 47)
     from generate_series(1, 59) d cross join generate_series(1, 4) n
     cross join (select id from ak.tools where slug = 'statement-to-tally') t
     cross join (select id from ak.profiles where email = $3) p
     where n <= case when extract(dow from now() - make_interval(days => d)) in (0, 6) then 0 else 1 + (d * 7) % 4 end`,
    [ws, companies, `${who}@${DEMO_DOMAIN}`],
  );
}

async function sampleData() {
  const group = await workspace(GROUP_WORKSPACE, [
    [TRADING, 'Demo Trading Company (sole proprietorship)'],
    [MANUFACTURING, 'Demo Manufacturing Private Limited'],
  ]);
  const services = await workspace(SERVICES_WORKSPACE, [[SERVICES, 'Demo Services and Consulting LLP']]);
  const files = (ws: string) => call<Page<FileItem>>(session['owner']!, 'GET', `/workspaces/${ws}/files`);
  const [trading, manufacturing] = [group.company[TRADING]!, group.company[MANUFACTURING]!];
  if (!(await files(group.id)).items.length) {
    await upload('owner', group.id, null, 'month-end-checklist.txt', CHECKLIST);
    await upload('accountant', group.id, trading, 'demo-trading-bank-nov-2026.csv', TRADING_STATEMENT);
    await upload(
      'businessadmin',
      group.id,
      manufacturing,
      'demo-manufacturing-bank-nov-2026.csv',
      MANUFACTURING_STATEMENT,
    );
  }
  if (!(await files(services.id)).items.length)
    await upload(
      'accountant',
      services.id,
      services.company[SERVICES]!,
      'demo-services-ledgers.csv',
      SERVICES_LEDGERS,
    );
  await toolUse(group.id, [trading, manufacturing], 'owner');
  await toolUse(services.id, [services.company[SERVICES]!], 'accountant');
  // An invitation that nobody has answered yet, for the Members page.
  const email = `auditor.invited@${DEMO_DOMAIN}`;
  const open = await call<Invitation[]>(session['owner']!, 'GET', `/workspaces/${group.id}/invitations`);
  if (!open.some((i) => i.email === email))
    await call(session['owner']!, 'POST', `/workspaces/${group.id}/invitations`, { email, role: 'auditor' });
}

try {
  await people();
  await staff();
  await sampleData();
  console.log(`Demo accounts are ready: ${PEOPLE.map((p) => p.key).join(', ')} (@${DEMO_DOMAIN}).`);
  console.log(`Their password is in ${LOGINS_FILE}, which is git-ignored.`);
  console.log('Customers sign in at http://localhost:3001 and staff at http://localhost:3002.');
  console.log('Staff also need a code: npm run demo:code -- superadmin');
} finally {
  await Promise.all([close(), owner.end()]);
}
