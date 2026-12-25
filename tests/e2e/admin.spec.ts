import { expect, test as base, type BrowserContextOptions, type Page } from '@playwright/test';
import {
  ADMIN,
  checkPage,
  newEmail,
  PASSWORD,
  script,
  setUp,
  signUp,
  totp,
  turnOnTwoStep,
} from './support.ts';

async function signIn(page: Page, email: string) {
  await page.goto(`${ADMIN}/sign-in`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
}
/** Signs up, turns on two-step verification, gets the role from the command line, then signs in to the admin app. */
async function superAdmin(page: Page) {
  const email = newEmail('root');
  await signUp(page, email);
  await setUp(page, 'Root Workspace', 'Root Company');
  expect(() => script('grant-super-admin.ts', email), 'no role without a second factor').toThrow();
  const secret = await turnOnTwoStep(page);
  script('grant-super-admin.ts', email);
  await signIn(page, email);
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
}

/** One super admin for each worker: the whole sign-up takes a while, and is tested once this way anyway. */
const test = base.extend<{ root: Page }, { rootSession: BrowserContextOptions['storageState'] }>({
  rootSession: [
    async ({ browser }, use) => {
      const context = await browser.newContext({ baseURL: 'http://localhost:3001' });
      await superAdmin(await context.newPage());
      const session = await context.storageState();
      await context.close();
      await use(session);
    },
    { scope: 'worker', timeout: 90_000 },
  ],
  root: async ({ browser, rootSession }, use) => {
    const context = await browser.newContext({ storageState: rootSession });
    await use(await context.newPage());
    await context.close();
  },
});

test('a customer cannot enter the admin app', async ({ page }) => {
  const email = newEmail('plain');
  await signUp(page, email);
  await setUp(page, 'Plain Workspace', 'Plain Company');
  await signIn(page, email);
  await expect(page.getByText('This account has no platform role.')).toBeVisible();
  await page.goto(`${ADMIN}/users`);
  await expect(page).toHaveURL(/sign-in/);
});

test('a super admin suspends a workspace, which locks it at once and is recorded', async ({
  root: page,
  browser,
}) => {
  const other = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  const name = `Suspend ${Date.now()}`;
  await signUp(other, newEmail('customer'));
  await setUp(other, name, 'Customer Company');
  await page.goto(`${ADMIN}/workspaces`);
  await page.getByLabel('Search by name or workspace ID').fill(name);
  await page.getByRole('link', { name }).click();
  await page.getByRole('button', { name: 'Suspend' }).click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel(/reason/i).fill('End-to-end check of suspension');
  await dialog.getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByRole('button', { name: 'Reactivate' })).toBeVisible();
  await other.goto('/tools');
  await expect(other.getByText(/suspended/i).first()).toBeVisible();
  await expect(other.getByRole('link', { name: /^Open/ })).toHaveCount(0);
  await page.goto(`${ADMIN}/audit`);
  await expect(page.getByText('End-to-end check of suspension').first()).toBeVisible();
});

test('a super admin grants a staff role with a reason, then revokes it', async ({ root: page, browser }) => {
  const other = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  const colleague = newEmail('colleague');
  await signUp(other, colleague);
  await setUp(other, 'Colleague Workspace', 'Colleague Company');
  await turnOnTwoStep(other);
  await page.goto(`${ADMIN}/access`);
  await page.getByRole('button', { name: 'Grant a role' }).click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Email').fill(colleague);
  await dialog.getByLabel('Role').selectOption('security_reviewer');
  await dialog.getByLabel('Reason').fill('End-to-end check of a role');
  await dialog.getByRole('button', { name: 'Grant role' }).click();
  await expect(page.getByRole('cell', { name: colleague, exact: true })).toBeVisible();
  await page.getByRole('button', { name: `Revoke Security reviewer from ${colleague}` }).click();
  await dialog.getByLabel('Reason').fill('Check finished');
  await dialog.getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByRole('cell', { name: colleague, exact: true })).toHaveCount(0);
});

test('the audit log is narrowed to a period, and the growth charts have a table', async ({ root: page }) => {
  await page.goto(`${ADMIN}/audit`);
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  await page.getByRole('button', { name: 'When: Any time' }).click();
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  const asked = page.waitForRequest((r) => r.url().includes('/admin/audit') && r.url().includes('from='));
  await page.getByRole('button', { name: 'Apply' }).click();
  expect(new URL((await asked).url()).searchParams.get('to')).toBeTruthy();
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  await page.goto(ADMIN);
  await page.getByText('Show the numbers').first().click();
  await expect(
    page
      .getByRole('region', { name: /as a table/ })
      .first()
      .getByRole('row'),
  ).toHaveCount(31);
});

for (const urls of [
  ['/sign-in', '/', '/users', '/workspaces'],
  ['/tools', '/access'],
  ['/audit', '/jobs', '/support'],
])
  test(`admin pages ${urls.join(' ')} fit small screens and pass the accessibility check`, async ({
    root: page,
  }) => {
    for (const url of urls) await checkPage(page, ADMIN + url);
  });
