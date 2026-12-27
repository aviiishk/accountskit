import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, checkPage, checkScreen, newEmail, PASSWORD, setUp, signUp } from './support.ts';

/** The server's own answers, for a state that a test cannot reach otherwise, or only slowly. */
const answer = (page: Page, path: string, status: number, body: unknown) =>
  page.route(`**/api/${path}`, (r) => r.fulfill({ status, json: body }));
const refusal = (code: string, message: string) => ({
  error: { code, message, requestId: '', details: null },
});
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const NO_TOKEN = 'x'.repeat(43);

async function toCodeStep(page: Page, url = '/sign-in', button = 'Sign in') {
  await answer(page, 'auth/sign-in', 200, { factorId: randomUUID() });
  await page.goto(url);
  await page.getByLabel('Email').fill('asha@example.test');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: button }).click();
  await expect(heading(page, 'Enter your code')).toBeVisible();
}

test('the code field takes typing, pasting and the arrow keys, and starts again after a wrong code', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:3001' });
  const sent: string[] = [];
  await page.route('**/api/auth/verify', (r) => {
    sent.push(r.request().postDataJSON().code);
    return r.fulfill({ status: 400, json: refusal('BAD_CODE', 'That code is not correct.') });
  });
  await toCodeStep(page);
  const code = page.getByLabel('6-digit code');
  await expect(code, 'it is ready to type in').toBeFocused();
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(page.getByText('asha@example.test'), 'it says for which account').toBeVisible();

  await page.keyboard.type('12a 4');
  await expect(code, 'only digits stay').toHaveValue('124');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Enter all 6 digits.' })).toBeVisible();
  expect(sent, 'half a code is not sent').toEqual([]);

  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('9');
  await expect(code, 'typing replaces the marked digit').toHaveValue('194');
  await page.keyboard.press('End');
  await page.keyboard.type('5678');
  await expect(code, 'there is no room for a seventh').toHaveValue(/^19456\d$/);
  await page.keyboard.press('Backspace');
  await expect(code).toHaveValue('19456');

  await page.evaluate(() => navigator.clipboard.writeText('482 913'));
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+v');
  await expect(code, 'a code is pasted with or without its space').toHaveValue('482913');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'That code is not correct.' })).toBeVisible();
  expect(sent).toEqual(['482913']);
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  await page.keyboard.type('7');
  await expect(code, 'the next digit starts a new code').toHaveValue('7');

  await page.getByRole('button', { name: 'Use another account' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
});

test('a session that is over says so, and signing in goes back to the same page', async ({ page }) => {
  const email = newEmail('ended');
  await signUp(page, email);
  await setUp(page, 'Ended Workspace', 'Ended Company');
  // The cookies are there, but they do not open anything any more: signed out elsewhere, or too old.
  const old = await page.context().cookies();
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page
    .context()
    .addCookies(old.filter((c) => c.name.endsWith('_rt')).map((c) => ({ ...c, value: 'x' })));
  await page.goto('/documents');
  await expect(page.getByText('Your session has ended')).toBeVisible();
  await expect(page).toHaveURL(/sign-in\?next=%2Fdocuments&why=ended/);

  // With the keyboard only.
  await page.getByLabel('Email').focus();
  await page.keyboard.type(email);
  await page.keyboard.press('Tab');
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Show password' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Forgot password?' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Documents')).toBeVisible();
  await expect(page).toHaveURL(/\/documents$/);

  // An invitation that does not exist, opened by somebody who is signed in.
  await page.goto(`/invite#${NO_TOKEN}`);
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(heading(page, 'This invitation cannot be used')).toBeFocused();
  await expect(page.getByText('has expired, was withdrawn, or was sent to a different')).toBeVisible();
});

test('links that do not work say why, and what to do next', async ({ page }) => {
  await page.goto(`/auth/confirm?type=recovery&token_hash=${NO_TOKEN}`);
  await expect(page).toHaveTitle('Reset your password · AccountsKit');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'This link does not work any more'), 'it is read out').toBeFocused();
  await expect(page.getByText('This link has expired or was already used.')).toBeVisible();
  await page.getByRole('link', { name: 'Send a new link' }).click();
  await expect(page).toHaveURL(/forgot-password/);

  await page.goto('/auth/confirm');
  await expect(heading(page, 'This link is not complete')).toBeVisible();
  await page.goto('/invite');
  await expect(heading(page, 'This invitation link is not complete')).toBeVisible();

  // A reset page without the link: nothing is changed, and nobody is told anything about an account.
  await page.goto('/auth/reset-password');
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await expect(page.getByText('At least 10 characters, done')).toBeVisible();
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(heading(page, 'This reset link is no longer active')).toBeVisible();

  // An invitation before signing in keeps the way back to it.
  await page.goto(`/invite#${NO_TOKEN}`);
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(heading(page, 'First, sign in')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in?next=/invite');
});

test('a failure that is not about the link leaves the button, so that it can be tried again', async ({
  page,
}) => {
  await answer(page, 'auth/confirm', 503, refusal('AUTH_UNAVAILABLE', 'Sign-in is not available right now.'));
  await page.goto(`/auth/confirm?type=signup&token_hash=${NO_TOKEN}`);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByText('Sign-in is not available right now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm email' })).toBeEnabled();
});

test('the pages behind a link fit small screens and pass the accessibility check', async ({ page }) => {
  test.slow();
  for (const url of [
    `/auth/confirm?type=signup&token_hash=${NO_TOKEN}`,
    '/auth/reset-password',
    '/auth/confirm',
    `/invite#${NO_TOKEN}`,
    '/sign-in?why=ended',
  ])
    await checkPage(page, url);
});

test('the steps without an address fit small screens and pass the accessibility check', async ({ page }) => {
  test.slow();
  await toCodeStep(page);
  await checkScreen(page, 'the code');
  await answer(page, 'auth/verify', 400, refusal('BAD_CODE', 'That code is not correct.'));
  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('That code is not correct.')).toBeVisible();
  await checkScreen(page, 'a wrong code');

  await answer(page, 'auth/sign-up', 200, { ok: true });
  await page.goto('/sign-up');
  await page.getByLabel('Work email').fill('somebody.with.a.long.name@a-long-company-name.example.test');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(heading(page, 'Check your email')).toBeFocused();
  await checkScreen(page, 'sign-up, sent');

  await answer(page, 'auth/confirm', 400, refusal('LINK_INVALID', 'This link has expired.'));
  await page.goto(`/auth/confirm?type=signup&token_hash=${NO_TOKEN}`);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(heading(page, 'This link does not work any more')).toBeVisible();
  await checkScreen(page, 'a dead link');

  await toCodeStep(page, `${ADMIN}/sign-in`, 'Continue');
  await checkScreen(page, 'the admin code');
  await answer(page, 'auth/sign-in', 200, { factorId: null });
  await answer(page, 'auth/sign-out', 200, { ok: true });
  await answer(page, 'v1/me', 200, { platform: { assigned: false } });
  await page.getByRole('button', { name: 'Use another account' }).click();
  await page.getByLabel('Email').fill('asha@example.test');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'No admin access')).toBeVisible();
  await checkScreen(page, 'no admin access');
});
