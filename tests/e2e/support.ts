import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type FrameLocator, type Page } from '@playwright/test';
import { totp } from '../../scripts/demo/totp.ts';

export { totp };
export const PASSWORD = 'correct-horse-battery-9';
export const ADMIN = 'http://localhost:3002';
export const SITE = 'http://localhost:3000';
export const newEmail = (who: string) => `e2e-${who}-${randomUUID().slice(0, 8)}@example.test`;

const MAIL = 'http://127.0.0.1:18025/api/v1';
/** The newest link that was emailed to this address. */
export async function emailedLink(email: string, contains = '/auth/confirm'): Promise<string> {
  let link = '';
  await expect(async () => {
    const list = (await (
      await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    ).json()) as { messages: { ID: string }[] };
    expect(list.messages.length).toBeGreaterThan(0);
    const mail = (await (await fetch(`${MAIL}/message/${list.messages[0]!.ID}`)).json()) as { HTML: string };
    link = (/href="([^"]+)"/.exec(mail.HTML)?.[1] ?? '').replaceAll('&amp;', '&');
    expect(link).toContain(contains);
  }).toPass({ timeout: 15_000 });
  return link;
}

/** Sign-up, the emailed link and first-run setup, all through the real screens. */
export async function signUp(page: Page, email: string): Promise<void> {
  await page.goto('/sign-up');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  // Sign-ups are limited for each address, and real visitors do not share one. This range is for examples.
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `2001:db8::${randomUUID().slice(0, 4)}` });
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.setExtraHTTPHeaders({});
  await page.goto(await emailedLink(email));
  await page.getByRole('button', { name: 'Confirm email' }).click();
}
export async function setUp(page: Page, workspace: string, company: string): Promise<void> {
  await page.getByLabel('Your name').fill('Asha Rao');
  await page.getByLabel('Workspace name').fill(workspace);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Company name').fill(company);
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeAttached();
}

/** Invites somebody who may only read, and returns their own browser after they joined. */
export async function asViewer(page: Page, browser: Browser): Promise<Page> {
  const email = newEmail('viewer');
  await page.goto('/members');
  await page
    .getByRole('button', { name: /invite/i })
    .first()
    .click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption('viewer');
  await dialog.getByRole('button', { name: /invit/i }).last().click();
  const link = await dialog.getByLabel('Invitation link').inputValue();
  const viewer = await (await browser.newContext({ baseURL: 'http://localhost:3001' })).newPage();
  await viewer.goto(link);
  await expect(viewer.getByRole('button', { name: 'Accept invitation' })).toBeVisible();
  await signUp(viewer, email);
  await viewer.getByRole('button', { name: /accept|join/i }).click();
  await expect(viewer.getByRole('navigation', { name: 'Main' }).first()).toBeAttached();
  return viewer;
}

export async function openTool(page: Page): Promise<FrameLocator> {
  await page.goto('/tools/statement-to-tally');
  await expect(page.getByRole('heading', { level: 1, name: 'Statement to Tally' })).toBeAttached();
  const tool = page.frameLocator('iframe');
  await expect(tool.locator('#pick')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Opening the tool')).toHaveCount(0); // its scripts have run
  return tool;
}

/** From the customer's Settings page. Returns the authenticator secret. */
export async function turnOnTwoStep(page: Page): Promise<string> {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Turn on' }).click();
  const secret = (await page.locator('code').first().textContent())!.replace(/\s/g, '');
  const code = page.getByLabel('6-digit code');
  expect((await code.boundingBox())!.height, 'its boxes have a height here too').toBeGreaterThan(40);
  await code.fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('button', { name: 'I have saved them' }).click(); // the recovery codes
  await expect(page.getByRole('button', { name: 'Turn off' })).toBeVisible();
  return secret;
}
/** An operator's command. */
export const script = (name: string, ...args: string[]) =>
  execFileSync(process.execPath, ['--env-file-if-exists=.env', `scripts/${name}`, ...args], {
    stdio: 'pipe',
  });

/** KB of script that this page has downloaded, compressed. */
export const scriptSize = (page: Page) =>
  page.evaluate(() =>
    Math.round(
      (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter((r) => r.name.endsWith('.js'))
        .reduce((n, r) => n + r.encodedBodySize, 0) / 1024,
    ),
  );

const height = 900;
/** Nothing is wider than the screen. If something is, the message names it. */
const overflow = async (page: Page, what: string) => {
  const wide = await page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= screen) return [];
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > screen + 1)
      .map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`);
  });
  expect(wide.slice(0, 8), `${what} scrolls sideways at ${page.viewportSize()!.width}px`).toEqual([]);
};
const accessible = async (page: Page, what: string) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    `${what} at ${page.viewportSize()!.width}px`,
  ).toEqual([]);
};
/** Again with wide letters, as on some phones and on Linux: the page must not depend on this computer's fonts. */
const wideLetters = async (page: Page, what: string) => {
  await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans', sans-serif !important }" });
  for (const width of [1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height });
    await overflow(page, what);
  }
};
/**
 * No sideways scrolling from a small phone to a large screen, and no serious accessibility problem (WCAG 2.2 A and AA).
 * With less motion, because parts that fade in have the wrong contrast while they do. `ui.spec.ts` checks the motion.
 */
export async function checkPage(page: Page, url: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height });
    await page.goto(url);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText('Loading', { exact: true })).toHaveCount(0);
    await overflow(page, url);
    await accessible(page, url);
  }
  await wideLetters(page, url);
}
/** The same for what is on the screen now, for a state that has no address of its own. */
export async function checkScreen(page: Page, what: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height });
    await overflow(page, what);
    await accessible(page, what);
  }
  await wideLetters(page, what);
}
