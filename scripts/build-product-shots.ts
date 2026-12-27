/** Takes the website's product pictures from the running app, in the demo workspace. Run: node scripts/build-product-shots.ts [name,…] */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

const out = 'apps/website/public/shots';
const only = process.argv[2]?.split(',');
mkdirSync(out, { recursive: true });
const demo = JSON.parse(readFileSync('.local-files/demo/accounts.json', 'utf8')) as {
  emails: { owner: string };
  password: string;
};
// The scale is the browser's own: the emulated one draws a frame from another origin at the wrong size.
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--force-device-scale-factor=1.5', '--window-size=1440,1000'],
});
const context = await browser.newContext({
  baseURL: 'http://localhost:3001',
  viewport: null,
  reducedMotion: 'reduce',
});
const page = await context.newPage();
await page.goto('/sign-in');
await page.getByLabel('Email').fill(demo.emails.owner);
await page.getByLabel('Password', { exact: true }).fill(demo.password);
await page.getByRole('button', { name: 'Sign in' }).click();
await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeAttached({ timeout: 30_000 });

/** Opens the newest result that the tool has. */
const open = async (tool: string) => {
  await page.goto(`/tools/${tool}`);
  await page.locator(`main a[href^="/tools/${tool}/"]:not([href$="/new"])`).first().click();
  await page.waitForURL(`**/tools/${tool}/*`);
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
};
const SHOTS: Record<string, (p: Page) => Promise<unknown>> = {
  overview: async (p) => {
    await p.goto('/');
    await p.evaluate(() => scrollTo(0, 9999)); // the chart loads when it comes into view
    await expect(p.getByRole('figure', { name: 'Tools opened' }).locator('path').first()).toBeAttached();
  },
  'statement-to-tally': async (p) => {
    await p.goto('/tools/statement-to-tally');
    const tool = p.frameLocator('iframe');
    await expect(tool.locator('#pick')).toBeVisible({ timeout: 20_000 });
    await expect(p.getByText('Opening the tool')).toHaveCount(0);
    await tool.locator('#file').setInputFiles('statement-to-tally/tests/synthetic/hdfc.pdf');
    await expect(tool.locator('#balBadge')).toContainText('Balanced', { timeout: 30_000 });
  },
  'invoice-to-accounting': async (p) => {
    await open('invoice-to-accounting');
    await expect(p.getByText('Opening the document')).toHaveCount(0, { timeout: 30_000 });
  },
  'gst-reconciliation': () => open('gst-reconciliation'),
  'bank-reconciliation': () => open('bank-reconciliation'),
  'tds-assistant': async (p) => {
    // The kinds are accepted in this window only. The saved record stays as it is; the page calculates as always.
    await p.route('**/workpapers/*', (r) =>
      r.request().method() === 'PATCH'
        ? r.fulfill({
            json: { version: 2 },
            headers: {
              'access-control-allow-origin': 'http://localhost:3001',
              'access-control-allow-credentials': 'true',
            },
          })
        : r.fallback(),
    );
    await open('tds-assistant');
    await p.getByRole('button', { name: /^Accept/ }).click();
    await p.getByRole('dialog').getByRole('button').last().click();
    await expect(p.getByRole('dialog')).toHaveCount(0);
  },
  'ledger-cleanup': () => open('ledger-cleanup'),
  'party-reconciliation': () => open('party-reconciliation'),
  'trial-balance': () => open('trial-balance'),
  'register-analyzer': () => open('register-analyzer'),
  'duplicate-invoices': () => open('duplicate-invoices'),
};
for (const [name, prepare] of Object.entries(SHOTS)) {
  if (only && !only.includes(name)) continue;
  await prepare(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1500);
  await sharp(await page.screenshot())
    .webp({ quality: 88 })
    .toFile(`${out}/${name}.webp`);
  console.log(name);
}
await browser.close();
