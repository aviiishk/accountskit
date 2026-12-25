import { createHmac, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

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
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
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

/** A time-based one-time code (RFC 6238). */
export function totp(secret: string, at = Date.now()): string {
  const bits = [...secret.replace(/=+$/, '')]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const start = mac[19]! & 15;
  return String((mac.readUInt32BE(start) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const SIZES = [
  { width: 360, height: 740 },
  { width: 820, height: 1100 },
  { width: 1360, height: 860 },
];
/** No sideways scrolling at any size, and no serious accessibility problem (WCAG 2.2 A and AA). */
export async function checkPage(page: Page, url: string): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto(url);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText('Loading', { exact: true })).toHaveCount(0);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `${url} scrolls sideways at ${size.width}px`).toBeLessThanOrEqual(0);
    if (size.width === 820) continue;
    await page.waitForTimeout(450); // entrance animations change contrast while they run
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
      `${url} at ${size.width}px`,
    ).toEqual([]);
  }
}
