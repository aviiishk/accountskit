import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  DUPLICATES,
  PARTY_OURS,
  PARTY_THEIRS,
  REGISTER,
  SAMPLE_GSTIN,
  TRIAL,
} from '../../packages/accounting/samples/index.ts';
import { asViewer, checkPage, newEmail, scriptSize, setUp, signUp } from './support.ts';

test.setTimeout(180_000);
const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const dialog = (page: Page) => page.getByRole('dialog').filter({ visible: true });
const input = (page: Page) => page.getByRole('main').locator('input[type=file]');

async function begin(page: Page, tool: string) {
  await signUp(page, newEmail(tool));
  await setUp(page, 'Review Workspace', 'Demo Traders Pvt Ltd');
  await page.goto(`/tools/${tool}/new`);
}
/** Presses the button that saves the file's lines, and waits for the page with the result. */
async function start(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page).toHaveURL(/[0-9a-f-]{36}$/);
  await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();
}
async function exported(page: Page, count: number) {
  const files: string[] = [];
  page.on('download', async (d) => files.push(await readFile(await d.path(), 'utf8')));
  await page.getByRole('button', { name: 'Export' }).click();
  await expect.poll(() => files.length).toBe(count);
  return files;
}
/** Small screens, accessibility and script size; then a viewer, who can only look, and a stranger, who sees nothing. */
async function others(page: Page, browser: Browser, tool: string, secret: string, locked: RegExp) {
  const address = page.url();
  await page.goto(address); // on its own, without what the page before it had loaded
  await expect(page.getByText(secret).first()).toBeVisible();
  expect(await scriptSize(page), 'KB of script on the result').toBeLessThan(200);
  for (const url of [`/tools/${tool}`, `/tools/${tool}/new`, address]) await checkPage(page, url);
  await page.setViewportSize({ width: 1360, height: 860 });
  const viewer = await asViewer(page, browser);
  await viewer.goto(address);
  await expect(viewer.getByText(secret).first()).toBeVisible();
  await expect(viewer.getByRole('button', { name: /^(export|delete|mark as finished)$/i })).toHaveCount(0);
  for (const b of await viewer.getByRole('button', { name: locked }).all()) await expect(b).toBeDisabled();

  const stranger = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(stranger, newEmail('stranger'));
  await setUp(stranger, 'Another Workspace', 'Another Company');
  await stranger.goto(address);
  await expect(stranger.getByRole('main').getByRole('alert')).toContainText('This was not found');
  await expect(stranger.getByText(secret)).toHaveCount(0);
}

test('two ledgers of a party are compared, explained to the last rupee and exported', async ({
  page,
  browser,
}) => {
  await begin(page, 'party-reconciliation');
  await input(page).nth(0).setInputFiles(file('ours.csv', PARTY_OURS));
  await input(page).nth(1).setInputFiles(file('theirs.csv', PARTY_THEIRS));
  await page.getByLabel('Customer or supplier').fill('Kaveri Textiles');
  await start(page, 'Compare');
  const sum = page.getByRole('region', { name: 'From our balance to theirs' });
  await expect(sum).toContainText('2,11,900.00');
  await expect(sum).toContainText('1,28,700.00');
  await expect(sum).toContainText('all of it explained');
  await expect(page.getByText('The difference is a usual rate of TDS.')).toBeVisible();

  // One receipt of ours against two payments of theirs is only a suggestion until somebody says yes.
  await page.getByRole('button', { name: /^Decide: R-107/ }).click();
  await dialog(page).getByRole('button', { name: 'Yes, they do' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Decide: R-107/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Decide: DM\/26-27\/0371/ }).click();
  await dialog(page).getByLabel('Next step').selectOption('send');
  await dialog(page).getByLabel('Note').fill('Mailed on 2 December');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Mailed on 2 December')).toBeVisible();

  const files = (await exported(page, 2)).join('\n');
  expect(files).toContain('Mailed on 2 December');
  expect(files).toContain('128700.00');
  await others(page, browser, 'party-reconciliation', 'DM/26-27/0326', /^Select/);
});

test('suspected double invoices are decided pair by pair, and the export leaves out the doubles', async ({
  page,
  browser,
}) => {
  await begin(page, 'duplicate-invoices');
  await input(page).setInputFiles(file('purchases.csv', DUPLICATES));
  await start(page, 'Look at the pairs');
  await expect(page.getByText('1 of 5', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'One invoice, entered twice' }).click();
  await expect(page.getByText('2 of 5', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Two separate invoices' }).click();
  await expect(page.getByText('3 of 5', { exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Confirmed so far: 1 duplicate');

  const files = await exported(page, 2);
  const lines = files.map((f) => f.trim().split('\r\n').length);
  expect(lines, 'five pairs, and fourteen invoices less one, each under a head').toEqual(
    expect.arrayContaining([6, 14]),
  );
  await others(page, browser, 'duplicate-invoices', 'Annapurna Caterers', /^(One invoice|Two separate)/);
});

test('a trial balance that does not agree is explained, and its questions are answered', async ({
  page,
  browser,
}) => {
  await begin(page, 'trial-balance');
  await input(page).setInputFiles(file('trial.csv', TRIAL));
  await page.getByLabel('As of').fill('2027-03-31');
  await start(page, 'Review it');
  await expect(page.getByRole('main')).toContainText('1,16,620.00');
  await expect(page.getByRole('main')).toContainText('Half of it is the balance of Electricity.');
  await page
    .getByRole('group', { name: 'Answer for Nandi Packaging' })
    .getByRole('button', { name: /^Explained/ })
    .click();
  await page.getByLabel(/^Reason/).fill('Advance paid on 28 March');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Advance paid on 28 March')).toBeVisible();
  expect((await exported(page, 2)).join('\n')).toContain('Advance paid on 28 March');
  await others(
    page,
    browser,
    'trial-balance',
    'Nandi Packaging',
    /^(Explained|Needs a correction|Ask the client)/,
  );
});

test('a register is checked line by line, corrected and exported with every change', async ({
  page,
  browser,
}) => {
  await begin(page, 'register-analyzer');
  await input(page).setInputFiles(file('sales.csv', REGISTER));
  await page.getByLabel(/^GSTIN of/).fill(SAMPLE_GSTIN.own);
  await start(page, 'Check the lines');
  await page.getByRole('button', { name: /^Correct row 7,/ }).click();
  await dialog(page).getByLabel('Invoice total').fill('14632.00');
  await dialog(page).getByRole('button', { name: 'Save the correction' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Corrected (1)')).toBeVisible();
  await page.getByRole('button', { name: /^Correct row 6,/ }).click();
  await dialog(page).getByLabel('Reason').fill('Goods handed over in Pune');
  await dialog(page).getByRole('button', { name: 'Accept it' }).click();
  await expect(page.getByText('Accepted (1)')).toBeVisible();
  const files = await exported(page, 3);
  expect(files.join('\n')).toContain('14632.00');
  expect(files.join('\n')).toContain('Goods handed over in Pune');
  await others(
    page,
    browser,
    'register-analyzer',
    'Godavari Transport Co',
    /^(Save the correction|Accept it)/,
  );
});
