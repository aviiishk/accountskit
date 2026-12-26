/**
 * A guided session with the Ledger Cleanup Assistant in the running platform, with an invented list of ledgers only.
 *
 *   npm run dev
 *   node tests/manual/tool-06.ts [folder for screenshots and downloads]
 */
import { parseCsv } from '@accountskit/accounting';
import { CLEANED, LEDGER_CASES, ledgerList, tallyMastersFile } from '../e2e/ledger-files.ts';
import { guided } from './session.ts';

const HOME = '/tools/ledger-cleanup';
await guided('tool-06', async ({ page, check, shot, press, wide, downloads }) => {
  const file = page.getByLabel('List of ledgers', { exact: true }).and(page.locator('input'));
  const show = page.getByLabel('Show', { exact: true });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  const row = (name: string) =>
    page
      .getByRole('region', { name: 'Ledgers', exact: true })
      .getByRole('row')
      .filter({ has: page.getByRole('button', { name, exact: true }) });
  const open = (name: string) => row(name).getByRole('button').click();
  const figures = async () =>
    (await page.getByRole('region', { name: 'Result' }).innerText()).replace(/\s+/g, ' ');
  const seen = (text: string | RegExp) =>
    page
      .getByText(text)
      .first()
      .waitFor()
      .then(
        () => true,
        () => false,
      );
  const closed = () => dialog.waitFor({ state: 'hidden' });
  const save = async () => {
    await dialog.getByRole('button', { name: 'Save' }).click();
    await closed();
  };
  const step = (s: string) => dialog.getByLabel('What to do').selectOption(s);
  const text = async (name: string) => (await row(name).innerText()).replace(/\s+/g, ' ');

  await page.goto('/tools');
  await page.locator(`a[href="${HOME}"]`).first().click();
  await page.getByRole('heading', { level: 1, name: 'Ledger Cleanup Assistant' }).waitFor();
  await shot('empty');
  await page.getByRole('link', { name: 'New cleanup' }).click();

  // ---- the list
  await file.setInputFiles({
    name: 'days.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Date,Amount\n1,2\n'),
  });
  check('a list without ledgers asks for the column', await seen('Not found in this file: Ledger.'));
  await file.setInputFiles({ name: 'a.xml', mimeType: 'text/xml', buffer: Buffer.from('<ENVELOPE/>') });
  check('XML without ledgers is refused', await seen('This XML file has no ledgers.'));
  await file.setInputFiles(ledgerList());
  check('the ledgers are read, the total is not one', await seen(/^17 ledgers$/));
  await shot('new');
  await press('Check');
  await page.getByRole('heading', { level: 1, name: 'Ledgers of Demo Traders Pvt Ltd' }).waitFor();
  check('the figures', /17\D+8\D+0\D+17/.test(await figures()), await figures());
  await shot('found');
  for (const c of LEDGER_CASES.filter((x) => x.finds)) {
    const t = await text(c.name);
    check(
      `${c.name}: ${c.finds}`,
      t.includes(c.finds!) && t.includes(c.suggests ? `Suggested: ${c.suggests}` : 'To check'),
      t,
    );
  }
  check(
    'nothing else is suspected',
    (await page.getByRole('region', { name: 'Ledgers', exact: true }).getByRole('row').count()) === 9,
  );

  // ---- decisions
  await press('Accept 2 clear cases');
  await dialog.getByRole('button', { name: 'Accept' }).click();
  await closed();
  check('clear cases are accepted together', /17\D+6\D+2\D+16/.test(await figures()), await figures());
  await open('Maruthi Stores');
  check('what both have together is shown', (await dialog.innerText()).includes('5,900.00 Cr'));
  await shot('decision');
  await dialog.getByRole('button', { name: 'Keep this one instead' }).click();
  await closed();
  await show.selectOption('all');
  check(
    'the other one can be merged instead',
    (await text('Maruti Stores')).includes('Merge into Maruthi Stores') &&
      (await text('Maruthi Stores')).includes('Stays as it is'),
  );
  await open('Maruti Stores');
  await dialog.getByRole('button', { name: 'Keep this one instead' }).click();
  await closed();
  await open('Office Rent');
  await save();
  await open('Old Supplier');
  await save();
  await open('Mehta Stores');
  await step('merge');
  await dialog.getByLabel('Ledger that stays').fill('Nobody');
  await dialog.getByRole('button', { name: 'Save' }).click();
  check('a ledger that does not exist cannot be chosen', await seen('Choose a ledger from this list.'));
  await step('keep');
  await dialog.getByLabel('Note').fill('Advance for April');
  await save();
  await open('Kiran Textiles');
  await step('delete');
  await save();
  check(
    'a ledger with a balance cannot be deleted',
    (await text('Kiran Textiles')).includes('Not possible') &&
      (await text('Kiran Textiles')).includes('It has a balance or entries.'),
  );
  await open('Kiran Textiles');
  await step('change');
  await dialog.getByLabel('Name', { exact: true }).fill('CASH');
  await save();
  check(
    'a name that exists is refused',
    (await text('Kiran Textiles')).includes('already a ledger called CASH'),
  );
  await open('Kiran Textiles');
  await dialog.getByRole('button', { name: 'Take back' }).click();
  await closed();
  check('a decision can be taken back', (await text('Kiran Textiles')).includes('To check'));
  for (const [name, note] of [
    ['Kiran Textiles', 'Asked for the GSTIN'],
    ['Suspense', 'With the auditor'],
  ] as const) {
    await open(name);
    await step('keep');
    await dialog.getByLabel('Note').fill(note);
    await save();
  }
  check('all is decided', /17\D+0\D+5\D+14/.test(await figures()), await figures());
  await shot('decided');

  // ---- export, finish
  const files = await downloads(3, () => press('Export'));
  const table = (name: string) => parseCsv(files.find((f) => f.name.startsWith(name))!.content).slice(1);
  const plan = table('ledger-plan');
  check(
    'the plan has every step in an order that works',
    plan.map((r) => r[0]).join() === 'Move,Rename,Merge,Merge,Delete' ||
      plan.map((r) => r[0]).join() === 'Rename,Move,Merge,Merge,Delete',
    plan.map((r) => `${r[0]} ${r[1]}`).join(', '),
  );
  const after = table('ledgers-after').map((r) => [r[0], r[1], Number(r[3])]);
  const wanted = CLEANED.map((c) => [c.name, c.group, c.closing]);
  check(
    'the list afterwards is the one worked out by hand, and adds up to zero',
    JSON.stringify([...after].sort()) === JSON.stringify([...wanted].sort()) &&
      Math.round(after.reduce((n, r) => n + Number(r[2]) * 100, 0)) === 0,
  );
  check(
    'findings and notes are in the third file',
    JSON.stringify(table('ledger-findings')).includes('With the auditor'),
  );
  await press('Mark as finished');
  await page.getByText('Finished', { exact: true }).waitFor();
  await open('Office Rent');
  check(
    'a finished cleanup cannot be changed',
    (await dialog.getByLabel('What to do').isDisabled()) &&
      (await dialog.getByRole('button', { name: /save|take back/i }).count()) === 0,
  );
  await dialog.getByRole('button', { name: 'Close' }).click();
  await press('Open again');
  await page.getByRole('button', { name: 'Mark as finished' }).waitFor();

  // ---- the list after the work in the books
  await page.getByRole('link', { name: 'Change files' }).click();
  await file.setInputFiles(ledgerList(CLEANED, 'Ledgers cleaned.xlsx'));
  await seen(/^14 ledgers$/);
  await press('Check');
  check('the new list shows what was done', await seen('5 planned changes are done'));
  check('and nothing is left', /14\D+0\D+0\D+14/.test(await figures()), await figures());
  await shot('after');

  // ---- Tally's own export
  await page.goto(`${HOME}/new`);
  await file.setInputFiles(tallyMastersFile());
  check('masters from Tally are read', await seen(/^3 ledgers$/));
  check('what this file cannot show is said', await seen('unused ledgers are not found'));
  await page.getByLabel('Name of this cleanup').fill('From Tally');
  await press('Check');
  await page.getByRole('heading', { level: 1, name: 'From Tally' }).waitFor();
  check(
    'a group of the company is followed to the group of Tally',
    (await text('Telephone Expenses')).includes('Move to Indirect Expenses'),
    await text('Telephone Expenses'),
  );
  await press('Delete');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('heading', { level: 1, name: 'Ledger Cleanup Assistant' }).waitFor();

  for (const [name, width, height] of [
    ['tablet', 820, 1180],
    ['phone', 390, 844],
    ['small-phone', 320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(HOME);
    await page.getByRole('link', { name: 'Ledgers of Demo Traders Pvt Ltd' }).waitFor();
    const list = await wide();
    await page.getByRole('link', { name: 'Ledgers of Demo Traders Pvt Ltd' }).click();
    await show.selectOption('all');
    const result = await wide();
    await shot(`${name}-result`);
    await open('Mehta Stores');
    await step('change');
    const one = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    await shot(`${name}-decision`);
    await page.goto(`${HOME}/new`);
    await page.getByLabel('Name of this cleanup').waitFor();
    check(
      `${name}: nothing sticks out sideways`,
      list <= 0 && result <= 0 && one <= 0 && (await wide()) <= 0,
      `${list} ${result} ${one}`,
    );
  }
});
