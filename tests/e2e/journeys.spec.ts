import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { DUPLICATES } from '../../packages/accounting/samples/index.ts';
import { emailedLink, newEmail, PASSWORD, setUp, signUp } from './support.ts';

/* A working day from beginning to end, each by one person after the other. The other files look at single parts. */
test.setTimeout(150_000);
const dialog = (page: Page) => page.getByRole('dialog').filter({ visible: true });
const main = (page: Page) => page.getByRole('main');
const choose = (page: Page, what: 'Workspace' | 'Company') =>
  page.getByLabel(what, { exact: true }).filter({ visible: true }).first();
const status = (page: Page, method: string, path: string, body?: unknown) =>
  page.evaluate(
    async ([m, p, b]) =>
      (
        await fetch(`/api/v1${p}`, {
          method: m,
          ...(b ? { headers: { 'content-type': 'application/json' }, body: b } : {}),
        })
      ).status,
    [method, path, body === undefined ? '' : JSON.stringify(body)] as const,
  );
async function signIn(page: Page, email: string) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Hello/ })).toBeVisible();
}

test('customer: from signing in to a checked export, and out again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const email = newEmail('journey');
  await signUp(page, email);
  await setUp(page, 'Journey One', 'First Books');

  // A second workspace and a second company, so that choosing them means something.
  await page.goto('/workspaces');
  await page.getByRole('button', { name: 'New workspace' }).click();
  await dialog(page).getByLabel('Workspace name').fill('Journey Two');
  await dialog(page).getByRole('button', { name: 'Create workspace' }).click();
  await expect(choose(page, 'Workspace').locator('option:checked')).toHaveText('Journey Two');
  await page.goto('/companies');
  await expect(page.getByText('First Books'), 'the other workspace’s company is not here').toHaveCount(0);
  for (const [name, gstin] of [
    ['Second Books', ''],
    ['Third Books', '27AAPFU0939F1ZV'],
  ] as const) {
    await page.getByRole('button', { name: 'Add company' }).first().click();
    await dialog(page).getByLabel('Company name').fill(name);
    if (gstin) {
      await dialog(page)
        .getByLabel(/^GSTIN/)
        .fill('27AAPFU0939F1ZW');
      await dialog(page).getByRole('button', { name: 'Add company' }).click();
      await expect(dialog(page).getByText('This is not a valid GSTIN.')).toBeVisible();
      await expect(dialog(page).getByLabel('Company name'), 'nothing typed is lost').toHaveValue(name);
      await dialog(page)
        .getByLabel(/^GSTIN/)
        .fill(gstin.toLowerCase());
    }
    await dialog(page).getByRole('button', { name: 'Add company' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(main(page).getByText(name)).toBeVisible();
  }
  await expect(main(page).getByText('GSTIN 27AAPFU0939F1ZV')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/sign-in/);

  await signIn(page, email);
  await choose(page, 'Workspace').selectOption({ label: 'Journey One' });
  await expect(choose(page, 'Company').locator('option:checked')).toHaveText('First Books');
  await choose(page, 'Workspace').selectOption({ label: 'Journey Two' });
  await choose(page, 'Company').selectOption({ label: 'Third Books' });

  await page.getByRole('link', { name: 'My Tools' }).first().click();
  await page.getByRole('searchbox').fill('entered twice');
  await page.getByRole('link', { name: 'Open tool Duplicate Invoice Detector' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Duplicate Invoice Detector' })).toBeVisible();
  await page.goto('/tools/duplicate-invoices/new');
  await main(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'purchases.csv', mimeType: 'text/csv', buffer: Buffer.from(DUPLICATES) });
  await page.getByRole('button', { name: 'Look at the pairs', exact: true }).click();
  await expect(page).toHaveURL(/[0-9a-f-]{36}$/);
  const result = page.url();
  for (let n = 1; n <= 5; n++) {
    await expect(page.getByText(`${n} of 5`, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'One invoice, entered twice' }).click();
  }
  const files: Record<string, string> = {};
  page.on('download', async (d) => (files[d.suggestedFilename()] = await readFile(await d.path(), 'utf8')));
  await page.getByRole('button', { name: 'Export' }).click();
  await expect.poll(() => Object.keys(files).length).toBe(2);
  const before = DUPLICATES.trim().split(/\r?\n/).length - 2; // a title and a head stand above the invoices
  const rows = Object.values(files).map((f) => f.trim().split('\r\n').length - 1);
  expect(rows, 'five pairs, and the register without the five doubles').toEqual(
    expect.arrayContaining([5, before - 5]),
  );

  // The dashboard knows about it, for this company and not for the other.
  await page.goto('/');
  await expect(main(page).getByText('Duplicate Invoice Detector').first()).toBeVisible();
  await choose(page, 'Company').selectOption({ label: 'Second Books' });
  await page.goto('/tools/duplicate-invoices');
  await expect(main(page).getByText('purchases.csv')).toHaveCount(0);
  await page.goto(result);
  await expect(main(page).getByRole('alert'), 'a link into the other company').toContainText('not found');
  await expect(main(page).getByText('Annapurna Caterers')).toHaveCount(0);
  errors.splice(0, errors.length, ...errors.filter((e) => !/40[04]/.test(e))); // the wrong GSTIN, and the result that is not here

  await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goBack();
  await expect(page.getByLabel('Password', { exact: true }), 'going back shows nothing').toBeVisible();
  await expect(page.getByText('Third Books')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('team: invited, invited again, given another role, and removed', async ({ page, browser }) => {
  await signUp(page, newEmail('boss'));
  await setUp(page, 'Team Workspace', 'Team Company');
  const email = newEmail('staff');
  await page.goto('/members');
  await page.getByRole('button', { name: 'Invite someone' }).click();
  await dialog(page).getByLabel('Email').fill(email);
  await dialog(page).getByLabel('Role').selectOption('accountant');
  await dialog(page).getByRole('button', { name: 'Create invitation' }).click();
  const first = await dialog(page).getByLabel('Invitation link').inputValue();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('cell', { name: email, exact: true })).toBeVisible();

  await page.getByRole('button', { name: `Send the invitation for ${email} again` }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Invitation sent' })).toBeVisible();
  const second = await dialog(page).getByLabel('Invitation link').inputValue();
  expect(second).not.toBe(first);
  expect(await emailedLink(email, '/invite#')).toBe(second);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('cell', { name: email, exact: true }), 'still one invitation').toHaveCount(1);

  const staff = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(staff, email);
  await setUp(staff, 'Own Workspace', 'Own Company');
  await staff.goto(first);
  await staff.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(staff.getByRole('heading', { name: 'This invitation cannot be used' })).toBeVisible();
  await staff.goto(second);
  await staff.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(choose(staff, 'Workspace').locator('option:checked')).toHaveText('Team Workspace');
  const ws = await staff.evaluate(() => localStorage.getItem('ak.workspace'));

  // What an accountant may do, and what not. The server says the same as the screen.
  await staff.goto('/documents');
  await expect(staff.getByRole('button', { name: 'Upload' })).toBeVisible();
  const menu = staff.getByRole('navigation', { name: 'Main' }).first();
  for (const closed of ['Members', 'Billing', 'Activity log'])
    await expect(menu.getByRole('link', { name: closed })).toHaveCount(0);
  await staff.goto('/members');
  await expect(main(staff).getByRole('alert')).toContainText('You do not have access');
  expect(await status(staff, 'GET', `/workspaces/${ws}/members`)).toBe(403);
  expect(
    await status(staff, 'POST', `/workspaces/${ws}/invitations`, { email: 'x@example.test', role: 'viewer' }),
  ).toBe(403);

  // The owner hears about it, and changes the role.
  await page.goto('/notifications');
  await expect(main(page).getByRole('button', { name: 'Mark as read' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Notifications, 1 unread' }).click();
  await page
    .getByRole('dialog', { name: 'Notifications' })
    .getByText(`${email} joined your workspace.`)
    .click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible(); // opened is read
  await page.getByRole('button', { name: `Change access for ${email}` }).click();
  await dialog(page).getByLabel('Role').selectOption('auditor');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: new RegExp(email) })).toContainText('Auditor');

  await staff.goto('/documents');
  await expect(staff.getByRole('heading', { level: 1, name: 'Documents' })).toBeVisible();
  await expect(staff.getByRole('button', { name: 'Upload' })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Activity log' })).toBeVisible();
  expect(await status(staff, 'GET', `/workspaces/${ws}/members`)).toBe(200);
  const mine = (await staff.evaluate(async () => (await fetch('/api/v1/me')).json())) as {
    workspaces: { id: string }[];
  };
  expect(mine.workspaces.map((w) => w.id)).toContain(ws);

  await page.getByRole('button', { name: `Remove ${email}` }).click();
  await dialog(page).getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('row', { name: new RegExp(email) })).toHaveCount(0);
  expect(await status(staff, 'GET', `/workspaces/${ws}/overview`)).toBe(404);
  await staff.goto('/');
  await expect(choose(staff, 'Workspace').locator('option:checked')).toHaveText('Own Workspace');
});

test('one account on two devices: a company is archived and restored, and signing out everywhere ends both', async ({
  page,
  browser,
}) => {
  const email = newEmail('devices');
  await signUp(page, email);
  await setUp(page, 'Device Workspace', 'Device Company');
  await page.goto('/workspaces');
  await page.getByRole('button', { name: 'Rename' }).click();
  await dialog(page).getByLabel('Workspace name').fill('Renamed Workspace');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(choose(page, 'Workspace').locator('option:checked')).toHaveText('Renamed Workspace');

  await page.goto('/companies');
  await page.getByRole('button', { name: /^Archive/ }).click();
  await dialog(page).getByRole('button', { name: 'Archive' }).click();
  await expect(main(page).getByText('Archived')).toBeVisible();
  const context = await browser.newContext({ baseURL: 'http://localhost:3001' });
  const other = await context.newPage();
  await signIn(other, email);
  await other.goto('/tools/bank-reconciliation');
  await expect(main(other).getByRole('link', { name: /^New/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Restore/ }).click();
  await dialog(page).getByRole('button', { name: 'Restore' }).click();
  await expect(main(page).getByText('Archived')).toHaveCount(0);
  await other.reload();
  await expect(main(other).getByRole('link', { name: /^New/ }).first()).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out everywhere' }).click();
  await dialog(page).getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  // The other device keeps its short token for up to ten minutes. Without it, it cannot get another.
  const short = (await context.cookies()).find((c) => c.name.endsWith('_at') || c.name.endsWith('-at'))!;
  await context.clearCookies({ name: short.name });
  await other.reload();
  await expect(other).toHaveURL(/\/sign-in/);
});

test('search: one request for what was typed, kept in the address, and reached from anywhere', async ({
  page,
}) => {
  await signUp(page, newEmail('search'));
  await setUp(page, 'Search Workspace', 'Search Company');
  await page.goto('/documents');
  for (const name of ['march-ledger.csv', 'april-ledger.csv']) {
    await page
      .getByLabel('Choose a file to upload')
      .setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
    await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
  }
  const asked: string[] = [];
  page.on('request', (r) => /\/files\?.*q=/.test(r.url()) && asked.push(r.url()));
  await page.getByRole('searchbox').pressSequentially('march', { delay: 40 });
  await expect(page.getByRole('cell', { name: 'april-ledger.csv', exact: true })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'march-ledger.csv', exact: true })).toBeVisible();
  expect(asked, 'five letters, one question').toHaveLength(1);
  await expect(page).toHaveURL(/\/documents\?q=march$/);
  await page.reload();
  await expect(page.getByRole('searchbox')).toHaveValue('march');
  await expect(page.getByRole('cell', { name: 'april-ledger.csv', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('cell', { name: 'april-ledger.csv', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/documents$/);

  // From another page, and again while the list is open.
  await page.goto('/');
  for (const word of ['april', 'march']) {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('searchbox', { name: 'Search pages, tools and companies' })).toBeFocused();
    await page.keyboard.type(word);
    await page.getByRole('menuitem', { name: `Documents: “${word}”` }).click();
    await expect(page).toHaveURL(new RegExp(`/documents\\?q=${word}$`));
    await expect(page.getByRole('dialog', { name: 'Search and commands' })).toHaveCount(0);
    await expect(page.getByRole('searchbox')).toHaveValue(word);
    await expect(page.getByRole('row')).toHaveCount(2); // the head and the one that was looked for
  }

  // A document that cannot be read: said on the page, which stays where it is.
  await page.route(/\/content\?/, (r) =>
    r.fulfill({
      status: 500,
      json: { error: { code: 'INTERNAL', message: 'Something went wrong.', requestId: '1', details: null } },
    }),
  );
  await page.getByRole('button', { name: 'Download march-ledger.csv' }).click();
  await expect(main(page).getByRole('alert')).toContainText('march-ledger.csv was not downloaded.');
  await expect(page.getByRole('heading', { level: 1, name: 'Documents' })).toBeVisible();
});
