/**
 * A walk through the admin app with the local demo accounts: every page at three sizes, and what a change in the tool
 * registry does to a customer. The change is taken back.
 *
 *   npm run db:seed:demo && npm run dev
 *   node tests/manual/admin.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, expect, type Page } from '@playwright/test';
import { LOGINS_FILE, type Logins } from '../../scripts/demo/accounts.ts';
import { ADMIN, totp } from '../e2e/support.ts';

const out = '.local-files/manual/admin';
mkdirSync(out, { recursive: true });
const logins = JSON.parse(readFileSync(LOGINS_FILE, 'utf8')) as Logins;
const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: unknown, detail: unknown = '') => {
  results.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  [${detail}]`}`);
};
const browser = await chromium.launch({ channel: 'chrome' });
const open = async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  page.setDefaultTimeout(15_000);
  return page;
};
const signIn = async (page: Page, who: string, site: string) => {
  await page.goto(`${site}/sign-in`);
  await page.getByLabel('Email').fill(logins.emails[who]!);
  await page.getByLabel('Password', { exact: true }).fill(logins.password);
  await page.getByRole('button', { name: site === ADMIN ? 'Continue' : 'Sign in' }).click();
};
const APP = 'http://localhost:3001';
const admin = await open();
const errors: string[] = [];
admin.on('pageerror', (e) => errors.push(String(e)));
admin.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url}`));
const TOOL = 'Ledger Cleanup Assistant';
const stage = async (value: string) => {
  await admin.goto(`${ADMIN}/tools`);
  await admin.getByRole('button', { name: `Edit ${TOOL}` }).click();
  const dialog = admin.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Stage').selectOption(value);
  await dialog.getByRole('button', { name: 'Save tool' }).click();
  await dialog.waitFor({ state: 'hidden' });
};
try {
  await signIn(admin, 'superadmin', ADMIN);
  await admin.getByLabel('6-digit code').fill(totp(logins.authenticatorSecrets['superadmin']!));
  await admin.getByRole('button', { name: 'Verify' }).click();
  await admin.getByRole('heading', { name: 'Platform overview' }).waitFor();
  const first = async (list: string) => {
    await admin.goto(`${ADMIN}${list}`);
    return (await admin.locator(`main a[href^="${list}/"]`).first().getAttribute('href'))!;
  };
  const pages = [
    '/',
    '/workspaces',
    await first('/workspaces'),
    '/users',
    await first('/users'),
    '/tools',
    '/access',
    '/support',
    '/jobs',
    '/audit',
  ];
  for (const [i, url] of pages.entries()) {
    const wide: number[] = [];
    for (const width of [1440, 820, 390, 320]) {
      await admin.setViewportSize({ width, height: 900 });
      await admin.goto(ADMIN + url);
      await admin.locator('h1').first().waitFor();
      await expect(admin.getByText('Loading', { exact: true })).toHaveCount(0, { timeout: 20_000 });
      await admin.waitForTimeout(500);
      wide.push(await admin.evaluate(() => document.documentElement.scrollWidth - innerWidth));
      await admin.screenshot({ path: `${out}/${i}-${width}.png`, fullPage: true });
    }
    const failed = await admin.getByText(/something went wrong|could not be loaded/i).count();
    check(
      `${(await admin.locator('h1').first().innerText()).trim()} opens and fits`,
      wide.every((w) => w <= 0) && !failed,
      wide.join(' '),
    );
  }
  await admin.setViewportSize({ width: 1440, height: 950 });
  await admin.goto(`${ADMIN}/tools`);
  await admin.getByRole('button', { name: `Edit ${TOOL}` }).waitFor();
  check(
    'all six tools are in the registry',
    (await admin.getByRole('button', { name: /^Edit / }).count()) >= 6,
    await admin.getByRole('button', { name: /^Edit / }).count(),
  );

  // ---- a tool goes into maintenance
  const owner = await open();
  await signIn(owner, 'owner', APP);
  await owner.getByRole('navigation', { name: 'Main' }).first().waitFor();
  const works = async () => {
    await owner.goto(`${APP}/tools/ledger-cleanup`);
    await owner.locator('main h1, main h2').first().waitFor();
    await owner.waitForTimeout(1500);
    return (await owner.getByRole('main').innerText()).replace(/\s+/g, ' ').slice(0, 160);
  };
  await owner.goto(`${APP}/tools`);
  await owner.getByText(TOOL).first().waitFor();
  await owner.screenshot({ path: `${out}/customer-tools.png`, fullPage: true });
  // The demo workspace has it switched off: on for this walk, and off again at the end.
  const turnOn = owner.getByRole('button', { name: `Turn on ${TOOL}` });
  const off = await turnOn.isVisible();
  if (off) await turnOn.click();
  await owner.waitForTimeout(1500);
  const before = await works();
  await stage('maintenance');
  const during = await works();
  await owner.screenshot({ path: `${out}/customer-maintenance.png`, fullPage: true });
  check('in maintenance, the customer cannot start it and reads why', /maintenance/i.test(during), during);
  await stage('beta');
  check('afterwards it is as before', (await works()) === before, before);
  if (off) {
    await owner.goto(`${APP}/tools`);
    await owner.getByRole('button', { name: `Settings of ${TOOL}` }).click();
    await owner.getByRole('button', { name: /^Turn off…/ }).click();
    await owner.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
    await owner.waitForTimeout(1500);
    check('switched off again for the demo workspace', await turnOn.isVisible());
  }
  await admin.goto(`${ADMIN}/audit`);
  const entry = admin.getByRole('row').filter({ hasText: 'ledger-cleanup' }).first();
  await entry.waitFor();
  check('the change is in the audit log', true, (await entry.innerText()).replace(/\s+/g, ' '));
  // Support access is switched off until the owner approves its consent policy: the page says so, and the API answers 404.
  const unexpected = errors.filter((e) => !e.endsWith('/admin/support/requests'));
  check('no error in the browser console', unexpected.length === 0, unexpected.slice(0, 3).join(' | '));
} catch (e) {
  check('the walk ran to its end', false, e);
  await admin.screenshot({ path: `${out}/stopped-here.png`, fullPage: true });
} finally {
  writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
  await browser.close();
}
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed} of ${results.length} checks passed`);
process.exitCode = passed === results.length ? 0 : 1;
