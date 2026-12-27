import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  GROUP_WORKSPACE,
  LOGINS_FILE,
  MANUFACTURING,
  SERVICES,
  SERVICES_WORKSPACE,
  TRADING,
  type Logins,
} from '../../scripts/demo/accounts.ts';
import { TRADING_STATEMENT } from '../../scripts/demo/samples.ts';
import { ADMIN, openTool, totp } from './support.ts';

const APP = 'http://localhost:3001';
const seeded = existsSync(LOGINS_FILE);
const logins = (seeded ? JSON.parse(readFileSync(LOGINS_FILE, 'utf8')) : {}) as Logins;
test.beforeEach(() =>
  test.skip(!process.env['CI'] && !seeded, 'There are no demo accounts. Run: npm run db:seed:demo'),
);

async function signIn(page: Page, who: string, site = APP, password = logins.password) {
  await page.goto(`${site}/sign-in`);
  await page.getByLabel('Email').fill(logins.emails[who]!);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: site === APP ? 'Sign in' : 'Continue' }).click();
}
async function signInStaff(page: Page, who: string) {
  await signIn(page, who, ADMIN);
  await page.getByLabel('6-digit code').fill(totp(logins.authenticatorSecrets[who]!));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
}
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' }).first().getByRole('link');
/** The API's own answer to this session, whatever the screen shows. */
const status = (page: Page, path: string, method = 'GET', body?: unknown) =>
  page.evaluate(
    async ([p, m, b]) =>
      (
        await fetch('/api/v1' + p, {
          method: m as string,
          ...(b ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}),
        })
      ).status,
    [path, method, body] as const,
  );
interface Space {
  id: string;
  name: string;
  companies: { id: string; name: string }[];
}
const spaces = (page: Page) =>
  page.evaluate(
    async () => ((await (await fetch('/api/v1/me')).json()) as { workspaces: Space[] }).workspaces,
  );
/** The ids that only the owner sees, for asking about them as somebody else. */
async function ownersSpaces(page: Page) {
  const context = await page.context().browser()!.newContext({ baseURL: APP });
  const owner = await context.newPage();
  await signIn(owner, 'owner');
  await expect(menu(owner).first()).toBeVisible();
  const all = await spaces(owner);
  await context.close();
  const find = (name: string) => all.find((w) => w.name === name)!;
  return { group: find(GROUP_WORKSPACE), services: find(SERVICES_WORKSPACE) };
}

const EVERYONE = ['Overview', 'My Tools', 'Documents', 'Integrations', 'Companies'];
const MANAGERS = [...EVERYONE, 'Members', 'Billing', 'Activity log', 'Workspaces', 'Settings', 'Help'];
const OTHERS = [...EVERYONE, 'Workspaces', 'Settings', 'Help'];
for (const [who, links, may] of [
  ['owner', MANAGERS, { members: 200, audit: 200, company: 409, launch: 200 }],
  ['businessadmin', MANAGERS, { members: 200, audit: 200, company: 409, launch: 200 }],
  ['accountant', OTHERS, { members: 403, audit: 403, company: 403, launch: 200 }],
  ['employee', OTHERS, { members: 403, audit: 403, company: 403, launch: 403 }],
] as const)
  test(`the demo ${who} signs in and can do what the role allows, on screen and in the API`, async ({
    page,
  }) => {
    await signIn(page, who);
    await expect(menu(page)).toHaveText([...links]);
    const space = (await spaces(page)).find((w) => w.name === GROUP_WORKSPACE)!;
    const ws = `/workspaces/${space.id}`;
    expect({
      members: await status(page, `${ws}/members`),
      audit: await status(page, `${ws}/audit`),
      // 409: allowed, but the name is taken
      company: await status(page, `${ws}/companies`, 'POST', {
        name: TRADING,
        countryCode: 'IN',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        fyStartMonth: 4,
      }),
      launch: await status(page, `${ws}/tools/statement-to-tally/launch`, 'POST', {
        companyId: space.companies.find((c) => c.name === TRADING)!.id,
      }),
    }).toEqual(may);
    expect(await status(page, '/admin/overview'), 'customers have nothing on the staff side').toBe(403);
    await page.goto('/members'); // typed by hand: the page opens, the people do not
    if (may.members === 200) await expect(page.getByText(logins.emails['employee']!).first()).toBeVisible();
    else await expect(page.getByText(logins.emails['businessadmin']!)).toHaveCount(0);

    await page.reload();
    await expect(menu(page).first(), 'the session survives a reload').toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(page).toHaveURL(/sign-in/);
    await page.goto('/documents');
    await expect(page, 'signed out means signed out').toHaveURL(/sign-in\?next=%2Fdocuments/);
  });

test('demo tenants are separate, and a limited accountant sees one company', async ({ page }) => {
  const { group, services } = await ownersSpaces(page);
  const manufacturing = group.companies.find((c) => c.name === MANUFACTURING)!.id;

  await signIn(page, 'accountant');
  await expect(menu(page).first()).toBeVisible();
  const mine = await spaces(page);
  expect(mine.map((w) => [w.name, w.companies.map((c) => c.name)])).toEqual([
    [GROUP_WORKSPACE, [TRADING]],
    [SERVICES_WORKSPACE, [SERVICES]],
  ]);
  const launch = (company: string) =>
    status(page, `/workspaces/${group.id}/tools/statement-to-tally/launch`, 'POST', { companyId: company });
  expect(await launch(manufacturing)).toBe(404);
  await page.goto('/documents');
  await expect(page.getByText('demo-trading-bank-nov-2026.csv')).toBeVisible();
  await expect(page.getByText('demo-manufacturing-bank-nov-2026.csv')).toHaveCount(0);
  await page.getByLabel('Workspace', { exact: true }).first().selectOption({ label: SERVICES_WORKSPACE });
  await expect(page.getByText('demo-services-ledgers.csv')).toBeVisible();
  await expect(page.getByText('demo-trading-bank-nov-2026.csv')).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, 'businessadmin');
  await expect(menu(page).first()).toBeVisible();
  expect((await spaces(page)).map((w) => w.name)).toEqual([GROUP_WORKSPACE]);
  for (const path of ['overview', 'files', 'members', 'audit', 'tools'])
    expect(await status(page, `/workspaces/${services.id}/${path}`), path).toBe(404);
});

test('a wrong password and a missing code do not open a demo account', async ({ page }) => {
  await signIn(page, 'owner', APP, 'not-the-password-1');
  await expect(page.getByText('The email or password is not correct.')).toBeVisible();
  await signIn(page, 'superadmin', ADMIN);
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  expect(await status(page, '/me'), 'the password alone is not enough for staff').toBe(403);
  await page.getByLabel('6-digit code').fill('000000');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText(/That code is not correct/)).toBeVisible();
  await signIn(page, 'owner', ADMIN);
  await expect(page.getByText('This account has no platform role.')).toBeVisible();
});

const STAFF = ['Overview', 'Users', 'Workspaces', 'Plans'];
const WORK = ['Tool registry', 'System health', 'Jobs'];
for (const [who, links, may] of [
  [
    'superadmin',
    [...STAFF, 'Support access', ...WORK, 'Access and roles', 'Audit log'],
    { access: 200, audit: 200, jobs: 200, suspend: 404 },
  ],
  ['admin', [...STAFF, ...WORK, 'Audit log'], { access: 403, audit: 200, jobs: 200, suspend: 404 }],
  [
    'support',
    [...STAFF, 'Support access', 'Tool registry'],
    { access: 403, audit: 403, jobs: 403, suspend: 403 },
  ],
] as const)
  test(`the demo ${who} signs in with a code and can do what the role allows`, async ({ page }) => {
    const { group } = await ownersSpaces(page);
    await signInStaff(page, who);
    await expect(menu(page)).toHaveText([...links]);
    expect({
      access: await status(page, '/admin/access'),
      audit: await status(page, '/admin/audit'),
      jobs: await status(page, '/admin/jobs'),
      // 404: allowed, but there is no such workspace
      suspend: await status(page, '/admin/workspaces/00000000-0000-4000-8000-000000000000/status', 'PUT', {
        status: 'suspended',
        reason: 'Check of a role',
      }),
    }).toEqual(may);
    expect(
      await status(page, `/workspaces/${group.id}/files`),
      'a staff role opens no customer documents',
    ).toBe(404);
  });

test('the demo bank statement balances in Statement to Tally', async ({ page }) => {
  await signIn(page, 'accountant');
  await expect(menu(page).first()).toBeVisible();
  const tool = await openTool(page);
  await tool.locator('#file').setInputFiles({
    name: 'demo-trading-bank-nov-2026.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(TRADING_STATEMENT),
  });
  await expect(tool.locator('#balBadge')).toContainText('Balanced', { timeout: 30_000 });
  await expect(tool.locator('#tb tr')).toHaveCount(10);
});
