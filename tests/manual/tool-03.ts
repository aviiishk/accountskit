/**
 * A guided session with the GST Reconciliation Assistant in the running platform, with invented files only.
 *
 *   npm run dev
 *   node tests/manual/tool-03.ts [folder for screenshots and downloads]
 */
import { formatMinor, parseCsv } from '@accountskit/accounting';
import {
  counted,
  GST_CASES,
  gstr2bExcel,
  gstr2bJson,
  registerExcel,
  taxIn,
  type Found,
} from '../e2e/gst-files.ts';
import { guided } from './session.ts';

const HOME = '/tools/gst-reconciliation';
const NAMES: Record<Found, string> = {
  match: 'Matched',
  different: 'Different',
  possible: 'Possible match',
  books: 'Only in the books',
  portal: 'Only in GSTR-2B',
};
await guided('tool-03', async ({ page, check, shot, press, wide, downloads, errors }) => {
  const total = GST_CASES.length;
  const open = total - counted('match');
  const portal = page.getByLabel('GSTR-2B file');
  const register = page.getByLabel('Purchase register', { exact: true });
  const show = page.getByLabel('Show', { exact: true });
  const options = () => show.locator('option').allInnerTexts();
  const cell = (label: string) =>
    page.getByRole('region', { name: 'Result' }).locator('div', { hasText: label }).first().innerText();
  const seen = (text: string) =>
    page
      .getByText(text)
      .waitFor()
      .then(
        () => true,
        () => false,
      );
  const expectResult = async (what: string) => {
    const got = await options();
    const right = (Object.keys(NAMES) as Found[]).every((f) => got.includes(`${NAMES[f]} (${counted(f)})`));
    check(
      `${what}: every kind has the expected number`,
      right && got[0] === `To check (${open})`,
      got.join(', '),
    );
    const texts = [await cell('GST in the books'), await cell('GST in GSTR-2B'), await cell('Difference')];
    const want = [taxIn('books'), taxIn('portal'), taxIn('books') - taxIn('portal')].map(formatMinor);
    check(
      `${what}: tax on both sides`,
      texts.every((t, i) => t.includes(want[i]!)),
      want.join(', '),
    );
  };

  await page.goto('/tools');
  await page.locator('a[href="/tools/gst-reconciliation"]').first().click();
  await page.getByRole('heading', { level: 1, name: 'GST Reconciliation Assistant' }).waitFor();
  await shot('empty');
  await page.getByRole('link', { name: 'New comparison' }).click();
  await page.getByRole('heading', { level: 1, name: 'New comparison' }).waitFor();

  // ---- wrong files
  const wrong = async (file: { name: string; mimeType: string; buffer: Buffer }, text: string | RegExp) => {
    await portal.setInputFiles(file);
    await page.getByRole('alert').getByText(text).waitFor();
    check(
      `${file.name} is refused with a reason`,
      true,
      await page.getByRole('alert').filter({ hasText: text }).innerText(),
    );
  };
  const json = (name: string, content: string) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
  await wrong(json('damaged.json', '{"data":'), /damaged/);
  await wrong(json('other.json', '{"b2b":1}'), /not a GSTR-2B file/);
  await wrong(json('summary.json', '{"data":{"itcsumm":{}}}'), /only the summary/);
  await wrong(registerExcel(), /not a GSTR-2B file/);
  await wrong(
    { ...registerExcel(), name: 'broken.xlsx', buffer: Buffer.from('PK broken') },
    /damaged|not a GSTR-2B/,
  );

  // ---- JSON and a register from Tally
  await portal.setInputFiles(gstr2bJson());
  await page.getByText('37 invoices and notes').waitFor();
  check('the month comes from the file', (await page.getByLabel('Month').inputValue()) === '2026-11');
  check(
    'what is not compared is named',
    await page.getByText('Not compared: 1 for imported goods').isVisible(),
  );
  check('without invoices there is a hint', await seen('No approved invoice with a GSTIN on these days'));
  await page.getByText('A purchase register', { exact: true }).click();
  await register.setInputFiles(registerExcel());
  await page.getByText(/documents? read/).waitFor();
  await page.getByText('Left out: 1 purchase without a GSTIN').waitFor();
  await press('Check columns');
  const number = await page.getByLabel('Supplier invoice number').locator('option:checked').innerText();
  check(
    "the supplier's invoice number is taken, not the voucher number",
    number.startsWith('Supplier Invoice No.'),
    number,
  );
  await shot('new');
  await press('Compare');
  await page.getByRole('heading', { level: 1, name: 'November 2026' }).waitFor();
  await expectResult('JSON and Excel register');
  await shot('result');
  check(
    'a blocked credit is pointed out',
    await page.getByText('marks the credit of 1 document as not available').isVisible(),
  );

  // ---- one document
  await show.selectOption('different');
  await page.getByRole('button', { name: /132$/ }).click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  check('the difference is marked in the comparison', (await dialog.getByText('(different)').count()) >= 2);
  await shot('one-document');
  await dialog.getByLabel('Next step').selectOption('ask_supplier');
  await dialog.getByLabel('Note').fill('Mail sent on Monday');
  await dialog.getByRole('button', { name: 'Copy a message for the supplier' }).click();
  const message = await page.evaluate(() => navigator.clipboard.readText());
  check(
    'the message names the document and both amounts',
    /132 of 21-11-2026: our copy says taxable 4,300\.00.*GSTR-2B has.*4,800\.00/s.test(message),
    message.split('\n')[4],
  );
  await dialog.getByRole('button', { name: 'Save' }).click();
  await dialog.waitFor({ state: 'hidden' });
  check(
    'the next step is in the list',
    await page
      .getByRole('row')
      .filter({ hasText: 'Mail sent on Monday' })
      .getByText('Ask the supplier')
      .isVisible(),
  );
  await show.selectOption('possible');
  await page.getByRole('button', { name: '134' }).click();
  await dialog.getByRole('button', { name: 'Yes, the same' }).click();
  await dialog.waitFor({ state: 'hidden' });
  check(
    'a confirmed pair leaves the suggestions',
    (await options()).includes('Possible match (0)') &&
      (await options()).includes(`Different (${counted('different') + 1})`),
  );
  await page.reload();
  await page.getByRole('heading', { level: 1, name: 'November 2026' }).waitFor();
  check(
    'decisions are still there after a reload',
    (await options()).includes('Possible match (0)') &&
      (await page.getByText('Mail sent on Monday').isVisible()),
  );

  // ---- search, export
  await show.selectOption('all');
  await page.getByRole('searchbox').fill('nandi');
  await page.waitForTimeout(300);
  const nandi = GST_CASES.filter((c) => c.supplier.startsWith('Nandi')).length;
  check('the search finds a supplier', (await page.getByRole('row').count()) === nandi + 1, nandi);
  const files = await downloads(2, () => press('Export'));
  const rows = parseCsv(files[0]!.content)
    .slice(1)
    .filter((r) => r.length > 5);
  const sum = (c: number) => rows.reduce((n, r) => n + Math.round(Number(r[c]! || 0) * 100), 0);
  check('the export has every document', rows.length === total, `${rows.length} in ${files[0]!.name}`);
  check(
    'its columns add up to the tax on both sides',
    sum(7) + sum(8) + sum(9) === taxIn('books') && sum(14) + sum(15) + sum(16) === taxIn('portal'),
    `${sum(7) + sum(8) + sum(9)} and ${sum(14) + sum(15) + sum(16)}`,
  );
  check('it has the notes', files[0]!.content.includes('Ask the supplier,Mail sent on Monday'));

  // ---- finish, and the lock
  await press('Mark as finished');
  await page.getByText('Finished', { exact: true }).waitFor();
  await page.getByRole('searchbox').fill('133');
  await page.getByRole('button', { name: /133$/ }).click();
  check(
    'a finished comparison cannot be changed',
    (await dialog.getByLabel('Note').isDisabled()) &&
      (await dialog.getByRole('button', { name: 'Save' }).count()) === 0,
  );
  await dialog.getByRole('button', { name: 'Close' }).click();
  await press('Open again');
  await page.getByRole('button', { name: 'Mark as finished' }).waitFor();

  // ---- the same month from Excel: notes stay
  await page.getByRole('link', { name: 'Change files' }).click();
  await page.getByRole('heading', { level: 1, name: /Change the files/ }).waitFor();
  await portal.setInputFiles(gstr2bExcel());
  await page.getByText('GSTR2B_Nov.xlsx').waitFor();
  await page.getByText('37 invoices and notes').first().waitFor();
  await press('Compare');
  await page.getByRole('heading', { level: 1, name: 'November 2026' }).waitFor();
  await show.waitFor();
  const after = await options();
  check(
    'the Excel file gives the same result, with the decisions kept',
    after.includes(`Matched (${counted('match')})`) &&
      after.includes('Possible match (0)') &&
      after.includes(`Only in GSTR-2B (${counted('portal')})`),
    after.join(', '),
  );
  await page.getByText('Mail sent on Monday').waitFor();
  check('the notes are kept too', true);

  // ---- two windows
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: /133$/ }).click();
  await other.getByRole('dialog').getByLabel('Note').fill('from the second window');
  await other.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await other.getByText('from the second window').first().waitFor();
  await other.close();
  await page.getByRole('button', { name: /135$/ }).click();
  await dialog.getByLabel('Note').fill('mine');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await dialog.getByText('This was not saved').waitFor();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByText('Someone else changed this').waitFor();
  await press('Load it again');
  await page.getByText('from the second window').first().waitFor();
  check('a change from another window is not overwritten', true);
  errors.splice(0, errors.length, ...errors.filter((e) => !/409/.test(e))); // the refusal was asked for

  // ---- a register with column names that nobody knows
  await page.goto(`${HOME}/new`);
  await portal.setInputFiles(gstr2bJson());
  await page.getByText('A purchase register', { exact: true }).click();
  await register.setInputFiles({
    name: 'odd.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Who,Tax id,Paper,When,Base,Central,State\nX,27AABCS1429B1Z' + 'U,1,05/11/2026,10,1,1\n',
    ),
  });
  await page.getByText('Not found in this file').waitFor();
  check('missing columns are asked for', await page.getByRole('button', { name: 'Compare' }).isDisabled());
  await shot('columns');
  for (const [label, column] of [
    ['Supplier GSTIN', '1'],
    ['Supplier invoice number', '2'],
    ['Invoice date', '3'],
    ['CGST', '5'],
    ['Taxable amount', '4'],
  ] as const)
    await page.getByLabel(label, { exact: true }).selectOption(column);
  check(
    'with the columns chosen the row is read, and the list stays open',
    (await seen('1 document read')) && (await page.getByLabel('CGST', { exact: true }).isVisible()),
  );

  // ---- invoices approved in the platform
  const c = GST_CASES[0]!;
  await page.goto('/tools/invoice-to-accounting');
  await press('Enter by hand');
  await page.getByLabel('Supplier', { exact: true }).fill(c.supplier);
  await page.getByLabel('Supplier GSTIN').fill(c.gstin);
  await page.getByLabel('Invoice number', { exact: true }).fill(c.books!.number);
  await page
    .getByLabel('Invoice date', { exact: true })
    .fill(`2026-11-${String(c.books!.day).padStart(2, '0')}`);
  await press('Add a line');
  await page.getByLabel('Description').fill('Paper');
  const plain = (n: number) => (n / 100).toFixed(2);
  await page.getByLabel('Before tax', { exact: true }).fill(plain(c.books!.taxable));
  await page.getByLabel('Amount before tax').fill(plain(c.books!.taxable));
  await page.getByLabel('CGST', { exact: true }).fill(plain(c.books!.tax / 2));
  await page.getByLabel('SGST or UTGST', { exact: true }).fill(plain(c.books!.tax / 2));
  await page.getByLabel('Total', { exact: true }).fill(plain(c.books!.taxable + c.books!.tax));
  await press('Approve');
  await page.getByRole('heading', { level: 1 }).getByText('Approved').waitFor();
  await page.goto(`${HOME}/new`);
  await portal.setInputFiles(gstr2bJson());
  check('an approved invoice is offered', await seen('1 approved invoice with a GSTIN'));
  await press('Compare');
  await show.waitFor();
  const own = await options();
  check(
    'it is matched with GSTR-2B',
    own.includes('Matched (1)') && own.includes('Only in GSTR-2B (36)'),
    own.join(', '),
  );
  await press('Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('heading', { level: 1, name: 'GST Reconciliation Assistant' }).waitFor();
  check(
    'a deleted comparison leaves the list',
    (await page.getByRole('link', { name: 'November 2026' }).count()) === 1,
  );

  // ---- screens
  await page.goto(HOME);
  await page.getByRole('link', { name: 'November 2026' }).waitFor();
  await shot('list');
  for (const [name, width, height] of [
    ['tablet', 820, 1180],
    ['phone', 390, 844],
    ['small-phone', 320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(HOME);
    await page.getByRole('link', { name: 'November 2026' }).waitFor();
    const list = await wide();
    await page.getByRole('link', { name: 'November 2026' }).click();
    await show.waitFor();
    const result = await wide();
    await shot(`${name}-result`);
    await page.getByRole('button', { name: /133$/ }).click();
    await dialog.waitFor();
    const one = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    await page.screenshot({ path: `.local-files/manual/tool-03/${name}-document.png` });
    await page.goto(`${HOME}/new`);
    await page.getByRole('heading', { level: 1, name: 'New comparison' }).waitFor();
    check(
      `${name}: nothing sticks out sideways`,
      list <= 0 && result <= 0 && one <= 0 && (await wide()) <= 0,
      `${list} ${result} ${one}`,
    );
  }
});
