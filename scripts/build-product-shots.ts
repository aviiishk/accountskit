/** Takes the website's product pictures from the running app, with synthetic data. Run: node --env-file=.env scripts/build-product-shots.ts */
import { mkdirSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import pg from 'pg';
import { newEmail, setUp, signUp } from '../tests/e2e/support.ts';

const out = 'apps/website/public/shots';
mkdirSync(out, { recursive: true });
// The scale is the browser's own: the emulated one draws a frame from another origin at the wrong size.
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--force-device-scale-factor=1.5', '--window-size=1440,1000'],
});
const page = await browser.newPage({ baseURL: 'http://localhost:3001', viewport: null });
const email = newEmail('shots');
await signUp(page, email);
await setUp(page, 'Rao & Associates', 'Sharma Traders');
await page.goto('/tools/statement-to-tally');
const tool = page.frameLocator('iframe');
await expect(tool.locator('#pick')).toBeVisible({ timeout: 20_000 });
await expect(page.getByText('Opening the tool')).toHaveCount(0);
await tool.locator('#file').setInputFiles('statement-to-tally/tests/synthetic/hdfc.pdf');
await expect(tool.locator('#balBadge')).toContainText('Balanced', { timeout: 30_000 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/statement-review.png` });

// The overview needs a history. These rows are made up, for this new workspace only.
const db = new pg.Client(process.env['MIGRATION_DATABASE_URL']);
await db.connect();
const { user, ws } = (
  await db.query(
    'select p.id as "user", m.workspace_id as ws from ak.profiles p join ak.memberships m on m.user_id = p.id where p.email = $1',
    [email],
  )
).rows[0];
for (const name of ['Mehta Exports', 'Lotus Pharmacy', 'Kaveri Textiles'])
  await db.query(
    "insert into ak.companies (workspace_id, name, country_code, currency, timezone, fy_start_month, created_by) values ($1, $2, 'IN', 'INR', 'Asia/Kolkata', 4, $3)",
    [ws, name, user],
  );
await db.query(
  `insert into ak.tool_usage_events (workspace_id, company_id, tool_id, user_id, event, created_at)
   select $1, c.id, t.id, $2, 'launched', now() - make_interval(days => d, mins => n * 41)
   from generate_series(0, 59) d cross join generate_series(1, 6) n
   join lateral (select id from ak.companies where workspace_id = $1 order by name offset ((d * 3 + n * n) % 7) % 4 limit 1) c on true
   cross join (select id from ak.tools where slug = 'statement-to-tally') t
   where n <= case when extract(dow from now() - make_interval(days => d)) in (0, 6) then d % 2 else 2 + (d * 7) % 5 end`,
  [ws, user],
);
await db.end();
await page.goto('/');
await expect(page.getByRole('figure', { name: 'Tools opened' }).locator('path').first()).toBeAttached();
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/overview.png` });
await browser.close();
