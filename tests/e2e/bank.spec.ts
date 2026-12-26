import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { formatMinor, parseCsv } from '@accountskit/accounting';
import { CLOSING, ledgerFile, NOVEMBER, statementFile } from './bank-files.ts';
import { asViewer, checkPage, newEmail, scriptSize, setUp, signUp } from './support.ts';

const HOME = '/tools/bank-reconciliation';
async function start(page: Page, month: 'october' | 'november') {
  await page.goto(`${HOME}/new`);
  await page.getByLabel('Bank statement', { exact: true }).setInputFiles(statementFile(month));
  await page.getByLabel('Bank ledger', { exact: true }).setInputFiles(ledgerFile(month));
  await page.getByLabel('Bank account', { exact: true }).fill('Example Bank');
  if (month === 'november') await expect(page.getByText('2 open entries brought along')).toBeVisible();
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible();
}

test('two months of a bank account are reconciled, and a viewer can only look', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await signUp(page, newEmail('bank'));
  await setUp(page, 'Bank Workspace', 'Demo Traders Pvt Ltd');
  await start(page, 'october');
  await start(page, 'november');
  const address = page.url();
  const show = page.getByLabel('Show', { exact: true });
  const has = async (...options: string[]) => {
    for (const o of options) await expect(show.locator('option', { hasText: o })).toHaveCount(1);
  };
  await has(
    `Matched (${NOVEMBER.match})`,
    `Possible match (${NOVEMBER.possible})`,
    `Only on the statement (${NOVEMBER.bank})`,
    `Only in the books (${NOVEMBER.books})`,
  );
  const result = page.getByRole('region', { name: 'Result' });
  for (const n of [CLOSING.november.bank, CLOSING.november.books, 0])
    await expect(result.getByText(formatMinor(n), { exact: true })).toBeVisible();

  const row = (text: string) => page.getByRole('row').filter({ hasText: text });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await row('3 INSTRUMENTS').getByRole('button').click();
  await dialog.getByRole('button', { name: 'Yes, match them' }).click();
  await has(`Matched (${NOVEMBER.match + 1})`);
  await row('NEFT DR-REFUND').getByRole('checkbox').check();
  await row('Refund to a customer').getByRole('checkbox').check();
  // One of them is booked on the wrong side: they are not the same, and the button says so.
  await expect(page.getByRole('button', { name: 'Match 2' })).toBeDisabled();
  await page.getByRole('button', { name: 'Clear' }).click();
  await row('SERVICE CHARGES').getByRole('button').click();
  await dialog.getByLabel('Next step').selectOption('enter');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(row('SERVICE CHARGES')).toContainText('Enter it in the books');

  const files: string[] = [];
  page.on('download', async (d) => files.push(await readFile(await d.path(), 'utf8')));
  await page.getByRole('button', { name: 'Export' }).click();
  await expect.poll(() => files.length).toBe(3);
  const statement = parseCsv(files.find((f) => f.includes('Calculated balance'))!);
  expect(statement.at(-1)).toEqual(['Difference without an explanation', '', '', '', '0.00']);

  expect(await scriptSize(page), 'KB of script on the result').toBeLessThan(200);
  for (const url of [HOME, `${HOME}/new`, address]) await checkPage(page, url);

  await page.setViewportSize({ width: 1360, height: 860 });
  const viewer = await asViewer(page, browser);
  await viewer.goto(address);
  await expect(viewer.getByRole('heading', { level: 1, name: 'Example Bank, November 2026' })).toBeVisible();
  await expect(viewer.getByRole('checkbox')).toHaveCount(0);
  await expect(
    viewer.getByRole('button', { name: /^(export|delete|mark as finished|accept .*)$/i }),
  ).toHaveCount(0);

  const stranger = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(stranger, newEmail('stranger'));
  await setUp(stranger, 'Another Workspace', 'Another Company');
  await stranger.goto(address);
  await expect(stranger.getByRole('main')).toContainText(/not found|does not exist|no access/i);
  await expect(stranger.getByText('SERVICE CHARGES')).toHaveCount(0);
});
