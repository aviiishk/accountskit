import { expect, test, type Page } from '@playwright/test';
import { asViewer, checkPage, newEmail, setUp, signUp } from './support.ts';

const LIST = /\/workspaces\/[0-9a-f-]+\/tools$/;
const card = (page: Page, name: string) =>
  page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
const names = (page: Page) => page.getByRole('main').getByRole('heading', { level: 3 }).allInnerTexts();
/** The list as the server sends it, with some of it changed. */
const change = (page: Page, edit: (tools: Record<string, unknown>[]) => unknown[]) =>
  page.route(LIST, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const answer = await r.fetch();
    await r.fulfill({ response: answer, json: edit(await answer.json()) });
  });

test('My Tools groups every tool once, finds them by task and narrows them by kind of work', async ({
  page,
}) => {
  await signUp(page, newEmail('tools'));
  await setUp(page, 'Tools Workspace', 'Tools Company');
  await page.goto('/tools');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 3 })).toHaveCount(10);
  expect(await main.getByRole('heading', { level: 2 }).allInnerTexts()).toEqual([
    'Daily Accounting',
    'Reconciliation',
    'Compliance & Analysis',
    'Data Cleanup',
  ]);
  expect(new Set(await names(page)).size).toBe(10);
  const figures = main.getByRole('list', { name: 'Your tools in numbers' });
  await expect(figures).toContainText(/10 tools\s*10 available\s*0 with open work/);
  await expect(card(page, 'Statement to Tally').getByText('Available', { exact: true })).toBeVisible();
  await expect(card(page, 'TDS Assistant').getByText('Beta', { exact: true })).toBeVisible();

  const search = main.getByRole('searchbox', { name: 'Search tools' });
  for (const [words, found] of [
    ['gstr-2b', ['GST Reconciliation Assistant']],
    ['BRS', ['Bank Reconciliation']],
    ['purchase gstin', ['Sales & Purchase Register Analyzer']],
    ['challan', ['TDS Assistant']],
  ] as const) {
    await search.fill(words);
    await expect(main.getByRole('heading', { level: 3 })).toHaveText([...found]);
  }
  await main.getByRole('button', { name: 'Clear search' }).click();

  const filter = (name: string) => main.getByRole('radio', { name, exact: true });
  for (const [name, found] of [
    ['Daily work', ['Statement to Tally', 'Invoice to Accounting', 'Duplicate Invoice Detector']],
    [
      'Reconciliation',
      ['Bank Reconciliation', 'Party Ledger Reconciliation', 'GST Reconciliation Assistant'],
    ],
    ['Compliance', ['GST Reconciliation Assistant', 'TDS Assistant', 'Sales & Purchase Register Analyzer']],
    ['Analysis', ['Sales & Purchase Register Analyzer', 'Trial Balance Analyzer']],
    ['Data cleanup', ['Ledger Cleanup Assistant']],
  ] as const) {
    await filter(name).check({ force: true });
    await expect(main.getByRole('heading', { level: 3 })).toHaveText([...found]);
  }
  // A search inside one kind of work says when the tool is elsewhere.
  await search.fill('statement to tally');
  await expect(main.getByRole('heading', { name: 'No tool found for “statement to tally”' })).toBeVisible();
  await main.getByRole('button', { name: 'Search in all tools (1)' }).click();
  await expect(main.getByRole('heading', { level: 3 })).toHaveText(['Statement to Tally']);
  await search.fill('payroll');
  await main.getByRole('button', { name: 'Show all tools' }).click();
  await expect(main.getByRole('heading', { level: 3 })).toHaveCount(10);
  await expect(search).toHaveValue('');
});

test('every card of My Tools opens its own tool', async ({ page }) => {
  await signUp(page, newEmail('open'));
  await setUp(page, 'Open Workspace', 'Open Company');
  await page.goto('/tools');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 3 })).toHaveCount(10);
  for (const name of await names(page)) {
    await page.goto('/tools');
    await main.getByRole('link', { name: `Open tool ${name}` }).click();
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeAttached();
  }
  await page.goto('/tools');
  await card(page, 'TDS Assistant').getByText('Check which payments').click({ force: true }); // the card is the link
  await expect(page).toHaveURL(/\/tools\/tds-assistant$/);
});

test('a tool is turned off from its menu after a question, and only by who may', async ({
  page,
  browser,
}) => {
  await signUp(page, newEmail('manage'));
  await setUp(page, 'Manage Workspace', 'Manage Company');
  const viewer = await asViewer(page, browser);
  await page.goto('/tools');
  const tool = card(page, 'Ledger Cleanup Assistant');
  await expect(page.getByRole('main').getByRole('switch')).toHaveCount(0);
  const turnOff = async () => {
    await tool.getByRole('button', { name: 'Settings of Ledger Cleanup Assistant' }).click();
    await tool.getByRole('button', { name: /^Turn off/ }).click();
  };
  const dialog = page.getByRole('dialog', { name: 'Turn off Ledger Cleanup Assistant?' });
  await turnOff();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(tool.getByRole('link', { name: /^Open/ })).toBeVisible();
  await turnOff();
  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(tool.getByText('Disabled', { exact: true })).toBeVisible();
  await expect(tool.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText(/9\s*available/);

  await viewer.goto('/tools');
  const theirs = card(viewer, 'Ledger Cleanup Assistant');
  await expect(theirs.getByText('An owner or admin can turn it on.')).toBeVisible();
  await expect(card(viewer, 'TDS Assistant')).toContainText('Your role does not allow you to open it.');
  await expect(viewer.getByRole('button', { name: /^(Settings of|Turn o)/ })).toHaveCount(0);
  await expect(card(viewer, 'TDS Assistant').getByText('No access')).toBeVisible();
  await expect(viewer.getByRole('main').getByRole('link', { name: /^Open/ })).toHaveCount(0);

  await tool.getByRole('button', { name: 'Turn on Ledger Cleanup Assistant' }).click();
  await expect(tool.getByRole('link', { name: /^Open/ })).toBeVisible();
  await viewer.reload(); // now the reason is the same for all of them, so it is said once
  await expect(viewer.getByText('Your role does not allow you to open tools')).toBeVisible();
  await expect(viewer.getByText('Your role does not allow you to open it.')).toHaveCount(0);
});

test('My Tools says what state a tool is in, and what to do when there is none', async ({ page }) => {
  await signUp(page, newEmail('states'));
  await setUp(page, 'States Workspace', 'States Company');
  const set: Record<string, object> = {
    'tds-assistant': { lifecycle: 'maintenance', state: 'maintenance' },
    'trial-balance': { state: 'not_entitled' },
    'bank-reconciliation': { state: 'not_installed', installed: false },
    'party-reconciliation': { state: 'no_permission' },
  };
  const extra = { slug: 'something-new', name: 'Something New', description: 'Added by the registry.' };
  await change(page, (tools) => [
    ...tools.map((t) => ({ ...t, ...set[t['slug'] as string] })),
    { ...tools[0], ...extra, lifecycle: 'active', state: 'available' },
  ]);
  await checkPage(page, '/tools');
  await expect(card(page, 'TDS Assistant')).toContainText('Try again later');
  await expect(card(page, 'TDS Assistant').getByText('Maintenance', { exact: true })).toBeVisible();
  const plan = card(page, 'Trial Balance Analyzer');
  await expect(plan.getByText('Not in plan')).toBeVisible();
  await expect(plan.getByRole('button')).toHaveCount(0); // a plan is not a setting
  await expect(plan.getByRole('link', { name: 'See your plan' })).toHaveAttribute('href', '/billing');
  await expect(card(page, 'Bank Reconciliation').getByRole('button', { name: /^Turn on/ })).toBeVisible();
  await expect(card(page, 'Party Ledger Reconciliation')).toContainText('Your role does not allow');
  await expect(page.getByRole('heading', { name: 'Other tools' })).toBeVisible();
  await expect(card(page, 'Something New')).toContainText('Added by the registry.');
  await expect(page.getByRole('main')).toContainText(/7\s*available/);

  await page.unroute(LIST);
  await change(page, (tools) => tools.filter((t) => t['slug'] !== 'ledger-cleanup'));
  await page.goto('/tools');
  await page.getByRole('radio', { name: 'Data cleanup' }).check({ force: true });
  await expect(page.getByRole('heading', { name: 'No tools in Data cleanup' })).toBeVisible();

  await page.unroute(LIST);
  await change(page, () => []);
  await page.goto('/tools');
  await expect(page.getByRole('heading', { name: 'No tools yet' })).toBeVisible();

  await page.unroute(LIST);
  await page.route(LIST, (r) => r.abort());
  await page.goto('/tools');
  await expect(page.getByRole('button', { name: /try again/i })).toBeVisible({ timeout: 40_000 });
  await page.unroute(LIST);
  await page.getByRole('button', { name: /try again/i }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 3 })).toHaveCount(10);
});
