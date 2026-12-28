import { expect, test as base, type BrowserContextOptions, type Page } from '@playwright/test';
import {
  ADMIN,
  checkPage,
  newEmail,
  PASSWORD,
  script,
  scriptSize,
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
  // A slow page, opened right after typing: writing the search into the address must not call the click off.
  await page.route(/[?&]_rsc=/, async (r) => {
    await new Promise((done) => setTimeout(done, 700));
    await r.continue();
  });
  await page.getByLabel('Search by name or workspace ID').fill(name);
  await page.getByRole('link', { name }).click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  await page.unrouteAll({ behavior: 'wait' });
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

test('a super admin goes from the overview to one workspace, makes an exception to its plan, and finds it all recorded', async ({
  root: page,
  browser,
}) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const customer = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  const email = newEmail('journey');
  const name = `Journey ${Date.now()}`;
  await signUp(customer, email);
  await setUp(customer, name, 'Journey Company');
  await customer.goto('/documents');
  await customer
    .getByLabel('Choose a file to upload')
    .setInputFiles({ name: 'private-ledger.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await expect(customer.getByRole('cell', { name: 'private-ledger.csv', exact: true })).toBeVisible();

  // Overview, then the workspace, found from anywhere.
  await page.goto(ADMIN);
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('searchbox', { name: 'Search pages, tools and companies' })).toBeFocused();
  await page.keyboard.type(name);
  await page.getByRole('menuitem', { name: `Workspaces: “${name}”` }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(`Owned by ${email}`)).toBeVisible();
  await expect(page.getByText('Their books are not visible to staff')).toBeVisible();
  await expect(page.getByText('private-ledger.csv')).toHaveCount(0);

  // One tool is withdrawn for this workspace. The customer loses it, on the page and in the API.
  const dialog = page.getByRole('dialog').filter({ visible: true });
  const row = page.getByRole('row').filter({ hasText: 'Bank Reconciliation' });
  await row.getByRole('button', { name: 'Withdraw' }).click();
  await dialog.getByRole('button', { name: 'Withdraw' }).click();
  await expect(dialog.getByLabel(/reason/i), 'not without a reason').toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel(/reason/i).fill('End-to-end check of an exception');
  await dialog.getByRole('button', { name: 'Withdraw' }).click();
  await expect(row.getByText('Not included')).toBeVisible();
  await customer.goto('/tools/bank-reconciliation');
  await expect(customer.getByRole('heading', { name: 'Not part of your plan' })).toBeVisible();
  await row.getByRole('button', { name: 'Remove exception' }).click();
  await dialog.getByLabel(/reason/i).fill('Check finished');
  await dialog.getByRole('button', { name: 'Remove exception' }).click();
  await expect(row.getByText('Included', { exact: true })).toBeVisible();
  await customer.reload();
  await expect(customer.getByRole('heading', { level: 1, name: 'Bank Reconciliation' })).toBeVisible();

  // The person, and what is recorded.
  await page.getByRole('link', { name: email }).click();
  await expect(page.getByRole('link', { name })).toBeVisible();
  await page.goto(`${ADMIN}/audit`);
  await expect(page.getByText('End-to-end check of an exception').first()).toBeVisible();

  // The work behind the pages.
  await page.goto(`${ADMIN}/jobs`);
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Status' }).getByText('Completed').click();
  await expect(page.getByRole('row').nth(1)).toContainText('Completed');
  await page.goto(`${ADMIN}/health`);
  await expect(page.getByRole('region', { name: 'Signals' }).getByRole('row').nth(1)).toBeVisible();

  // An address that names nothing.
  await page.goto(`${ADMIN}/workspaces/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByRole('link', { name: 'All workspaces' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the audit log is narrowed to a period, and the growth charts have a table', async ({ root: page }) => {
  await page.goto(`${ADMIN}/audit`);
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  expect(await scriptSize(page), 'the calendar waits until it is needed').toBeLessThan(200);
  const field = page.getByRole('button', { name: /^When:/ });
  await field.click();
  const calendar = page.getByRole('dialog', { name: 'When' });
  await expect(calendar.getByRole('grid')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(field).toBeFocused();
  await page.keyboard.press('Enter');
  await calendar.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(field).not.toHaveAccessibleName('When: Any time');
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

test('support access is asked for, approved by a second person, seen by the owner, and ended', async ({
  root: page,
  browser,
}) => {
  await page.goto(`${ADMIN}/support`);
  await expect(page.getByRole('heading', { name: 'Support access' })).toBeVisible();
  await expect(page.getByText('Loading', { exact: true })).toHaveCount(0);
  test.skip(
    !process.env['CI'] && (await page.getByRole('heading', { name: 'Switched off' }).isVisible()),
    'The API that already runs here has SUPPORT_ACCESS_ENABLED=false.',
  );
  const context = await browser.newContext({ baseURL: 'http://localhost:3001' });
  const other = await context.newPage();
  await superAdmin(other); // a second member of staff, whose own workspace is the one asked about
  await other.goto('http://localhost:3001/');
  const workspace = await other.evaluate(async () => {
    const me = (await (await fetch('/api/v1/me')).json()) as { workspaces: { id: string }[] };
    return me.workspaces[0]!.id;
  });

  await page.getByRole('button', { name: 'Request access' }).click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Workspace ID').fill('00000000-0000-4000-8000-000000000000');
  await dialog.getByLabel('Reason and ticket').fill('End-to-end check of support');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(dialog.getByText('No workspace has this ID.')).toBeVisible();
  await dialog.getByLabel('Workspace ID').fill(workspace);
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('button', { name: /^Withdraw access/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Approve access/ }), 'not one’s own').toHaveCount(0);

  await other.setViewportSize({ width: 390, height: 844 });
  await other.goto(`${ADMIN}/support`);
  const approve = other.getByRole('button', { name: /^Approve access/ }).first();
  const [button, card] = await Promise.all([
    approve.boundingBox(),
    other.getByRole('region', { name: 'Support access requests' }).boundingBox(),
  ]);
  expect(button!.x - card!.x, 'the button keeps the margin of its card').toBeGreaterThan(12);
  await approve.click();
  await expect(other.getByText('Access approved')).toBeVisible();

  await page.reload();
  await page
    .getByRole('button', { name: /^Open the documents/ })
    .first()
    .click();
  await expect(page.getByText(/^Support mode: Root Workspace/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No documents' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave support mode' }).click();
  await page
    .getByRole('button', { name: /^End access/ })
    .first()
    .click();
  await expect(page.getByText('Access ended')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Open the documents/ })).toHaveCount(0);

  await other.goto('http://localhost:3001/notifications');
  await expect(other.getByText('AccountsKit support access started')).toBeVisible();
  await other.goto('http://localhost:3001/activity');
  await expect(other.getByText('Support access documents viewed')).toBeVisible();
  await context.close();
});

for (const urls of [
  ['/sign-in', '/', '/users', '/workspaces'],
  ['/tools', '/access'],
  ['/audit', '/jobs', '/support'],
  ['/plans', '/health'],
])
  test(`admin pages ${urls.join(' ')} fit small screens and pass the accessibility check`, async ({
    root: page,
  }) => {
    for (const url of urls) await checkPage(page, ADMIN + url);
  });
