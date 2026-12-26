import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { formatMinor } from '@accountskit/accounting';
import { asViewer, checkPage, newEmail, scriptSize, setUp, signUp } from './support.ts';
import { paymentsFile, TDS_CASES, TDS_TOTALS } from './tds-files.ts';

const HOME = '/tools/tds-assistant';

test('the TDS of a year is checked, and a viewer can only look', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await signUp(page, newEmail('tds'));
  await setUp(page, 'TDS Workspace', 'Demo Traders Pvt Ltd');
  await page.goto(`${HOME}/new`);
  await page.getByLabel('List of payments', { exact: true }).setInputFiles(paymentsFile());
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toBeVisible();
  const address = page.url();

  const payees = page.getByRole('region', { name: 'Payees' });
  const row = (text: string) => payees.getByRole('row').filter({ hasText: text });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  // Nothing counts before somebody has said what is paid for.
  await expect(row('Rao Audit LLP')).toContainText('Suggested: Professional fees');
  await page.getByRole('button', { name: 'Accept 7 suggestions' }).click();
  await dialog.getByRole('button', { name: 'Accept' }).click();
  await row('Asha Tiffin').getByRole('button').click();
  await dialog.getByLabel('What is paid for?').selectOption('none');
  await dialog.getByRole('button', { name: 'Use this' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel('Show', { exact: true }).selectOption('all');
  for (const c of TDS_CASES) {
    await expect(row(c.name)).toContainText(c.result);
    await expect(row(c.name)).toContainText(formatMinor(c.expected * 100));
  }
  for (const n of Object.values(TDS_TOTALS))
    await expect(result.getByText(formatMinor(n), { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Check them now' }).click();
  await page.getByRole('button', { name: 'I have checked them' }).click();
  await expect(page.getByText('Checked by a person.')).toBeVisible();

  const files: string[] = [];
  page.on('download', async (d) => files.push(await readFile(await d.path(), 'utf8')));
  await page.getByRole('button', { name: 'Export' }).click();
  await expect.poll(() => files.length).toBe(3);
  expect(files.some((f) => f.includes('Kaveri Transport,ABCPK2345D,Contract work'))).toBe(true);

  expect(await scriptSize(page), 'KB of script on the result').toBeLessThan(200);
  for (const url of [HOME, `${HOME}/new`, address]) await checkPage(page, url);

  await page.setViewportSize({ width: 1360, height: 860 });
  const viewer = await asViewer(page, browser);
  await viewer.goto(address);
  await expect(viewer.getByRole('heading', { level: 1, name: 'TDS 2026-27' })).toBeVisible();
  await expect(
    viewer.getByRole('button', { name: /^(export|delete|mark as finished|accept .*|i have checked.*)$/i }),
  ).toHaveCount(0);

  const stranger = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(stranger, newEmail('stranger'));
  await setUp(stranger, 'Another Workspace', 'Another Company');
  await stranger.goto(address);
  await expect(stranger.getByRole('main')).toContainText(/not found|does not exist|no access/i);
  await expect(stranger.getByText('Rao Audit LLP')).toHaveCount(0);
});
