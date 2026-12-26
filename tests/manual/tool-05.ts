/**
 * A guided session with the TDS Assistant in the running platform, with an invented list of payments only.
 *
 *   npm run dev
 *   node tests/manual/tool-05.ts [folder for screenshots and downloads]
 */
import { formatMinor, parseCsv } from '@accountskit/accounting';
import { paymentsFile, TDS_CASES, TDS_TOTALS } from '../e2e/tds-files.ts';
import { guided } from './session.ts';

const HOME = '/tools/tds-assistant';
await guided('tool-05', async ({ page, check, shot, press, wide, downloads }) => {
  const file = page.getByLabel('List of payments', { exact: true });
  const show = page.getByLabel('Show', { exact: true });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  const payees = page.getByRole('region', { name: 'Payees' });
  const row = (text: string) => payees.getByRole('row').filter({ hasText: text });
  const figure = (label: string) =>
    page
      .getByRole('region', { name: 'Result' })
      .locator('div', { hasText: new RegExp(`^\\s*${label}`) })
      .first()
      .innerText();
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
  const cells = (text: string) => row(text).getByRole('cell').allInnerTexts();

  await page.goto('/tools');
  await page.locator(`a[href="${HOME}"]`).first().click();
  await page.getByRole('heading', { level: 1, name: 'TDS Assistant' }).waitFor();
  await shot('empty');
  await page.getByRole('link', { name: 'New check' }).click();

  // ---- the list
  await file.setInputFiles({
    name: 'names.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Ledger\nRao,Audit\n'),
  });
  check(
    'a list without dates and amounts asks for the columns',
    await seen(/Not found in this file: Date of bill or payment, Amount without GST/),
  );
  await file.setInputFiles(paymentsFile());
  check('payments are read', await seen(/^13 payments$/));
  check('a payment without a date is named', await seen('Undated Services: the date is missing or unclear.'));
  check('last year is left out', await seen('1 payment outside the tax year 2026-27'));
  await shot('new');
  await press('Check');
  await page.getByRole('heading', { level: 1, name: 'TDS 2026-27' }).waitFor();
  check(
    'nothing is judged before the kinds are chosen',
    (await figure('Should be deducted')).includes('0.00') &&
      (await show.locator('option').first().innerText()) === 'To check (8)',
  );
  await shot('unchosen');

  // ---- what each payee is paid for
  await press('Accept 7 suggestions');
  await dialog.getByRole('button', { name: 'Accept' }).click();
  await closed();
  await row('Asha Tiffin').getByRole('button').click();
  await dialog.getByLabel('What is paid for?').selectOption('none');
  await dialog.getByRole('button', { name: 'Use this' }).click();
  await closed();
  await show.selectOption('all');
  for (const c of TDS_CASES) {
    const [, kind, , should, , result] = await cells(c.name);
    check(
      `${c.name}: ${c.result}`,
      kind!.includes(c.kind === 'none' ? 'No TDS' : c.kind) &&
        should!.includes(formatMinor(c.expected * 100)) &&
        result!.includes(c.result),
      `${kind} | ${should} | ${result}`.replace(/\s+/g, ' '),
    );
  }
  const T = TDS_TOTALS;
  const figures = [
    ['Should be deducted', T.expected],
    ['Deducted', T.deducted],
    ['Still to deduct', T.missing],
    ['Interest, estimated', T.interest],
  ] as const;
  for (const [label, n] of figures)
    check(`total: ${label}`, (await figure(label)).includes(formatMinor(n)), formatMinor(n));
  await shot('result');

  // ---- one payee
  await row('Kaveri Transport').getByRole('button').click();
  const text = await dialog.innerText();
  check(
    'each payment shows what tax it brings',
    text.includes('Tax on 35,000.00: 350.00') &&
      text.includes('Tax on 68,000.00: 680.00') &&
      text.includes('Below the limit'),
  );
  await shot('one-payee');
  await dialog.getByLabel('Another rate').fill('abc');
  check('a rate has to be a number', await seen('Enter a rate such as 4.5.'));
  await dialog.getByLabel('Another rate').fill('0.5');
  await dialog.getByRole('button', { name: 'Use this' }).click();
  await closed();
  check(
    'a certificate changes the tax',
    (await cells('Kaveri Transport'))[3]!.includes('515.00'),
    (await cells('Kaveri Transport'))[3],
  );
  await row('Kaveri Transport').getByRole('button').click();
  await dialog.getByLabel('Another rate').fill('');
  await dialog.getByRole('button', { name: 'Use this' }).click();
  await closed();
  await row('Nandi Brokers').getByRole('button').click();
  await dialog.getByLabel('Next step').selectOption('ask_pan');
  await dialog.getByLabel('Note').fill('Mail sent');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await closed();
  check('the next step is in the list', await row('Nandi Brokers').getByText('Ask for the PAN').isVisible());

  // ---- the rates
  check(
    'the rates have to be confirmed',
    await seen('Compare these with the law before you rely on the result'),
  );
  await press('Check them now');
  await shot('rates');
  await page.getByRole('button', { name: 'Change Professional fees' }).click();
  await dialog.getByLabel('Others, %').fill('ten');
  check('letters are no rate', await seen('Enter a rate such as 10 or 0.1.'));
  await dialog.getByLabel('Others, %').fill('10');
  await dialog.getByLabel('Limit for the year').fill('80000');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await closed();
  check('a changed limit counts at once', (await cells('Rao Audit LLP'))[5]!.includes('Too much deducted'));
  await page.getByRole('button', { name: 'Change Professional fees' }).click();
  await dialog.getByRole('button', { name: 'Put back the usual ones' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await closed();
  await press('I have checked them');
  await page.getByText('Checked by a person.').waitFor();
  check('the confirmation is kept', true);

  // ---- months
  const months = page.getByRole('region', { name: 'Months' });
  const may = await months
    .getByRole('row')
    .filter({ hasText: /^\s*May 2026/ })
    .innerText();
  check(
    'May is paid, and late',
    may.includes('07 Jun 2026') && may.includes('6,000.00 late'),
    may.replace(/\s+/g, ' '),
  );

  // ---- export, finish
  const files = await downloads(3, () => press('Export'));
  const [m, p, l] = files.map((f) => parseCsv(f.content).slice(1)) as [string[][], string[][], string[][]];
  const paise = (rows: string[][], c: number) => rows.reduce((n, r) => n + Math.round(Number(r[c]) * 100), 0);
  check(
    'all three files agree with the totals',
    paise(p, 9) === T.expected &&
      paise(p, 10) === T.deducted &&
      paise(l, 11) === T.expected &&
      paise(m, 1) === T.deducted &&
      l.length === 12,
    `${paise(p, 9)} ${paise(l, 11)} ${paise(m, 1)}`,
  );
  await press('Mark as finished');
  await page.getByText('Finished', { exact: true }).waitFor();
  await row('Rao Audit LLP').getByRole('button').click();
  check(
    'a finished check cannot be changed',
    (await dialog.getByLabel('What is paid for?').isDisabled()) &&
      (await dialog.getByRole('button', { name: 'Use this' }).count()) === 0,
  );
  await dialog.getByRole('button', { name: 'Close' }).click();
  await press('Open again');
  await page.getByRole('button', { name: 'Mark as finished' }).waitFor();

  // ---- the list again, choices stay
  await page.getByRole('link', { name: 'Change files' }).click();
  await file.setInputFiles(paymentsFile());
  await seen(/^13 payments$/);
  await press('Check');
  await page.getByRole('region', { name: 'Result' }).waitFor();
  check(
    'choices, rates and notes stay with a new list',
    (await figure('Should be deducted')).includes(formatMinor(T.expected)) &&
      (await seen('Mail sent')) &&
      (await seen('Checked by a person.')),
  );

  // ---- approved invoices as the source
  await page.goto('/tools/invoice-to-accounting');
  await press('Enter by hand');
  await page.getByLabel('Supplier', { exact: true }).fill('Handwritten Audits');
  await page.getByLabel('Invoice number', { exact: true }).fill('H-1');
  await page.getByLabel('Invoice date', { exact: true }).fill('2026-06-10');
  await press('Add a line');
  await page.getByLabel('Description').fill('Audit');
  for (const f of ['Before tax', 'Amount before tax', 'Total'])
    await page.getByLabel(f, { exact: true }).fill('60000');
  await press('Approve');
  await page.getByRole('heading', { level: 1 }).getByText('Approved').waitFor();
  await page.goto(`${HOME}/new`);
  await page.getByText('Invoices approved here', { exact: true }).click();
  check('approved invoices are offered, also without a GSTIN', await seen('1 approved invoice in 2026-27'));
  await press('Check');
  await row('Handwritten Audits').waitFor();
  check(
    'and can be checked',
    (await cells('Handwritten Audits'))[1]!.includes('Suggested: Professional fees'),
    (await cells('Handwritten Audits'))[1],
  );
  await press('Delete');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('heading', { level: 1, name: 'TDS Assistant' }).waitFor();

  for (const [name, width, height] of [
    ['tablet', 820, 1180],
    ['phone', 390, 844],
    ['small-phone', 320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(HOME);
    await page.getByRole('link', { name: 'TDS 2026-27' }).waitFor();
    const list = await wide();
    await page.getByRole('link', { name: 'TDS 2026-27' }).click();
    await show.waitFor();
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    const result = await wide();
    await shot(`${name}-result`);
    await page.getByRole('button', { name: 'Change Contract work' }).click();
    const rates = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    await page.keyboard.press('Escape');
    await row('Kaveri Transport').getByRole('button').click();
    const one = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    await page.goto(`${HOME}/new`);
    await page.getByLabel('Tax year', { exact: true }).waitFor();
    check(
      `${name}: nothing sticks out sideways`,
      list <= 0 && result <= 0 && rates <= 0 && one <= 0 && (await wide()) <= 0,
      `${list} ${result} ${rates} ${one}`,
    );
  }
});
