import { expect, test, type Page } from '@playwright/test';
import { newEmail, setUp, signUp, SITE } from './support.ts';

/** How visible the faintest part marked for a scroll effect is. */
const faintest = (page: Page) =>
  page
    .locator('[data-reveal]')
    .evaluateAll((all) => Math.min(...all.map((e) => Number(getComputedStyle(e).opacity))));

test('the website shows everything after scrolling, with less motion, and without scripts', async ({
  page,
  browser,
}) => {
  await page.goto(SITE);
  const parts = await page.locator('[data-reveal]').count();
  expect(parts).toBeGreaterThan(3);
  await expect.poll(() => faintest(page), { message: 'parts further down wait' }).toBe(0);
  for (let i = 0; i < parts; i++) {
    await page.locator('[data-reveal]').nth(i).scrollIntoViewIfNeeded();
    await expect(page.locator('[data-reveal]').nth(i)).toHaveCSS('opacity', '1');
  }
  expect(await faintest(page)).toBe(1);

  for (const options of [{ reducedMotion: 'reduce' as const }, { javaScriptEnabled: false }]) {
    const context = await browser.newContext(options);
    const still = await context.newPage();
    await still.goto(SITE);
    expect(await faintest(still), JSON.stringify(options)).toBe(1);
    await expect(still.locator('.demo-item').first()).toHaveCSS('opacity', '1');
    await expect(still.getByText('Balanced, 6 of 6 rows match')).toBeVisible();
    await context.close();
  }
});

test('the hero demonstration plays once, can be repeated, and ends on the full result', async ({ page }) => {
  await page.goto(SITE);
  const again = page.getByRole('button', { name: 'Play again' });
  const end = page.getByText('Balanced, 6 of 6 rows match');
  await expect(again).toBeDisabled();
  await expect(end).toBeVisible();
  await again.click();
  await expect(end).toBeHidden();
  await expect(end).toBeVisible();
});

test('the narration box names ledgers with the tool’s own code and sends nothing', async ({ page }) => {
  const sent: string[] = [];
  await page.goto(SITE);
  page.on('request', (r) => sent.push(r.url() + (r.postData() ?? '')));
  const box = page.getByLabel('A narration from a bank statement');
  const answer = page.locator('output[for=narration]');
  await box.fill('NEFT CR-ICIC0000123-KAVERI TEXTILES PVT LTD-INV 20');
  await expect(answer).toContainText('Kaveri Textiles Pvt Ltd');
  await box.fill('TRF 88120');
  await expect(answer).toContainText('Suspense');
  expect(sent.filter((r) => /kaveri|88120/i.test(r))).toEqual([]);
});

test('search, notifications, the usage chart and phone tables work from the keyboard and on touch sizes', async ({
  page,
}) => {
  await signUp(page, newEmail('ui'));
  await setUp(page, 'Screen Workspace', 'Screen Company');

  const palette = page.getByRole('dialog', { name: 'Search and commands' });
  await page.keyboard.press('Control+k');
  await expect(palette.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('nothing like this');
  await expect(palette.getByText('Nothing matches.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await page.getByRole('button', { name: 'Search' }).click();
  await palette.getByRole('searchbox').fill('statement');
  await expect(palette.getByRole('menuitem')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/tools\/statement-to-tally/);
  await expect(page.frameLocator('iframe').locator('#pick')).toBeVisible();

  await page.goto('/');
  const use = page.getByRole('region', { name: 'Tools opened, as a table' });
  await expect(use).toBeHidden();
  await page.getByText('Show the numbers').click();
  await expect(use.getByRole('row')).toHaveCount(31);
  await expect(use.getByRole('row').nth(1)).toContainText('1');
  await page.getByText('7 days', { exact: true }).click();
  await page.getByText('Show the numbers').or(page.getByText('Hide the numbers')).first().waitFor();
  if (await page.getByText('Show the numbers').isVisible()) await page.getByText('Show the numbers').click();
  await expect(use.getByRole('row')).toHaveCount(8);

  const bell = page.getByRole('button', { name: /^Notifications/ });
  const list = page.getByRole('dialog', { name: 'Notifications' });
  await bell.click();
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await bell.click();
  await list.getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(/notifications/);
  await expect(list).toBeHidden();

  // On a phone each table row is a card, and every value keeps its column's name.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/companies');
  const row = page.getByRole('row').filter({ hasText: 'Screen Company' });
  await expect(row.getByRole('cell', { name: 'India' })).toBeVisible();
  await expect(row.getByText('Financial year')).toBeVisible();
  const [first, last] = await Promise.all([
    row.getByRole('cell').first().boundingBox(),
    row.getByRole('cell').last().boundingBox(),
  ]);
  expect(last!.y).toBeGreaterThan(first!.y + first!.height - 1);
});
