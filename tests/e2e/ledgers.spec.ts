import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { LEDGER_CASES, ledgerList } from './ledger-files.ts';
import { asViewer, checkPage, newEmail, scriptSize, setUp, signUp } from './support.ts';

const HOME = '/tools/ledger-cleanup';

test('a list of ledgers is checked and planned, and a viewer can only look', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await signUp(page, newEmail('ledgers'));
  await setUp(page, 'Ledger Workspace', 'Demo Traders Pvt Ltd');
  await page.goto(`${HOME}/new`);
  await page.locator('input[type=file]').setInputFiles(ledgerList());
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible();
  const address = page.url();

  const row = (name: string) =>
    page.getByRole('row').filter({ has: page.getByRole('button', { name, exact: true }) });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  for (const c of LEDGER_CASES)
    if (c.finds) await expect(row(c.name)).toContainText(c.finds);
    else await expect(row(c.name)).toHaveCount(0);
  await page.getByRole('button', { name: 'Accept 2 clear cases' }).click();
  await dialog.getByRole('button', { name: 'Accept' }).click();
  await expect(
    page.getByLabel('Show', { exact: true }).locator('option', { hasText: 'To check (6)' }),
  ).toHaveCount(1);
  await row('Suspense').getByRole('button').click();
  await dialog.getByLabel('What to do').selectOption('delete');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(row('Suspense')).toContainText('Not possible');

  const files: string[] = [];
  page.on('download', async (d) => files.push(await readFile(await d.path(), 'utf8')));
  await page.getByRole('button', { name: 'Export' }).click();
  await expect.poll(() => files.length).toBe(3);
  const plan = files
    .find((f) => f.includes('What to do'))!
    .trim()
    .split('\r\n');
  expect(plan.slice(1).map((l) => l.split(',')[0])).toEqual(['Rename', 'Merge']);

  expect(await scriptSize(page), 'KB of script on the result').toBeLessThan(200);
  for (const url of [HOME, `${HOME}/new`, address]) await checkPage(page, url);

  await page.setViewportSize({ width: 1360, height: 860 });
  const viewer = await asViewer(page, browser);
  await viewer.goto(address);
  await expect(
    viewer.getByRole('heading', { level: 1, name: 'Ledgers of Demo Traders Pvt Ltd' }),
  ).toBeVisible();
  await expect(
    viewer.getByRole('button', { name: /^(export|delete|mark as finished|accept .*)$/i }),
  ).toHaveCount(0);
  await viewer.getByRole('button', { name: 'Suspense', exact: true }).click();
  await expect(viewer.getByLabel('What to do')).toBeDisabled();

  const stranger = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await signUp(stranger, newEmail('stranger'));
  await setUp(stranger, 'Another Workspace', 'Another Company');
  await stranger.goto(address);
  await expect(stranger.getByRole('main')).toContainText(/not found|does not exist|no access/i);
  await expect(stranger.getByText('Maruthi Stores')).toHaveCount(0);
});
