import { expect, test, type Page } from '@playwright/test';
import { newEmail, openTool, scriptSize, setUp, signUp, SITE } from './support.ts';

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
  await page.keyboard.type('~');
  await expect(palette.getByText('Nothing matches.')).toBeVisible();
  // Words that name no page or tool can still be looked for in the lists.
  await page.keyboard.type(' like this');
  await expect(palette.getByRole('menuitem')).toHaveText([/^Documents/, /^Members/, /^Companies/]);
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await page.getByRole('button', { name: 'Search' }).click();
  await palette.getByRole('searchbox').fill('statement');
  await expect(palette.getByRole('menuitem')).toHaveCount(4); // the tool, and the three lists
  await expect(palette.getByRole('menuitem').first()).toContainText('Statement to Tally');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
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
  for (const width of [390, 1360]) {
    await page.setViewportSize({ width, height: 860 });
    await bell.click();
    await expect(list).toBeVisible();
    await expect(async () => {
      const [button, panel] = await Promise.all([bell.boundingBox(), list.boundingBox()]);
      expect(panel!.y, 'the panel opens below the bell').toBeGreaterThan(button!.y + button!.height / 2);
      expect(width - panel!.x - panel!.width, 'and at the right side').toBeLessThan(40);
      expect(panel!.x).toBeGreaterThanOrEqual(0);
    }).toPass({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
  }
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

test('the menu folds, table heads stay in sight, and Statement to Tally has one place that scrolls', async ({
  page,
}) => {
  await signUp(page, newEmail('layout'));
  await setUp(page, 'Layout Workspace', 'Layout Company');
  const menu = page.getByRole('navigation', { name: 'Main' }).first();
  const width = async () => Math.round((await menu.boundingBox())!.width);
  const open = await width();
  await page.getByRole('button', { name: 'Collapse menu' }).click();
  await expect.poll(width, 'the folded menu is narrow').toBeLessThan(open / 2);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand menu' })).toBeVisible(); // it stays as it was left
  await expect.poll(width).toBeLessThan(open / 2);
  await menu.getByRole('link', { name: 'Companies' }).focus(); // still named without its text
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/companies/);
  await page.getByRole('button', { name: 'Expand menu' }).click();
  await expect.poll(width).toBe(open);

  // The head of a table stands under the top bar, not on it and not away with the rows.
  await page.goto('/activity');
  await page.addStyleTag({ content: 'main { padding-bottom: 1200px !important }' }); // a new log is short
  const head = page.getByRole('columnheader', { name: 'Event' });
  await expect(head).toBeVisible();
  const bar = (await page.getByRole('banner').first().boundingBox())!;
  await page.mouse.move(800, 300);
  await page.mouse.wheel(0, 140);
  await expect.poll(async () => Math.abs((await head.boundingBox())!.y - bar.y - bar.height)).toBeLessThan(2);

  // The tool: on a desk the rows scroll, on a phone the export opens over them.
  await page.setViewportSize({ width: 1360, height: 860 });
  const tool = await openTool(page);
  await tool.locator('#file').setInputFiles('statement-to-tally/tests/synthetic/icici-like.pdf');
  await expect(tool.locator('#balBadge')).toContainText('Balanced', { timeout: 30_000 });
  await expect(tool.locator('#dlLedgers')).toBeVisible();
  const still = () =>
    Promise.all([
      page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
      tool.locator('html').evaluate((e) => e.scrollHeight - innerHeight),
      tool.locator('html').evaluate((e) => e.scrollWidth - innerWidth),
    ]);
  expect(
    (await still()).every((n) => n <= 0),
    'neither the page nor the frame scrolls',
  ).toBe(true);
  // A long statement: small turns of the wheel are small steps, and the rows are there after a click in one of them.
  await tool.getByRole('button', { name: 'New statement' }).click();
  await tool.locator('#file').setInputFiles('statement-to-tally/tests/synthetic/perf-60-pages.pdf');
  await expect(tool.locator('#balBadge')).toContainText('3000 of 3000', { timeout: 30_000 });
  const rows = tool.locator('#tablebox');
  const top = () => rows.evaluate((e) => Math.round(e.scrollTop));
  await tool.locator('#tb .pick').nth(2).check();
  await rows.hover();
  // The rows never move further than the wheel was turned. They may lag: a turn that a test sends into a frame of another
  // address is sometimes late or lost, unlike a turn of a real wheel. test-ui.js checks each single turn, without a frame.
  let turns = 0;
  for (let at = 0; at < 3000;) {
    await page.mouse.wheel(0, 100);
    turns++;
    await expect
      .poll(top, { timeout: 2000 })
      .not.toBe(at)
      .catch(() => {});
    const now = await top();
    expect(now, `after ${turns} turns, from ${at}`).toBeGreaterThanOrEqual(at);
    expect(now, `after ${turns} turns, from ${at}`).toBeLessThanOrEqual(turns * 100);
    expect(turns, 'most turns arrive').toBeLessThan(45);
    at = now;
  }
  await expect(tool.locator('#tb tr[aria-rowindex="74"]')).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(tool.locator('#side')).toBeHidden();
  expect(
    (await still()).every((n) => n <= 0),
    'nor on a phone',
  ).toBe(true);
  await tool.getByRole('button', { name: 'Export to Tally' }).click();
  await expect(tool.getByRole('tab', { name: 'Export' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(tool.locator('#side')).toBeHidden();
  await expect(tool.getByRole('button', { name: 'Export to Tally' })).toBeFocused();
});

/** Drags made-up files over the page, or lets go of them. Says whether the page kept the browser from opening them. */
const drag = (page: Page, type: 'dragover' | 'drop', names: string[]) =>
  page.evaluate(
    ([type, names]) => {
      const files = new DataTransfer();
      for (const n of names) files.items.add(new File(['date,amount\n2026-11-01,10'], n));
      const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: files });
      document.querySelector('h1')!.dispatchEvent(event);
      return event.defaultPrevented;
    },
    [type, names] as const,
  );

test('files can be dropped on Documents, one at a time, and a stray drop never leaves the page', async ({
  page,
}) => {
  await signUp(page, newEmail('drop'));
  await setUp(page, 'Drop Workspace', 'Drop Company');
  await page.goto('/documents');
  await expect(page.getByRole('heading', { name: 'No documents yet' })).toBeVisible();
  const invitation = page.getByText('Drop the file to upload it');
  await drag(page, 'dragover', ['one.csv']);
  await expect(invitation).toBeInViewport();
  await expect(page.getByText('Filed under Drop Company', { exact: true })).toBeVisible();
  expect(await drag(page, 'drop', ['one.csv', 'two.csv'])).toBe(true);
  await expect(invitation).toBeHidden();
  await expect(page.getByText('Drop one file at a time. Nothing was uploaded.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'one.csv', exact: true })).toHaveCount(0);
  await drag(page, 'drop', ['one.csv']);
  await expect(page.getByRole('cell', { name: 'one.csv', exact: true })).toBeVisible();

  await page.goto('/companies');
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  expect(await drag(page, 'dragover', ['one.csv'])).toBe(true);
  expect(await drag(page, 'drop', ['one.csv'])).toBe(true);
  await expect(invitation).toHaveCount(0);
});

test('the marker slides between choices, and heavy code waits until it is needed', async ({ page }) => {
  await signUp(page, newEmail('light'));
  await setUp(page, 'Light Workspace', 'Light Company');
  await page.goto('/tools/statement-to-tally'); // so that the chart has something to draw
  await expect(page.frameLocator('iframe').locator('#pick')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 320 }); // the chart is then far below the screen
  await page.goto('/');
  await expect(page.getByText('Show the numbers')).toBeVisible();
  const chart = page.locator('.recharts-surface').first();
  await expect(chart).toHaveCount(0);
  expect(await scriptSize(page), 'the first screen on a phone, without the chart').toBeLessThan(200);
  await page.getByText('Show the numbers').scrollIntoViewIfNeeded();
  await expect(chart).toBeVisible();

  await page.setViewportSize({ width: 1360, height: 860 });
  const period = page.getByRole('radiogroup', { name: 'Period' });
  // Chosen and looked at in one step, because the marker needs only a quarter of a second.
  const slides = (name: string) =>
    period.getByText(name, { exact: true }).evaluate(async (e) => {
      (e as HTMLElement).click();
      await new Promise(requestAnimationFrame);
      return e.closest('label')!.querySelector('span[aria-hidden]')!.getAnimations().length;
    });
  expect(await slides('7 days')).toBe(1);
  await expect(page.getByRole('radio', { name: '7 days' })).toBeChecked();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await slides('13 weeks')).toBe(0);

  await page.goto('/tools');
  await expect(page.getByRole('heading', { name: 'Statement to Tally' })).toBeVisible();
  expect(await scriptSize(page), 'a page without a chart').toBeLessThan(200);
});

test('the website loads scroll animation only on the home page of a wide screen', async ({ page }) => {
  await page.goto(`${SITE}/pricing`);
  await page.waitForLoadState('networkidle');
  const plain = await scriptSize(page);
  expect(plain).toBeLessThan(185);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SITE);
  await page.waitForLoadState('networkidle');
  expect(await scriptSize(page), 'the home page on a phone').toBeLessThan(185);
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.waitForLoadState('networkidle');
  const picture = page.locator('[data-settle]').first();
  await expect(picture, 'it starts when the window becomes wide').toHaveCSS('transform', /^matrix3d\(/);
});

test('a form that is sent before the page is ready keeps what was typed', async ({ page }) => {
  let ready = () => {};
  const scripts = new Promise<void>((resolve) => (ready = resolve));
  await page.route('**/*.js', async (route) => {
    await scripts;
    await route.continue();
  });
  const sent: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && sent.push(r.url()));
  await page.goto('/sign-in', { waitUntil: 'commit' });
  const password = page.getByLabel('Password', { exact: true });
  const button = page.getByRole('button', { name: 'Sign in' });
  await page.getByLabel('Email').fill('someone@example.com');
  await password.fill('typed-early');
  await password.press('Enter');
  await expect(button).toBeDisabled();
  ready();
  await expect(button).toBeEnabled();
  await expect(page.getByLabel('Email')).toHaveValue('someone@example.com');
  await expect(password).toHaveValue('typed-early');
  expect(sent, 'the browser did not send the form by itself').toEqual([]);
});
