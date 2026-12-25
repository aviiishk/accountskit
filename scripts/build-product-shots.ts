/** Takes the website's product pictures from the running app, with synthetic data. Run: node scripts/build-product-shots.ts */
import { mkdirSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import { newEmail, setUp, signUp } from '../tests/e2e/support.ts';

const out = 'apps/website/public/shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({
  baseURL: 'http://localhost:3001',
  viewport: { width: 1640, height: 1025 },
  deviceScaleFactor: 1.5,
});
await signUp(page, newEmail('shots'));
await setUp(page, 'Rao & Associates', 'Demo Traders');
await page.goto('/tools/statement-to-tally');
const tool = page.frameLocator('iframe');
await expect(tool.locator('#pick')).toBeVisible({ timeout: 20_000 });
await expect(page.getByText('Opening the tool')).toHaveCount(0);
await tool.locator('#file').setInputFiles('statement-to-tally/tests/synthetic/hdfc.pdf');
await expect(tool.locator('#balBadge')).toContainText('Balanced', { timeout: 30_000 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/statement-review.png` });
await page.goto('/');
await expect(page.getByRole('link', { name: /^Open/ }).first()).toBeVisible();
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/overview.png` });
await browser.close();
