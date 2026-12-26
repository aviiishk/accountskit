/**
 * A guided session with Bank Reconciliation in the running platform, with invented files only.
 *
 *   npm run dev
 *   node tests/manual/tool-04.ts [folder for screenshots and downloads]
 */
import { formatMinor, parseCsv } from '@accountskit/accounting';
import { CLOSING, ledgerFile, MONTHS, NOVEMBER, statementFile } from '../e2e/bank-files.ts';
import { guided } from './session.ts';

const HOME = '/tools/bank-reconciliation';
await guided('tool-04', async ({ page, check, shot, press, wide, downloads, errors }) => {
  const statement = page.getByLabel('Bank statement', { exact: true });
  const ledger = page.getByLabel('Bank ledger', { exact: true });
  const show = page.getByLabel('Show', { exact: true });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  const options = async () => (await show.locator('option').allInnerTexts()).join(', ');
  const figure = (label: string) =>
    page.getByRole('region', { name: 'Result' }).locator('div', { hasText: label }).first().innerText();
  const seen = (text: string | RegExp) =>
    page
      .getByText(text)
      .first()
      .waitFor()
      .then(
        () => true,
        () => false,
      );
  const csv = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  const row = (text: string) => page.getByRole('row').filter({ hasText: text });

  await page.goto('/tools');
  await page.locator(`a[href="${HOME}"]`).first().click();
  await page.getByRole('heading', { level: 1, name: 'Bank Reconciliation' }).waitFor();
  await shot('empty');
  await page.getByRole('link', { name: 'New reconciliation' }).click();

  // ---- files that do not work
  await statement.setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
  check('a PDF is refused with a reason', await seen('Choose an Excel or CSV file.'));
  await statement.setInputFiles(csv('one.csv', 'Date,Details,Amount\n01/11/2026,A,300\n02/11/2026,B,50\n'));
  check('a file without a direction is not guessed', await seen(/does not say which amounts went out/));
  await statement.setInputFiles(
    csv('broken.csv', 'Date,Narration,Debit,Credit,Balance\n04/11/2026,A,20,,80\n05/11/2026,B,10,,60\n'),
  );
  check('a balance that does not follow is named', await seen('Row 3: The balance does not follow'));

  // ---- October
  const money = (n: number) => formatMinor(n);
  await statement.setInputFiles(statementFile('october'));
  await page.getByText('2 entries, 06 Oct 2026').waitFor();
  check(
    'the opening balance is found in the statement',
    (await page.getByLabel('Balance before the first entry').first().inputValue()) === '250000.00',
  );
  await ledger.setInputFiles(ledgerFile('october'));
  check('the ledger is read', await seen('2 entries, 05 Oct 2026'));
  check(
    'the days are the whole month',
    (await page.getByLabel('From', { exact: true }).inputValue()) === '2026-10-01' &&
      (await page.getByLabel('To', { exact: true }).inputValue()) === '2026-10-31',
  );
  check(
    'nothing starts without a name for the account',
    await page.getByRole('button', { name: 'Compare' }).isDisabled(),
  );
  await page.getByLabel('Bank account', { exact: true }).fill('Example Bank');
  check(
    'both closing balances are shown before',
    (await seen(money(CLOSING.october.bank))) && (await seen(money(CLOSING.october.books))),
  );
  await press('Compare');
  await page.getByRole('heading', { level: 1, name: 'Example Bank, October 2026' }).waitFor();
  check(
    'October has 1 match and 2 open entries',
    (await options()).includes('To check (2)') && (await options()).includes('Matched (1)'),
    await options(),
  );
  check('October has no unexplained difference', (await figure('Unexplained')).includes('0.00'));
  await press('Mark as finished');
  await page.getByText('Finished', { exact: true }).waitFor();

  // ---- November, first without October
  await page.goto(`${HOME}/new`);
  await statement.setInputFiles(statementFile('november'));
  await ledger.setInputFiles(ledgerFile('november'));
  await page.getByLabel('Bank account', { exact: true }).fill('Example Bank');
  const carry = page.getByLabel('Still open from before');
  await page.getByText('2 open entries brought along').waitFor();
  check(
    'the last reconciliation of this account is suggested',
    (await carry.locator('option:checked').innerText()) === 'Example Bank, October 2026',
  );
  await shot('new');
  await carry.selectOption('');
  await press('Compare');
  await page.getByRole('heading', { level: 1, name: 'Example Bank, November 2026' }).waitFor();
  const missing = CLOSING.october.bank - CLOSING.october.books;
  check(
    'without the old entries the difference is named',
    await seen(`${money(missing)} cannot be explained`),
    money(missing),
  );
  await shot('unexplained');
  await page.getByRole('link', { name: 'Change files' }).click();
  await carry.selectOption({ label: 'Example Bank, October 2026' });
  await page.getByText('2 open entries brought along').waitFor();
  await press('Compare');
  await page.getByRole('region', { name: 'Result' }).waitFor();
  await page.getByText('cannot be explained').waitFor({ state: 'detached' });
  const n = NOVEMBER;
  const wanted = `To check (${n.possible + n.bank + n.books}), Possible match (${n.possible}), Only on the statement (${n.bank}), Only in the books (${n.books}), Matched (${n.match})`;
  check('every kind has the expected number', (await options()).startsWith(wanted), await options());
  check(
    'both balances are right',
    (await figure('Balance in the books')).includes(money(CLOSING.november.books)) &&
      (await figure('Balance on the statement')).includes(money(CLOSING.november.bank)),
  );
  check('nothing is left unexplained', /Unexplained\s+0\.00/.test(await figure('Unexplained')));
  await shot('result');
  await page.getByRole('searchbox').fill('000451');
  await show.selectOption('match');
  check(
    'the cheque of October is matched by its number',
    await row('CHQ PAID').getByText('Same reference number').isVisible(),
  );
  await page.getByRole('searchbox').fill('');

  // ---- decisions
  await show.selectOption('possible');
  await row('3 INSTRUMENTS').getByRole('button').click();
  await shot('suggestion');
  await dialog.getByRole('button', { name: 'Yes, match them' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await row('COURIER').getByRole('button').click();
  await dialog.getByRole('button', { name: 'No, keep them apart' }).click();
  await dialog.waitFor({ state: 'hidden' });
  const afterwards = await options();
  check(
    'after one of two candidates is refused, the other one is the match',
    afterwards.includes(`Matched (${n.match + 2})`) && afterwards.includes('Possible match (0)'),
    afterwards,
  );
  const apart = async () => {
    await show.selectOption('match');
    await row('COURIER').getByRole('button').click();
    await dialog.getByRole('button', { name: 'Take apart' }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  await apart();
  check('a match can be taken apart', (await options()).includes(`Matched (${n.match + 1})`));
  await show.selectOption('open');
  await row('COURIER').getByRole('checkbox').check();
  await row('INTEREST').getByRole('checkbox').check();
  check('unequal sums cannot be matched', await page.getByRole('button', { name: 'Match 2' }).isDisabled());
  await shot('selected');
  await row('INTEREST').getByRole('checkbox').uncheck();
  await row('Postage').getByRole('checkbox').check();
  await press('Match 2');
  await page.getByRole('region', { name: 'Selected entries' }).waitFor({ state: 'detached' });
  check(
    'entries can be matched by hand',
    (await options()).includes(`Matched (${n.match + 2})`),
    await options(),
  );
  await apart();
  check('also one that was made by hand', (await options()).includes(`Matched (${n.match + 1})`));
  check('no decision changes the balance', /Unexplained\s+0\.00/.test(await figure('Unexplained')));
  await show.selectOption('open');
  await row('SERVICE CHARGES').getByRole('button').click();
  await dialog.getByLabel('Next step').selectOption('enter');
  await dialog.getByLabel('Note').fill('with GST');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await dialog.waitFor({ state: 'hidden' });
  check(
    'the next step is in the list',
    await row('SERVICE CHARGES').getByText('Enter it in the books').isVisible(),
  );

  // ---- export
  const files = await downloads(3, () => press('Export'));
  const [entries, absent, reconciliation] = files.map((f) => parseCsv(f.content)) as [
    string[][],
    string[][],
    string[][],
  ];
  const paise = (t: string | undefined) => Math.round(Number(t || 0) * 100);
  const side = (c: number) => entries.slice(1).reduce((s, r) => s + paise(r[c]), 0);
  check(
    'the list of entries has both sides complete',
    side(5) === CLOSING.november.bank - CLOSING.october.bank - 1770 &&
      side(10) === CLOSING.november.books - CLOSING.october.books - 2_200_000,
    `${side(5)} ${side(10)}`,
  );
  const line = (t: string) => paise(reconciliation.find((r) => r[0]?.startsWith(t))?.[4]);
  const parts = [
    'Balance in the books',
    'Paid in the books',
    'Received in the books',
    'Received at the bank',
    'Paid by the bank',
  ].map(line);
  check(
    'the reconciliation statement adds up',
    parts.reduce((a, b) => a + b) === CLOSING.november.bank &&
      line('Balance on the statement') === CLOSING.november.bank &&
      line('Difference') === 0,
    parts.join(' + '),
  );
  check(
    'entries that the books lack are in a file of their own',
    absent.slice(1).some((r) => r[1] === 'SERVICE CHARGES' && r[3] === '590.00'),
    `${absent.length - 1}`,
  );

  // ---- the missing entries go on to Tool 01
  await page.goto('/tools/statement-to-tally');
  const tool = page.frameLocator('iframe');
  await tool.locator('#pick').waitFor();
  await page.getByText('Opening the tool').waitFor({ state: 'detached' });
  await tool
    .locator('input[type=file]')
    .first()
    .setInputFiles(csv('bank-not-in-books.csv', files[1]!.content));
  await tool.getByText('SERVICE CHARGES').first().waitFor();
  check('Statement to Tally reads that file', true);

  // ---- corrected books, notes stay
  await page.goto(HOME);
  await page.getByRole('link', { name: 'Example Bank, November 2026' }).click();
  await page.getByRole('link', { name: 'Change files' }).click();
  MONTHS.november.books.push({ day: 30, text: 'Bank Charges', amount: -590 });
  CLOSING.november.books -= 59_000;
  await ledger.setInputFiles(ledgerFile('november'));
  await page.getByText('37 entries, 01 Nov').waitFor();
  await press('Compare');
  await page.getByRole('region', { name: 'Result' }).waitFor();
  await show.selectOption('match');
  await page.getByRole('searchbox').fill('charges');
  await row('SERVICE CHARGES').waitFor();
  check(
    'after the books are corrected the entry matches, and its note is still there',
    await row('SERVICE CHARGES').getByText('with GST').isVisible(),
  );
  check('still nothing is unexplained', /Unexplained\s+0\.00/.test(await figure('Unexplained')));

  // ---- a balance that is typed wrong
  await page.getByRole('link', { name: 'Change files' }).click();
  await statement.setInputFiles(statementFile('november'));
  await page.getByText('33 entries, 01 Nov').waitFor();
  await page.getByLabel('Balance before the first entry').first().fill('100');
  check('a wrong opening balance is noticed', await seen(/The file says/));
  await page.getByLabel('Balance before the first entry').first().fill('1o0');
  check('letters in an amount are marked', await seen('Enter an amount such as 1250.50.'));

  // ---- screens
  for (const [name, width, height] of [
    ['tablet', 820, 1180],
    ['phone', 390, 844],
    ['small-phone', 320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(HOME);
    await page.getByRole('link', { name: 'Example Bank, November 2026' }).waitFor();
    const list = await wide();
    if (name === 'phone') await shot('phone-list');
    await page.getByRole('link', { name: 'Example Bank, November 2026' }).click();
    await show.waitFor();
    await row('INTEREST').getByRole('checkbox').check();
    const result = await wide();
    await shot(`${name}-result`);
    await row('INTEREST').getByRole('button').click();
    const one = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    await page.goto(`${HOME}/new`);
    await page.getByLabel('Bank account', { exact: true }).waitFor();
    check(
      `${name}: nothing sticks out sideways`,
      list <= 0 && result <= 0 && one <= 0 && (await wide()) <= 0,
      `${list} ${result} ${one}`,
    );
  }
  errors.splice(0, errors.length, ...errors.filter((e) => !/favicon/.test(e)));
});
