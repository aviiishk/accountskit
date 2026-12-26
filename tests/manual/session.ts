import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Download, type Page } from '@playwright/test';
import { newEmail, setUp, signUp } from '../e2e/support.ts';

/**
 * A guided session in a real Chrome for one tool: a new customer signs up, the script clicks like a person, and every
 * check and screenshot is kept in a folder that is not in Git.
 */
export async function guided(tool: string, work: (s: Session) => Promise<void>): Promise<void> {
  const out = resolve(process.argv[2] ?? `.local-files/manual/${tool}`);
  mkdirSync(out, { recursive: true });
  const results: { name: string; ok: boolean; detail: string }[] = [];
  const check = (name: string, ok: unknown, detail: unknown = '') => {
    results.push({ name, ok: Boolean(ok), detail: String(detail) });
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  [${detail}]`}`);
  };
  const browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({
    baseURL: 'http://localhost:3001',
    viewport: { width: 1440, height: 950 },
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  context.on('request', (r) => {
    if (!/^(https?:\/\/(localhost|127\.0\.0\.1):3001\/|ws:\/\/localhost:3001\/|blob:|data:)/.test(r.url()))
      outside.push(r.url());
  });
  const shot = async (name: string) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  };
  try {
    await signUp(page, newEmail(tool));
    await setUp(page, `${tool} session`, 'Demo Traders Pvt Ltd');
    await work({
      page,
      check,
      shot,
      errors,
      press: (name) => page.getByRole('button', { name, exact: true }).click(),
      wide: () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      downloads: async (count, click) => {
        const files: { name: string; content: string }[] = [];
        const all = new Promise<void>((done) => {
          const take = async (d: Download) => {
            const path = join(out, d.suggestedFilename());
            await d.saveAs(path);
            files.push({ name: d.suggestedFilename(), content: readFileSync(path, 'utf8') });
            if (files.length === count) {
              page.off('download', take);
              done();
            }
          };
          page.on('download', take);
        });
        await click();
        await all;
        return files.sort((a, b) => a.name.localeCompare(b.name));
      },
    });
    check('no request left the platform', outside.length === 0, outside.slice(0, 3).join(' '));
    check('no error in the browser console', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    check('the session ran to its end', false, e);
    await shot('stopped-here');
  } finally {
    writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
    await browser.close();
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed} of ${results.length} checks passed`);
  process.exitCode = passed === results.length ? 0 : 1;
}
export interface Session {
  page: Page;
  check(name: string, ok: unknown, detail?: unknown): void;
  shot(name: string): Promise<void>;
  /** Errors in the console so far. A step that causes one on purpose removes it again. */
  errors: string[];
  press(button: string): Promise<void>;
  /** Pixels by which the page is wider than the screen. */
  wide(): Promise<number>;
  downloads(count: number, click: () => Promise<unknown>): Promise<{ name: string; content: string }[]>;
}
