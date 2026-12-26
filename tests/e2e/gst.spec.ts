import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { formatMinor, parseCsv } from '@accountskit/accounting';
import { counted, GST_CASES, gstr2bExcel, gstr2bJson, registerExcel, taxIn } from './gst-files.ts';
import { asViewer, checkPage, newEmail, scriptSize, setUp, signUp } from './support.ts';

const HOME = '/tools/gst-reconciliation';

test('purchases are compared with GSTR-2B, decided on and exported, and a viewer can only look', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signUp(page, newEmail('gst'));
  await setUp(page, 'GST Workspace', 'Demo Traders Pvt Ltd');
  await page.goto(`${HOME}/new`);
  const portal = page.getByLabel('GSTR-2B file');
  await portal.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('This is not a GSTR-2B file from the GST portal.')).toBeVisible();
  await portal.setInputFiles(gstr2bJson());
  await expect(page.getByLabel('Month')).toHaveValue('2026-11');
  await page.getByText('A purchase register', { exact: true }).click();
  await page.getByLabel('Purchase register', { exact: true }).setInputFiles(registerExcel());
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'November 2026' })).toBeVisible();
  const address = page.url();
  const show = page.getByLabel('Show', { exact: true });
  const has = async (...options: string[]) => {
    for (const o of options) await expect(show.locator('option', { hasText: o })).toHaveCount(1);
  };
  await has(
    `Matched (${counted('match')})`,
    `Different (${counted('different')})`,
    `Possible match (${counted('possible')})`,
    `Only in the books (${counted('books')})`,
    `Only in GSTR-2B (${counted('portal')})`,
  );
  for (const side of ['books', 'portal'] as const)
    await expect(page.getByText(formatMinor(taxIn(side)), { exact: true })).toBeVisible();

  const dialog = page.getByRole('dialog').filter({ visible: true });
  await page.getByRole('button', { name: '134', exact: true }).click();
  await dialog.getByRole('button', { name: 'Yes, the same' }).click();
  await has('Possible match (0)');
  await page.getByRole('button', { name: /132$/ }).click();
  await dialog.getByLabel('Next step').selectOption('ask_supplier');
  await dialog.getByLabel('Note').fill('Mail sent');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Mail sent' })).toContainText('Ask the supplier');

  // The Excel file of the portal says the same as the JSON file, and nothing that was decided is lost.
  await page.getByRole('link', { name: 'Change files' }).click();
  await portal.setInputFiles(gstr2bExcel());
  await expect(page.getByText('37 invoices and notes', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page).toHaveURL(address);
  await expect(page.getByText('GSTR2B_Nov.xlsx')).toBeVisible();
  await has(`Matched (${counted('match')})`, 'Possible match (0)');
  await expect(page.getByText('Mail sent')).toBeVisible();

  const files: string[] = [];
  page.on('download', async (d) => files.push(await readFile(await d.path(), 'utf8')));
  await page.getByRole('button', { name: 'Export' }).click();
  await expect.poll(() => files.length).toBe(2);
  const documents = files.find((f) => f.includes('Mail sent'))!;
  expect(parseCsv(documents).filter((r) => r.length > 5)).toHaveLength(GST_CASES.length + 1);

  await page.getByRole('button', { name: 'Mark as finished' }).click();
  await expect(page.getByRole('button', { name: 'Open again' })).toBeVisible();
  expect(await scriptSize(page), 'KB of script on the result').toBeLessThan(200);
  for (const url of [HOME, `${HOME}/new`, address]) await checkPage(page, url);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole('button', { name: /132$/ }).click();
  await expect(dialog.getByLabel('Note')).toBeDisabled();
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');

  // ---- somebody with a role that only reads
  await page.setViewportSize({ width: 1360, height: 860 });
  const viewer = await asViewer(page, browser);
  await viewer.goto(HOME);
  await expect(viewer.getByRole('link', { name: 'November 2026' })).toBeVisible();
  await expect(viewer.getByRole('link', { name: 'New comparison' })).toHaveCount(0);
  await viewer.goto(address);
  await expect(viewer.getByRole('heading', { level: 1, name: 'November 2026' })).toBeVisible();
  await expect(
    viewer.getByRole('button', { name: /^(open again|export|delete|mark as finished)$/i }),
  ).toHaveCount(0);
  await viewer.goto(`${HOME}/new`);
  await expect(viewer.getByText('your role cannot make new ones')).toBeVisible();
  await expect(viewer.getByLabel('GSTR-2B file')).toHaveCount(0);

  // ---- and somebody from another workspace
  const stranger = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(stranger, newEmail('stranger'));
  await setUp(stranger, 'Another Workspace', 'Another Company');
  await stranger.goto(address);
  await expect(stranger.getByRole('main')).toContainText(/not found|does not exist|no access/i);
  await expect(stranger.getByText('Nandi Software')).toHaveCount(0);
});
