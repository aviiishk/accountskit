import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { formatMinor } from '@accountskit/accounting';
import { draw, INVOICES, WRONG_TOTAL } from './invoice-documents.ts';
import { checkPage, newEmail, scriptSize, setUp, signUp } from './support.ts';

const HOME = '/tools/invoice-to-accounting';
const status = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1 }).getByText(name)).toBeVisible();
/** Adds documents and waits until each was read. */
async function add(page: Page, docs: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.goto(HOME);
  await page.getByLabel('Choose invoices to read').setInputFiles(docs);
  await expect(page.getByRole('heading', { name: 'Files you added' })).toBeVisible({ timeout: 60_000 });
}
const open = async (page: Page, file: string) => {
  await page.getByRole('listitem').filter({ hasText: file }).getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Supplier and invoice' })).toBeVisible();
};
async function compareAll(page: Page) {
  const right = page.getByRole('button', { name: /^It is right/ });
  while (await right.count()) await right.first().click();
}
/** Clicks, and returns the text of both files that this downloads, in the order of their names. */
async function twoFiles(page: Page, button: string): Promise<[string, string]> {
  const files: { name: string; text: string }[] = [];
  page.on('download', async (d) =>
    files.push({ name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }),
  );
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect.poll(() => files.length).toBe(2);
  page.removeAllListeners('download');
  files.sort((a, b) => a.name.localeCompare(b.name));
  return [files[0]!.text, files[1]!.text];
}

test('an invoice is read, compared, approved and exported, and a viewer can only look', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const doc = INVOICES.software;
  const e = doc.expected;
  await signUp(page, newEmail('invoices'));
  await setUp(page, 'Invoice Workspace', 'Demo Traders Pvt Ltd');
  await add(page, [await draw(browser, doc), await draw(browser, INVOICES.photo)]);
  await open(page, doc.name);

  for (const [label, value] of [
    ['Supplier', e.supplierName],
    ['Supplier GSTIN', e.supplierGstin!],
    ['Invoice number', e.invoiceNumber],
    ['Invoice date', e.invoiceDate],
    ['Amount before tax', formatMinor(e.taxable)],
    ['IGST', formatMinor(e.igst)],
    ['Total', formatMinor(e.total)],
  ] as const)
    await expect(page.getByLabel(label, { exact: true })).toHaveValue(value);
  await page.getByLabel('Invoice number', { exact: true }).focus();
  await expect(page.frameLocator('iframe').locator('.mark')).toBeVisible();
  await compareAll(page);
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await status(page, 'Approved');
  const address = page.url();

  // The photo shows the same bill. It was read, needs comparing, and is recognised.
  await page.goto(HOME);
  const photo = page.getByRole('row').filter({ hasText: 'To review' }).getByRole('link');
  await photo.click();
  await expect(page.getByText('This bill is approved already')).toBeVisible();
  await expect(page.getByLabel('Total', { exact: true })).toHaveValue(formatMinor(e.total));
  const inReview = page.url();

  await page.goto(HOME);
  const [ledgers, vouchers] = await twoFiles(page, 'Export to Tally');
  expect(ledgers).toContain(`<LEDGER NAME="${e.supplierName}"`);
  expect(vouchers.match(/<VOUCHER /g)).toHaveLength(1);
  const amounts = vouchers
    .split('<ALLLEDGERENTRIES.LIST>')
    .slice(1)
    .map((entry) => Math.round(Number(/<AMOUNT>(.+?)<\/AMOUNT>/.exec(entry)![1]) * 100));
  expect(amounts.length).toBeGreaterThan(2);
  expect(amounts.reduce((a, b) => a + b, 0)).toBe(0);
  expect(amounts).toContain(e.total);
  await page.goto(address);
  await status(page, 'Exported');

  expect(await scriptSize(page), 'KB of script on the review page').toBeLessThan(200);
  for (const url of [HOME, address, inReview]) await checkPage(page, url);

  // ---- somebody with a role that only reads
  await page.setViewportSize({ width: 1360, height: 860 });
  const email = newEmail('viewer');
  await page.goto('/members');
  await page
    .getByRole('button', { name: /invite/i })
    .first()
    .click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption('viewer');
  await dialog.getByRole('button', { name: /invit/i }).last().click();
  const link = await dialog.getByLabel('Invitation link').inputValue();
  const viewer = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await viewer.goto(link);
  await expect(viewer.getByRole('button', { name: 'Accept invitation' })).toBeVisible();
  await signUp(viewer, email);
  await viewer.getByRole('button', { name: /accept|join/i }).click();
  await expect(viewer.getByRole('navigation', { name: 'Main' }).first()).toBeAttached();
  await viewer.goto(HOME);
  await expect(viewer.getByRole('link', { name: e.supplierName }).first()).toBeVisible();
  await expect(viewer.getByLabel('Choose invoices to read')).toHaveCount(0);
  await expect(viewer.getByRole('button', { name: /export|enter by hand|ledger names/i })).toHaveCount(0);
  await viewer.goto(address);
  await expect(viewer.getByLabel('Supplier', { exact: true })).toBeDisabled();
  await expect(viewer.getByRole('button', { name: /^(approve|save|delete|correct it)$/i })).toHaveCount(0);

  // ---- and somebody from another workspace
  const stranger = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(stranger, newEmail('stranger'));
  await setUp(stranger, 'Another Workspace', 'Another Company');
  await stranger.goto(address);
  await expect(stranger.getByRole('main')).toContainText(/not found|does not exist|no access/i);
  await expect(stranger.getByText(e.supplierName)).toHaveCount(0);
});

test('an invoice that does not add up cannot be approved until it is corrected', async ({
  page,
  browser,
}) => {
  await signUp(page, newEmail('total'));
  await setUp(page, 'Total Workspace', 'Demo Traders Pvt Ltd');
  await add(page, [
    await draw(browser, WRONG_TOTAL),
    { name: 'damaged.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 not really') },
  ]);
  await expect(page.getByRole('listitem').filter({ hasText: 'damaged.pdf' })).toContainText('damaged');
  await open(page, WRONG_TOTAL.name);
  await compareAll(page);
  const approve = page.getByRole('button', { name: 'Approve', exact: true });
  await expect(page.getByText(/but the total is 7,886\.00/).first()).toBeVisible();
  await expect(approve).toBeDisabled();
  await page.getByLabel('Total', { exact: true }).fill('7786');
  await approve.click();
  await status(page, 'Approved');
  await expect(page.getByRole('region', { name: 'History' })).toContainText('Total: 7,886.00 → 7,786.00');
  expect((await twoFiles(page, 'Export as CSV')).join()).toContain('7786.00');
});
