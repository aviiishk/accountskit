import { expect, test } from '@playwright/test';
import { checkPage, SITE } from './support.ts';

const PAGES = [
  '/',
  '/tools',
  '/tools/statement-to-tally',
  '/tools/invoice-to-accounting',
  '/tools/gst-reconciliation',
  '/tools/bank-reconciliation',
  '/tools/tds-assistant',
  '/tools/ledger-cleanup',
  '/tools/party-reconciliation',
  '/tools/duplicate-invoices',
  '/tools/trial-balance',
  '/tools/register-analyzer',
  '/features',
  '/security',
  '/pricing',
  '/about',
  '/contact',
  '/help',
  '/privacy',
  '/terms',
];
for (const part of [PAGES.slice(0, 3), PAGES.slice(3, 6), PAGES.slice(6, 12), PAGES.slice(12)])
  test(`website pages ${part.join(' ')} fit small screens and pass the accessibility check`, async ({
    page,
  }) => {
    for (const url of part) await checkPage(page, SITE + url);
  });

test('every link on the website leads somewhere, and nothing loads from another site', async ({
  page,
  request,
}) => {
  const outside: string[] = [];
  const errors: string[] = [];
  page.on(
    'request',
    (r) => !r.url().startsWith(SITE) && !r.url().startsWith('data:') && outside.push(r.url()),
  );
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const links = new Set<string>();
  for (const url of PAGES) {
    await page.goto(SITE + url);
    expect(await page.title(), url).toContain('AccountsKit');
    for (const a of await page.locator('a[href]').all())
      links.add((await a.evaluate((e) => (e as HTMLAnchorElement).href)).split('#')[0]!);
  }
  for (const link of links) expect((await request.get(link)).status(), link).toBe(200);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
  for (const missing of ['/nothing-here', '/tools/nothing-here'])
    expect((await request.get(SITE + missing)).status()).toBe(404);
  expect(await (await request.get(`${SITE}/sitemap.xml`)).text()).toContain('/tools/statement-to-tally');
});

test('the mobile menu opens, closes and navigates', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(SITE);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Pricing' }).click();
  await expect(page).toHaveURL(`${SITE}/pricing`);
  await expect(page.getByRole('dialog')).toBeHidden();
});
