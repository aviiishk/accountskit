import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { checkScreen, emailedLink, newEmail, PASSWORD, setUp, signUp, totp } from './support.ts';

const main = (page: Page) => page.getByRole('navigation', { name: 'Main' }).first();
const dialog = (page: Page) => page.getByRole('dialog').filter({ visible: true });

test('a lost phone: a recovery code signs in once, and turns two-step verification off', async ({ page }) => {
  test.slow();
  const email = newEmail('lost-phone');
  await signUp(page, email);
  await setUp(page, 'Phone Workspace', 'Phone Company');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Turn on' }).click();
  const secret = (await page.locator('code').first().textContent())!.replace(/\s/g, '');
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();

  const list = page.getByRole('list', { name: 'Recovery codes' });
  await expect(list.getByRole('listitem')).toHaveCount(10);
  const codes = await list.getByRole('listitem').allTextContents();
  for (const c of codes) expect(c).toMatch(/^[a-z2-7]{4}(-[a-z2-7]{4}){3}$/);
  await checkScreen(page, 'the recovery codes');
  await page.setViewportSize({ width: 1360, height: 860 });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download' }).click(),
  ]);
  const saved = await readFile(await file.path(), 'utf8');
  for (const c of codes) expect(saved).toContain(c);
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await expect(page.getByText('10 of 10 left.')).toBeVisible();

  const signIn = async (code: string) => {
    await page.goto('about:blank');
    await page.context().clearCookies();
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('button', { name: /Use a recovery code/ }).click();
    await page.getByLabel('Recovery code').fill(code);
    await page.getByRole('button', { name: 'Continue' }).click();
  };
  // As somebody types it from paper: capitals, spaces instead of hyphens.
  await signIn(codes[0]!.toUpperCase().replaceAll('-', ' '));
  await expect(page.getByText('You signed in with a recovery code')).toBeVisible();
  await expect(page.getByText('9 of 10 are left.')).toBeVisible();
  await signIn(codes[0]!);
  await expect(page.getByLabel('Recovery code')).toHaveAccessibleDescription(
    'That recovery code is not correct, or it was used before.',
  );
  await page.getByLabel('Recovery code').fill(codes[1]!);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(main(page)).toBeAttached();

  // A new list needs the phone. Without it, the way out is to turn it off.
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Turn off' }).click();
  await dialog(page)
    .getByRole('button', { name: /Use a recovery code/ })
    .click();
  await dialog(page).getByLabel('Recovery code').fill(codes[2]!);
  await dialog(page).getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('button', { name: 'Turn on' })).toBeVisible();

  // It can be turned on again with a new phone, and the old list is worth nothing.
  await page.getByRole('button', { name: 'Turn on' }).click();
  const next = (await page.locator('code').first().textContent())!.replace(/\s/g, '');
  expect(next).not.toBe(secret);
  await page.getByLabel('6-digit code').fill(totp(next));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(10);
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await signIn(codes[3]!);
  await expect(page.getByLabel('Recovery code')).toHaveAccessibleDescription(/is not correct/);
});

test('a lost confirmation email is sent again, from each place where it is missed', async ({ page }) => {
  test.slow();
  const email = newEmail('resend');
  await page.goto('/sign-up');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const first = await emailedLink(email);
  await page.waitForTimeout(1100); // the local mail limit is one a second; the hosted one is one a minute
  await page.getByRole('button', { name: 'Send the link again' }).click();
  await expect(page.getByText(/You can ask again in \d+ seconds/)).toBeVisible();
  await expect.poll(() => emailedLink(email)).not.toBe(first);
  const second = await emailedLink(email);

  // At the sign-in page, which knows the password and so may say what is missing.
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Confirm your email first')).toBeVisible();
  await page.getByRole('button', { name: 'Send a new link' }).click();
  await expect.poll(() => emailedLink(email)).not.toBe(second);

  // An old link says so, and offers the same. For a stranger's address the answer is no different.
  await page.goto(first);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByRole('heading', { name: 'This link does not work any more' })).toBeVisible();
  for (const who of [newEmail('nobody'), email]) {
    await page.waitForTimeout(1100);
    await page.getByLabel('Your email').fill(who);
    await page.getByRole('button', { name: 'Send a new link' }).click();
    await expect(page.getByText(`If ${who} still has to be confirmed`)).toBeVisible();
  }
  await page.goto(await emailedLink(email));
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByLabel('Workspace name')).toBeVisible();
});
