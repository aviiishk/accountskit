import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, checkPage, newEmail, PASSWORD, setUp, signUp, totp } from './support.ts';

async function signIn(page: Page, email: string) {
  await page.goto(`${ADMIN}/sign-in`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
}
/** Signs up, gets the role from the command line, then turns on two-step verification on the admin screen. */
async function superAdmin(page: Page) {
  const email = newEmail('root');
  await signUp(page, email);
  await setUp(page, 'Root Workspace', 'Root Company');
  execFileSync(process.execPath, ['--env-file-if-exists=.env', 'scripts/grant-super-admin.ts', email]);
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: 'Set up two-step verification' })).toBeVisible();
  const secret = (await page.locator('code').first().textContent())!.replace(/\s/g, '');
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
}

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
  page,
  browser,
}) => {
  const other = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  const name = `Suspend ${Date.now()}`;
  await Promise.all([
    superAdmin(page),
    signUp(other, newEmail('customer')).then(() => setUp(other, name, 'Customer Company')),
  ]);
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

test('a super admin grants a staff role with a reason, then revokes it', async ({ page, browser }) => {
  const other = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  const colleague = newEmail('colleague');
  await Promise.all([
    superAdmin(page),
    signUp(other, colleague).then(() => setUp(other, 'Colleague Workspace', 'Colleague Company')),
  ]);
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

for (const urls of [
  ['/sign-in', '/', '/users', '/workspaces'],
  ['/tools', '/access'],
  ['/audit', '/jobs', '/support'],
])
  test(`admin pages ${urls.join(' ')} fit small screens and pass the accessibility check`, async ({
    page,
  }) => {
    await superAdmin(page);
    for (const url of urls) await checkPage(page, ADMIN + url);
  });
