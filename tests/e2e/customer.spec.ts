import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Download, type FrameLocator, type Page } from '@playwright/test';
import { checkPage, emailedLink, newEmail, PASSWORD, setUp, signUp } from './support.ts';

const TOOL = 'statement-to-tally/tests';
const GOLDEN = `${TOOL}/golden-synthetic/icici-like`;
const text = async (d: Download) => readFileSync(await d.path(), 'utf8');

async function openTool(page: Page): Promise<FrameLocator> {
  await page.goto('/tools/statement-to-tally');
  const tool = page.frameLocator('iframe');
  await expect(tool.locator('#pick')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Opening the tool')).toHaveCount(0); // its scripts have run
  return tool;
}
async function save(page: Page, tool: FrameLocator, button: string): Promise<string> {
  const [file] = await Promise.all([page.waitForEvent('download'), tool.locator(button).click()]);
  return text(file);
}

test('a new customer signs up, sets up a company and exports the same Tally XML as the original tool', async ({
  page,
}) => {
  const errors: string[] = [];
  const sent: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await signUp(page, newEmail('new'));
  await setUp(page, 'Rao & Associates', 'Demo Traders');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const tool = await openTool(page);
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:3001/') && !/^(blob|data):/.test(r.url())) sent.push(r.url());
    if (r.postData()) sent.push(`${r.method()} ${r.url()}`);
  });
  await tool.locator('#file').setInputFiles(`${TOOL}/synthetic/icici-like.pdf`);
  await expect(tool.locator('#balBadge')).toContainText('Balanced', { timeout: 30_000 });
  // The same default that the original's golden test uses.
  if (!(await tool.locator('#bank').inputValue())) await tool.locator('#bank').fill('Test Bank');
  expect(await save(page, tool, '#dlLedgers')).toBe(readFileSync(`${GOLDEN}.step1.xml`, 'utf8'));
  expect(await save(page, tool, '#dlVouchers')).toBe(readFileSync(`${GOLDEN}.step2.xml`, 'utf8'));
  expect(sent, 'nothing about the statement leaves the browser').toEqual([]);
  expect(errors).toEqual([]);
  const reachesApi = await tool.locator('body').evaluate(() =>
    fetch('/api/v1/me').then(
      () => true,
      () => false,
    ),
  );
  expect(reachesApi, 'the tool cannot call the platform API').toBe(false);
});

test('scanned statements are read inside the platform', async ({ page }) => {
  test.skip(
    !process.env['CI'] && !existsSync(`${TOOL}/synthetic/scanned.pdf`),
    'run make-statements.py first',
  );
  test.slow();
  const blocked: string[] = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && blocked.push(m.text()));
  await signUp(page, newEmail('ocr'));
  await setUp(page, 'Scan Workspace', 'Scan Company');
  const tool = await openTool(page);
  await tool.locator('#file').setInputFiles(`${TOOL}/synthetic/scanned.pdf`);
  await tool.locator('#ocrGo').click({ timeout: 20_000 });
  await expect(tool.locator('#review')).toBeVisible({ timeout: 90_000 });
  await expect(tool.locator('#tb tr').first()).toBeVisible();
  expect(blocked).toEqual([]);
});

test('tool data stays separate for each company, and tool files need a ticket', async ({ page, browser }) => {
  await signUp(page, newEmail('split'));
  await setUp(page, 'Split Workspace', 'First Company');
  const first = await openTool(page);
  await first.locator('body').evaluate(() => localStorage.setItem('probe', 'first'));
  const src = await page.locator('iframe').getAttribute('src');

  const ws = (await page.evaluate(async () => (await fetch('/api/v1/me')).json())) as {
    workspaces: { id: string }[];
  };
  const id = ws.workspaces[0]!.id;
  const made = await page.evaluate(
    async (w) =>
      (
        await fetch(`/api/v1/workspaces/${w}/companies`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name: 'Second Company',
            legalName: null,
            countryCode: 'IN',
            currency: 'INR',
            timezone: 'Asia/Kolkata',
            fyStartMonth: 4,
          }),
        })
      ).status,
    id,
  );
  expect(made).toBe(201);
  await page.goto('/');
  await page.getByLabel('Company', { exact: true }).first().selectOption({ label: 'Second Company' });
  const second = await openTool(page);
  expect(await page.locator('iframe').getAttribute('src')).not.toBe(src);
  expect(await second.locator('body').evaluate(() => localStorage.getItem('probe'))).toBeNull();

  const stranger = await (await browser.newContext()).newPage();
  expect((await stranger.goto(`http://localhost:3001${src}`))?.status()).toBe(404);
});

test('password reset, sign-out and redirects work', async ({ page }) => {
  const email = newEmail('reset');
  await signUp(page, email);
  await expect(page.getByLabel('Workspace name')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/sign-in/);
  await page.goto('/documents');
  await expect(page).toHaveURL(/sign-in\?next=%2Fdocuments/);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('The email or password is not correct.')).toBeVisible();

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: /send/i }).click();
  await expect(page.getByText('If this address has an')).toBeVisible();
  await page.goto(await emailedLink(email, 'recovery'));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD + '-new');
  await page
    .getByRole('button', { name: /password/i })
    .last()
    .click();
  await expect(
    page.getByLabel('Workspace name').or(page.getByRole('button', { name: 'Sign in' })),
  ).toBeVisible();
});

test('documents are uploaded, downloaded unchanged and deleted; disguised files are refused', async ({
  page,
}) => {
  await signUp(page, newEmail('docs'));
  await setUp(page, 'Docs Workspace', 'Docs Company');
  await page.goto('/documents');
  const input = page.getByLabel('Choose a file to upload');
  const content = Buffer.from('date,amount\n2026-07-01,100.00\n');
  await input.setInputFiles({ name: 'ledger.csv', mimeType: 'text/csv', buffer: content });
  await expect(page.getByRole('cell', { name: 'ledger.csv', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Docs Company' })).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download ledger.csv' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('ledger.csv');
  expect(await text(file)).toBe(content.toString());
  await input.setInputFiles({
    name: 'fake.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('<script>'),
  });
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'fake.pdf', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete ledger.csv' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: 'No documents yet' })).toBeVisible();
});

test('an invited accountant sees the workspace but not owner controls', async ({ page, browser }) => {
  await signUp(page, newEmail('owner'));
  await setUp(page, 'Invite Workspace', 'Invite Company');
  const email = newEmail('member');
  await page.goto('/members');
  await page
    .getByRole('button', { name: /invite/i })
    .first()
    .click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption('accountant');
  await dialog.getByRole('button', { name: /invit/i }).last().click();
  const link = await dialog.getByLabel('Invitation link').inputValue();
  expect(link).toContain('/invite#');

  const member = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await member.goto(link);
  await signUp(member, email);
  await member.getByRole('button', { name: /accept|join/i }).click();
  await expect(member.getByRole('navigation', { name: 'Main' }).first()).toBeAttached();
  await member.goto('/tools');
  await expect(member.getByRole('link', { name: /^Open/ })).toBeVisible();
  await expect(member.getByRole('switch')).toHaveCount(0);
});

test('public pages fit small screens and pass the accessibility check', async ({ page }) => {
  for (const url of ['/sign-in', '/sign-up', '/forgot-password']) await checkPage(page, url);
});
for (const [part, urls] of [
  ['work', ['/', '/tools', '/documents', '/integrations']],
  ['organisation', ['/workspaces', '/companies', '/members', '/billing']],
  ['account', ['/activity', '/notifications', '/settings', '/help']],
] as const)
  test(`${part} pages fit small screens and pass the accessibility check`, async ({ page }) => {
    await signUp(page, newEmail(part));
    await setUp(
      page,
      'A workspace with quite a long name for small screens',
      'Sharma Trading Company Private Limited',
    );
    for (const url of urls) await checkPage(page, url);
  });
