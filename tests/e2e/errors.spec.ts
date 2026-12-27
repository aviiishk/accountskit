import { createRequire } from 'node:module';
import { expect, test, type Page, type Route } from '@playwright/test';
import { ADMIN, checkPage, checkScreen, newEmail, setUp, signUp } from './support.ts';

const refuse =
  (status: number, code: string, message = 'relation "x" does not exist') =>
  (r: Route) =>
    r.fulfill({ status, json: { error: { code, message, requestId: 'req-e2e-1', details: null } } });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const notice = (page: Page) => page.getByRole('main').getByRole('alert').filter({ visible: true });
const customer = async (page: Page, who: string) => {
  await signUp(page, newEmail(who));
  await setUp(page, 'Nandi Books', 'Nandi Traders');
};

test('an address without a page says so, answers 404, and leads somewhere', async ({ page, request }) => {
  // Signed out: below the sign-in pages there is no menu, and no claim that a session has ended.
  for (const url of [
    'http://localhost:3001/sign-in/nothing',
    'http://localhost:3001/auth/nothing',
    `${ADMIN}/sign-in/x`,
  ]) {
    expect((await request.get(url)).status(), url).toBe(404);
    await page.goto(url);
    await expect(heading(page, 'No page has this address')).toBeVisible();
    expect(page.url()).toBe(url);
  }
  await page.getByRole('link', { name: 'Go to sign-in' }).click();
  await expect(page).toHaveURL(`${ADMIN}/sign-in`);
  // Everything else asks for a sign-in first, and says nothing about what exists.
  for (const path of ['/nothing-here', '/documents', '/tools/payroll']) {
    await page.goto(path);
    await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
  }

  await customer(page, 'missing');
  for (const path of ['/nothing-here', '/documents/old/letter']) {
    expect((await page.goto(path))!.status(), path).toBe(404);
    await expect(heading(page, 'No page has this address')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeAttached();
  }
  await page.getByRole('link', { name: 'Go to the overview' }).click();
  await expect(page).toHaveURL('/');
  // Records and tools that are not there: the page around them stays, with a way back to the list.
  await page.goto('/tools/bank-reconciliation/00000000-0000-4000-8000-000000000000');
  await expect(notice(page)).toContainText('This was not found');
  await page.getByRole('link', { name: 'All reconciliations' }).click();
  await expect(heading(page, 'Bank Reconciliation')).toBeVisible();
  await page.goto('/tools/payroll');
  await expect(heading(page, 'This tool cannot be opened')).toBeVisible();
  await expect(notice(page)).toContainText('This was not found');
  await checkPage(page, '/nothing-here');
});

test('a failed answer is explained without its inner words, and another try brings the page back', async ({
  page,
}) => {
  await customer(page, 'failures');
  const list = /\/api\/v1\/workspaces\/[^/]+\/files/;
  for (const [status, code, title, again] of [
    [500, 'INTERNAL', 'Something failed on our side', true],
    [429, 'RATE_LIMITED', 'Too many requests', true],
    [403, 'FORBIDDEN', 'You do not have access', false],
  ] as const) {
    await page.route(list, refuse(status, code));
    await page.goto('/documents');
    await expect(notice(page).filter({ hasText: title })).toBeVisible();
    await expect(page.getByText('req-e2e-1').first()).toBeVisible();
    await expect(page.locator('body')).not.toContainText('relation');
    await page.unroute(list);
    const retry = notice(page).getByRole('button', { name: 'Try again' });
    await expect(retry).toHaveCount(again ? 1 : 0);
    if (!again) continue;
    await retry.click();
    await expect(page.getByText('No documents yet')).toBeVisible();
  }
  // Nothing answers at all: a page of its own, and no shell with holes in it.
  await page.route(/\/api\/v1\//, refuse(503, 'API_UNAVAILABLE'));
  await page.goto('/');
  await expect(heading(page, 'AccountsKit is not available right now')).toBeVisible();
  await page.unroute(/\/api\/v1\//);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading(page, /^Hello/)).toBeVisible();
});

test('without a connection nothing typed is lost and nothing is sent twice', async ({ page, context }) => {
  await customer(page, 'offline');
  await page.goto('/companies');
  await page.getByRole('button', { name: 'Add company' }).first().click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Company name').fill('Kaveri Traders');
  let sent = 0;
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/companies') && sent++);
  await context.setOffline(true);
  await expect(page.getByText('You are offline')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add company' }).click();
  await expect(dialog.getByText('No connection. Check your internet and try again.')).toBeVisible();
  await expect(dialog.getByLabel('Company name')).toHaveValue('Kaveri Traders');
  await context.setOffline(false);
  await expect(page.getByText('Connected again')).toBeVisible();
  expect(sent, 'the page does not send it again by itself').toBe(1);
  await dialog.getByRole('button', { name: 'Add company' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Kaveri Traders' })).toHaveCount(1);
  expect(sent).toBe(2);

  // A failure on our side: the form names the ID that support will ask for, and nothing else of the answer.
  await page.getByRole('button', { name: 'Add company' }).first().click();
  await dialog.getByLabel('Company name').fill('Tungabhadra Mills');
  await page.route(/\/companies$/, (r) =>
    r.request().method() === 'POST' ? refuse(500, 'INTERNAL')(r) : r.fallback(),
  );
  await dialog.getByRole('button', { name: 'Add company' }).click();
  await expect(dialog.getByText('quote the request ID req-e2e-1')).toBeVisible();
  await expect(dialog).not.toContainText('relation');
  await expect(dialog.getByLabel('Company name')).toHaveValue('Tungabhadra Mills');
  await page.unroute(/\/companies$/);

  // The session ends while a form is open: it says so inside the form, and the form stays as it was.
  await page.route(/\/companies$/, (r) =>
    r.request().method() === 'POST'
      ? refuse(401, 'UNAUTHENTICATED', 'Sign in to continue.')(r)
      : r.fallback(),
  );
  await dialog.getByRole('button', { name: 'Add company' }).click();
  await expect(dialog.getByText('You are signed out')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Sign in' })).toHaveAttribute('target', '_blank');
  await expect(dialog.getByLabel('Company name')).toHaveValue('Tungabhadra Mills');
});

test('a form says under the field what is wrong, and stops saying it once it is put right', async ({
  page,
}) => {
  await page.goto('/sign-up');
  const email = page.getByLabel('Work email');
  const password = page.getByLabel('Password', { exact: true });
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription('Fill this in.');
  await email.fill('asha@');
  await expect(email).toHaveAccessibleDescription('Enter a full email address, such as name@firm.in.');
  await email.fill('asha@example.test');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  await checkScreen(page, 'sign-up with a message under a field');
  await page.setViewportSize({ width: 1360, height: 860 });

  await customer(page, 'forms');
  await page.goto('/companies');
  await page.getByRole('button', { name: 'Add company' }).first().click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Company name').fill('Nandi Traders');
  await dialog.getByLabel(/Legal name/).fill('Nandi Traders Pvt Ltd');
  await dialog.getByRole('button', { name: 'Add company' }).click();
  await expect(dialog.getByRole('alert')).toContainText('already exists'); // the server decides
  await expect(dialog.getByLabel(/Legal name/)).toHaveValue('Nandi Traders Pvt Ltd');
});

test('files that cannot be used say why, and a good one works right after', async ({ page }) => {
  await customer(page, 'badfiles');
  await page.goto('/tools/bank-reconciliation/new');
  const input = page.locator('main input[type=file]').first();
  const { CFB } = createRequire(import.meta.url)('../../statement-to-tally/lib/xlsx.full.min.js');
  const box = CFB.utils.cfb_new();
  CFB.utils.cfb_add(
    box,
    '/EncryptionInfo',
    Buffer.from([4, 0, 4, 0, 64, 0, 0, 0, ...Buffer.from('<encryption/>')]),
  );
  CFB.utils.cfb_add(box, '/EncryptedPackage', Buffer.alloc(64));
  const file = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/octet-stream', buffer });
  for (const [bad, words] of [
    [file('empty.csv', Buffer.alloc(0)), 'This file is empty.'],
    [
      file('damaged.xlsx', Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(3000, 0x47)])),
      'This file is damaged',
    ],
    [
      file('locked.xlsx', Buffer.from(CFB.write(box, { type: 'buffer' }))),
      'This spreadsheet has a password.',
    ],
    [file('notes.docx', Buffer.from('PK notes')), 'This kind of file cannot be read here.'],
    [file('large.csv', Buffer.alloc(11 * 1024 * 1024, 0x61)), 'files can be up to 10 MB'],
  ] as const) {
    await input.setInputFiles(bad);
    await expect(notice(page).filter({ hasText: words }), bad.name).toBeVisible();
  }
  await input.setInputFiles(
    file(
      'good.csv',
      Buffer.from('Date,Narration,Debit,Credit,Balance\n01/11/2026,NEFT Kaveri,,500.00,500.00\n'),
    ),
  );
  await expect(page.getByText('good.csv')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});
