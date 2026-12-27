/**
 * A guided session with Statement to Tally inside the running platform, in a real Chrome window, with synthetic
 * statements only. It uploads and clicks like a person, then checks every download with its own arithmetic in whole
 * paise, so a mistake in the tool's sums cannot hide itself.
 *
 *   npm run dev                                    (and npm run db:seed:demo once)
 *   node tests/manual/tool-01.mjs [a|b|c] [folder for screenshots and downloads]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const part = process.argv[2] ?? 'a';
const out = resolve(process.argv[3] ?? '.local-files/manual/tool-01', part);
mkdirSync(out, { recursive: true });
const SYN = 'statement-to-tally/tests/synthetic';
const login = JSON.parse(readFileSync('.local-files/demo/accounts.json', 'utf8'));
const paise = (v) => {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(
    String(v ?? '')
      .replace(/,/g, '')
      .trim() || '0',
  );
  if (!m) throw new Error(`not an amount: ${v}`);
  return BigInt(m[1] + m[2] + (m[3] ?? '').padEnd(2, '0'));
};
const rupees = (p) =>
  `${p < 0n ? '-' : ''}${(p < 0n ? -p : p) / 100n}.${String((p < 0n ? -p : p) % 100n).padStart(2, '0')}`;
const sum = (list) => list.reduce((a, b) => a + b, 0n);

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  [${detail}]`}`);
};
const csv = (text) => {
  const cells = text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g);
  const rows = [[]];
  for (const [whole, quoted, plain, end] of cells) {
    if (!whole) break;
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain ?? '');
    if (end !== ',') rows.push([]);
  }
  return rows.filter((r) => r.length > 1);
};

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [],
  outside = [],
  sent = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto('http://localhost:3001/sign-in');
await page.getByLabel('Email').fill(login.emails.owner);
await page.getByLabel('Password', { exact: true }).fill(login.password);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByRole('navigation', { name: 'Main' }).first().waitFor({ timeout: 60_000 });
await page.goto('http://localhost:3001/tools');
await page.getByRole('link', { name: 'Open' }).first().waitFor();
const tool = page.frameLocator('iframe');
const open = async () => {
  await page.goto('http://localhost:3001/tools/statement-to-tally');
  await tool.locator('#pick').waitFor({ timeout: 40_000 });
  await page.getByText('Opening the tool').waitFor({ state: 'detached' });
};
await open();
page.on('request', (r) => {
  if (!/^(http:\/\/(localhost|127\.0\.0\.1):3001\/|ws:\/\/localhost:3001\/|blob:|data:)/.test(r.url()))
    outside.push(r.url());
  // Opening the tool names the workspace and the company, and nothing else.
  const launch =
    /\/api\/launch\/statement-to-tally$/.test(r.url()) &&
    /^\{"workspaceId":"[0-9a-f-]{36}","companyId":"[0-9a-f-]{36}"\}$/.test(r.postData() ?? '');
  if (r.postData() && !launch) sent.push(`${r.method()} ${r.url()} ${r.postData().slice(0, 80)}`);
});
const shot = (n) => page.screenshot({ path: join(out, `${n}.png`) });
const back = async () => {
  if (await tool.locator('#review').evaluate((e) => e.classList.contains('show')))
    await tool.locator('#back').click();
};
const upload = async (file, waitFor = '#review.show') => {
  await back();
  await tool.locator('#file').setInputFiles(file);
  if (waitFor) await tool.locator(waitFor).first().waitFor({ timeout: 60_000 });
};
/** The side panel shows one part at a time; the downloads are under Export. */
const tab = (name) => tool.locator(`#tab-${name}`).click();
const save = async (button, name) => {
  await tab('export');
  const [d] = await Promise.all([page.waitForEvent('download'), tool.locator(button).click()]);
  const file = join(out, name ?? d.suggestedFilename());
  await d.saveAs(file);
  return { name: d.suggestedFilename(), text: readFileSync(file, 'utf8'), file };
};
/** The browser's own XML parser, so that a file which is not well formed fails here as it would in Tally. */
const xml = (text) =>
  page.evaluate((t) => {
    const d = new DOMParser().parseFromString(t, 'application/xml');
    if (d.querySelector('parsererror')) return { error: d.querySelector('parsererror').textContent };
    const v = (e, tag) => e.getElementsByTagName(tag)[0]?.textContent ?? '';
    return {
      report: v(d, 'REPORTNAME'),
      ledgers: [...d.getElementsByTagName('LEDGER')].map((l) => ({
        name: l.getAttribute('NAME'),
        group: v(l, 'PARENT'),
      })),
      vouchers: [...d.getElementsByTagName('VOUCHER')].map((x) => ({
        guid: v(x, 'GUID'),
        type: v(x, 'VOUCHERTYPENAME'),
        date: v(x, 'DATE'),
        narration: v(x, 'NARRATION'),
        entries: [...x.getElementsByTagName('ALLLEDGERENTRIES.LIST')].map((e) => ({
          ledger: v(e, 'LEDGERNAME'),
          amount: e.getElementsByTagName('AMOUNT')[e.getElementsByTagName('AMOUNT').length - 1].textContent,
          deemed: v(e, 'ISDEEMEDPOSITIVE'),
          own: [...e.children].find((c) => c.tagName === 'AMOUNT').textContent,
        })),
      })),
    };
  }, text);
/** Reads the downloads back and compares them with what the statement was made from. */
async function verify(label, want) {
  if (!(await tool.locator('#bank').inputValue())) await tool.locator('#bank').fill('Test Bank');
  const bank = await tool.locator('#bank').inputValue();
  const badge = (await tool.locator('#balBadge').textContent()).trim();
  const figs = (await tool.locator('#figs').innerText()).replace(/\s+/g, ' ');
  const rows = csv((await save('#dlCsv', `${label}.csv`)).text).slice(1);
  const debit = sum(rows.map((r) => paise(r[3]))),
    credit = sum(rows.map((r) => paise(r[4])));
  const wantDebit = sum(want.rows.map((r) => paise(r.debit.toFixed(2)))),
    wantCredit = sum(want.rows.map((r) => paise(r.credit.toFixed(2))));
  check(`${label}: transactions`, rows.length === want.rows.length, `${rows.length} of ${want.rows.length}`);
  check(
    `${label}: debit and credit totals`,
    debit === wantDebit && credit === wantCredit,
    `${rupees(debit)} / ${rupees(credit)}`,
  );
  const wrong = want.rows.filter((w, i) => {
    const r = rows[i];
    return (
      !r ||
      r[0].split('/').reverse().join('-') !== w.date ||
      paise(r[3]) !== paise(w.debit.toFixed(2)) ||
      paise(r[4]) !== paise(w.credit.toFixed(2)) ||
      paise(r[5]) !== paise(w.balance.toFixed(2))
    );
  });
  check(
    `${label}: date, amount and balance of every row`,
    !wrong.length,
    wrong.length ? `${wrong.length} wrong` : '',
  );
  const opening = paise(want.opening.toFixed(2)),
    closing = paise(want.closing.toFixed(2));
  check(
    `${label}: opening + credits - debits = closing`,
    opening + credit - debit === closing,
    `${rupees(opening)} -> ${rupees(closing)}`,
  );
  const shown = (p) => figs.replace(/,/g, '').includes(rupees(p < 0n ? -p : p));
  check(`${label}: both balances are on the screen`, shown(opening) && shown(closing), badge);
  check(`${label}: badge says balanced`, /Balanced/.test(badge), badge);
  const masters = await xml((await save('#dlLedgers', `${label}-ledgers.xml`)).text);
  const file = await save('#dlVouchers', `${label}-vouchers.xml`);
  const v = await xml(file.text);
  check(
    `${label}: both XML files are well formed`,
    !masters.error && !v.error,
    masters.error ?? v.error ?? `${masters.ledgers?.length} ledgers, ${v.vouchers?.length} vouchers`,
  );
  if (masters.error || v.error) return { rows, v, masters, bank };
  check(`${label}: one voucher per transaction`, v.vouchers.length === rows.length);
  check(
    `${label}: every voucher adds up to zero`,
    v.vouchers.every((x) => x.entries.length === 2 && sum(x.entries.map((e) => paise(e.own))) === 0n),
  );
  const side = v.vouchers.map((x) => paise(x.entries.find((e) => e.ledger === bank).own)); // Tally: negative is debit
  check(
    `${label}: bank ledger moves by exactly the statement`,
    sum(side.filter((n) => n < 0n)) === -credit && sum(side.filter((n) => n > 0n)) === debit,
  );
  check(
    `${label}: types and dates`,
    v.vouchers.every(
      (x, i) =>
        (x.type === 'Contra' || x.type === (paise(rows[i][3]) > 0n ? 'Payment' : 'Receipt')) &&
        x.date === want.rows[i].date.replace(/-/g, ''),
    ),
  );
  check(`${label}: no voucher id twice`, new Set(v.vouchers.map((x) => x.guid)).size === v.vouchers.length);
  const made = new Set(masters.ledgers.map((l) => l.name));
  const used = new Set(v.vouchers.flatMap((x) => x.entries.map((e) => e.ledger)).filter((l) => l !== bank));
  check(
    `${label}: every ledger in use is in the ledgers file`,
    [...used].every((l) => made.has(l)),
    [...used].filter((l) => !made.has(l)).join(', '),
  );
  return { rows, v, masters, bank, file };
}
const statements = JSON.parse(readFileSync(`${SYN}/expected.json`, 'utf8')).statements;
const inputs = JSON.parse(readFileSync(`${SYN}/inputs/expected.json`, 'utf8'));

if (part === 'a') {
  for (const f of [
    'sbi-new.pdf',
    'hdfc.pdf',
    'icici-new.pdf',
    'canara-like.pdf',
    'overdraft.pdf',
    'pnb.pdf',
    'one-transaction.pdf',
    'table-stars.xlsx',
    'table-merged.csv',
    'table-drcr.xlsx',
    'table-serial.csv',
  ]) {
    const want = statements.find((s) => s.file === f);
    await upload(`${SYN}/${f}`);
    await verify(f, want);
    if (['sbi-new.pdf', 'table-stars.xlsx'].includes(f)) await shot(f);
  }
  await upload(`${SYN}/inputs/landscape.pdf`);
  await verify('landscape.pdf', inputs['landscape.pdf']);
  // The same account as text with | between the columns
  const s = statements.find((x) => x.file === 'table-stars.csv');
  const text = [
    'Demo Bank (fictional)',
    'Date|Narration|Debit|Credit|Balance',
    ...s.rows.map((r) =>
      [
        r.date.split('-').reverse().join('/'),
        r.narration,
        r.debit ? r.debit.toFixed(2) : '',
        r.credit ? r.credit.toFixed(2) : '',
        r.balance.toFixed(2),
      ].join('|'),
    ),
    '',
  ].join('\r\n');
  await upload({ name: 'statement.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await verify('statement.txt', s);
}

if (part === 'b') {
  // Editing, rules, duplicates, saved settings
  const want = statements.find((s) => s.file === 'icici-like.pdf');
  await upload(`${SYN}/icici-like.pdf`);
  const first = await verify('icici-like.pdf', want);
  const again = await save('#dlVouchers', 'again.xml');
  check(
    'exporting twice gives the same file, so Tally replaces instead of adding',
    again.text === first.file.text,
  );

  const row = tool.locator('#tb tr').first();
  await row.locator('.nar-in').fill('Rent for April & May <paid>');
  await row.locator('.nar-in').press('Enter');
  await row.locator('.led').fill('Office Rent & Rates');
  await row.locator('.led').press('Enter');
  await row.locator('.vt').selectOption('Contra');
  let v = await xml((await save('#dlVouchers', 'edited.xml')).text);
  check(
    'an edited narration, ledger and voucher type reach the XML, with & and < intact',
    v.vouchers[0].narration === 'Rent for April & May <paid>' &&
      v.vouchers[0].entries[0].ledger === 'Office Rent & Rates' &&
      v.vouchers[0].type === 'Contra',
    JSON.stringify([v.vouchers[0].narration, v.vouchers[0].entries[0].ledger, v.vouchers[0].type]),
  );
  await shot('edited');
  for (let i = 0; i < 6 && !(await tool.locator('#undo').isDisabled()); i++)
    await tool.locator('#undo').click();
  v = await xml((await save('#dlVouchers', 'undone.xml')).text);
  check(
    'undo brings back the first version',
    v.vouchers[0].narration === first.v.vouchers[0].narration &&
      v.vouchers[0].type === first.v.vouchers[0].type,
    v.vouchers[0].narration.slice(0, 60),
  );

  await tab('rules');
  await tool.locator('#addRule').click();
  await tool.locator('#rules .rule').last().locator('.rm').fill('HDFC BANK');
  await tool.locator('#rules .rule').last().locator('.rl').fill('Rule Ledger');
  await tab('ledgers');
  await tool.locator('#autoParty').uncheck(); // new statements start in Suspense, where rules apply
  await page.waitForTimeout(500);
  await upload(`${SYN}/icici-like.pdf`);
  await tab('rules');
  await tool.locator('#runRules').click();
  const rows = csv((await save('#dlCsv', 'rules.csv')).text).slice(1);
  const hit = rows.filter((r) => /hdfc bank/i.test(r[1]));
  check(
    'a rule sets the ledger of every row that contains its text',
    hit.length > 0 &&
      hit.every((r) => r[6] === 'Rule Ledger') &&
      rows.every((r) => r[6] !== 'Rule Ledger' || /hdfc bank/i.test(r[1])),
    `${hit.length} rows`,
  );

  // Tick some rows and set them together
  await tool.locator('#filter').selectOption('cr');
  await tool.locator('#all').check();
  await tool.locator('#bulkLedger').fill('All Deposits');
  await tool.locator('#bulkApply').click();
  const bulk = csv((await save('#dlCsv', 'bulk.csv')).text).slice(1);
  check(
    'a ledger for ticked rows changes only those rows',
    bulk.every((r) => (r[6] === 'All Deposits') === paise(r[4]) > 0n),
    `${bulk.filter((r) => r[6] === 'All Deposits').length} rows`,
  );
  await tool.locator('#filter').selectOption('all');

  // Duplicates: ten of these vouchers are already in Tally
  const keep =
    first.file.text.split('<TALLYMESSAGE').slice(0, 11).join('<TALLYMESSAGE') +
    first.file.text.slice(first.file.text.lastIndexOf('</REQUESTDATA>'));
  writeFileSync(join(out, 'in-tally.xml'), keep);
  await tool.locator('#tallyFile').setInputFiles(join(out, 'in-tally.xml'));
  await page.waitForTimeout(1200);
  const note = await tool.locator('#tallyNote').textContent();
  const left = await xml((await save('#dlVouchers', 'without-duplicates.xml')).text);
  check(
    'transactions that are already in Tally are left out',
    left.vouchers.length === first.v.vouchers.length - 10,
    `${left.vouchers.length} of ${first.v.vouchers.length}; ${note.trim()}`,
  );
  await shot('duplicates');

  // Saved in this browser, and only here
  await page.waitForTimeout(500);
  await open();
  const kept = await tool
    .locator('body')
    .evaluate(() => ({ keys: Object.keys(localStorage), all: JSON.stringify(localStorage) }));
  check('rules survive a reload', kept.all.includes('Rule Ledger'), kept.keys.join(', '));
  check(
    'no transaction is saved in the browser',
    !first.rows.some((r) => kept.all.includes(r[1])),
    `${first.rows.length} narrations looked for`,
  );
  const cookie = await tool.locator('body').evaluate(() => document.cookie);
  check('the tool page holds no sign-in', cookie === '', cookie);

  // Two statements of one account, joined
  const half = (from, to) =>
    [
      'Date,Narration,Debit,Credit,Balance',
      ...want.rows
        .slice(from, to)
        .map((r) =>
          [
            r.date.split('-').reverse().join('/'),
            `"${r.narration}"`,
            r.debit || '',
            r.credit || '',
            r.balance.toFixed(2),
          ].join(','),
        ),
      '',
    ].join('\n');
  await upload([
    { name: 'april.csv', mimeType: 'text/csv', buffer: Buffer.from(half(0, 25)) },
    { name: 'may.csv', mimeType: 'text/csv', buffer: Buffer.from(half(20, 40)) },
  ]);
  const joined = csv((await save('#dlCsv', 'joined.csv')).text).slice(1);
  check(
    'two files that overlap by five rows are joined without repeating them',
    joined.length === 40,
    `${joined.length} rows`,
  );
}

if (part === 'c') {
  // Scans, locked and broken files
  const message = async (label, file, expected) => {
    await back();
    await tool.locator('#file').setInputFiles(file);
    await tool
      .locator('#msg')
      .filter({ hasText: expected })
      .waitFor({ timeout: 30_000 })
      .catch(() => {});
    const said = (await tool.locator('#msg').innerText()).trim();
    check(`${label}: one clear sentence`, expected.test(said), said.slice(0, 150));
  };
  await message('damaged.pdf', `${SYN}/inputs/damaged.pdf`, /damaged or incomplete/);
  await message('empty file', { name: 'empty.csv', mimeType: 'text/csv', buffer: Buffer.alloc(0) }, /empty/);
  await message(
    'picture',
    {
      name: 'photo.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
    },
    /picture/,
  );
  await message(
    'program renamed to xlsx',
    {
      name: 'x.xlsx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300, 7)]),
    },
    /not a PDF, Excel or CSV/,
  );
  await shot('message');
  await upload(
    {
      name: 'letters.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Dear customer,\nthank you for banking with us.\n'),
    },
    null,
  );
  await page.waitForTimeout(2500);
  const state = await tool.locator('body').evaluate(() => ({
    mapping: !document.getElementById('mapping').hidden,
    review: document.getElementById('review').classList.contains('show'),
    msg: document.getElementById('msg').innerText,
  }));
  check(
    'a file without a table never reaches the export',
    !state.review,
    JSON.stringify(state).slice(0, 200),
  );
  if (state.mapping) await tool.locator('#mapCancel').click();

  await upload(`${SYN}/password-protected.pdf`, '#pw.show');
  await tool.locator('#pwd').fill('wrong');
  await tool.locator('#pw button').click();
  await tool
    .locator('#msg')
    .filter({ hasText: /did not open/ })
    .waitFor();
  check('a wrong password is explained and can be tried again', true, await tool.locator('#msg').innerText());
  await tool.locator('#pwd').fill('test123');
  await tool.locator('#pw button').click();
  await tool.locator('#review.show').waitFor();
  await verify(
    'password-protected.pdf',
    statements.find((s) => s.file === 'password-protected.pdf'),
  );

  await upload(`${SYN}/inputs/two-accounts.pdf`, '[data-acct]');
  const accounts = await tool.locator('[data-acct]').allInnerTexts();
  check('a file with two accounts asks which one', accounts.length === 3, accounts.join(' | '));
  check(
    'no finished progress bar stays next to the question',
    (await tool.locator('#prog').isHidden()) && (await tool.locator('#cancelRead').isHidden()),
  );
  await shot('two-accounts');
  await tool.locator('[data-acct="all"]').click();
  await tool.locator('#review.show').waitFor();
  check(
    'the next account is one click away',
    await tool.locator('#nextAcct').isVisible(),
    await tool.locator('#nextAcct').innerText(),
  );

  // Column names that no bank uses, but numbers that prove themselves
  const map = JSON.parse(readFileSync(`${SYN}/expected-mapping.json`, 'utf8'));
  await upload(`${SYN}/mapping-unknown.pdf`);
  const figures = (await tool.locator('#figs').innerText()).replace(/,/g, '');
  const unknown = csv((await save('#dlCsv', 'mapping-unknown.csv')).text).slice(1);
  check(
    'unknown column names are read from the arithmetic',
    unknown.length === map.rows &&
      figures.includes(map.opening.toFixed(2)) &&
      figures.includes(map.closing.toFixed(2)),
    `${unknown.length} rows, ${map.opening} -> ${map.closing}`,
  );

  // Day and month could be either way round: the person decides in Adjust reading
  await upload(`${SYN}/mapping-ambiguous.pdf`, '#mapping:not([hidden])');
  check(
    'an ambiguous statement opens Adjust reading instead of guessing',
    /ambiguous/i.test(await tool.locator('#mapWhy').innerText()),
    await tool.locator('#mapWhy').innerText(),
  );
  await tool.locator('#mapOpts select[data-opt="dateOrder"]').selectOption('dmy');
  await tool
    .locator('#mapBadge')
    .filter({ hasText: `${map.ambiguous.rows} of ${map.ambiguous.rows}` })
    .waitFor();
  await shot('mapping');
  await tool.locator('#mapUse').click();
  await tool.locator('#review.show').waitFor();
  const chosen = csv((await save('#dlCsv', 'mapping-ambiguous.csv')).text).slice(1);
  check(
    'the chosen date order is used',
    chosen.length === map.ambiguous.rows &&
      chosen[0][0] === map.ambiguous.first.split('-').reverse().join('/'),
    chosen[0][0],
  );
  await upload(`${SYN}/mapping-ambiguous.pdf`);
  check(
    'the next statement with this layout is read with the saved profile, without a question',
    await tool.locator('#mapping').isHidden(),
    await tool.locator('#toast').innerText(),
  );
  await tool.locator('body').evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => /profile/i.test(k))
      .forEach((k) => localStorage.removeItem(k)),
  );

  await upload(`${SYN}/scanned.pdf`, '#ocrGo');
  const scan = JSON.parse(readFileSync(`${SYN}/expected-scanned.json`, 'utf8'));
  const start = Date.now();
  await tool.locator('#ocrGo').click();
  await tool.locator('#review.show, #mapping:not([hidden])').first().waitFor({ timeout: 90_000 });
  if (await tool.locator('#mapping').isVisible()) await tool.locator('#mapUse').click();
  await tool.locator('#review.show').waitFor();
  if (!(await tool.locator('#bank').inputValue())) await tool.locator('#bank').fill('Scan Bank');
  const got = csv((await save('#dlCsv', 'scanned.csv')).text).slice(1);
  const w = Array.isArray(scan) ? scan[0] : scan;
  const right = w.rows.filter(
    (r, i) =>
      got[i] &&
      paise(got[i][3]) === paise(r.debit.toFixed(2)) &&
      paise(got[i][4]) === paise(r.credit.toFixed(2)) &&
      paise(got[i][5]) === paise(r.balance.toFixed(2)) &&
      got[i][0].split('/').reverse().join('-') === r.date,
  ).length;
  check(
    'scanned.pdf (OCR): every date, amount and balance',
    right === w.rows.length && got.length === w.rows.length,
    `${right} of ${w.rows.length} right, ${got.length} read, ${((Date.now() - start) / 1000).toFixed(1)} s`,
  );
  const warns = `${await tool.locator('#balBadge').innerText()} ${await tool.locator('#check').innerText()}`;
  check(
    'a scan asks the person to check every row',
    /check every row|OCR/i.test(warns),
    warns.replace(/\s+/g, ' ').slice(0, 160),
  );
  await shot('scanned');
  const o = await xml((await save('#dlVouchers', 'scanned-vouchers.xml')).text);
  check(
    'scanned.pdf: vouchers add up',
    !o.error && o.vouchers.every((x) => sum(x.entries.map((e) => paise(e.own))) === 0n),
    `${o.vouchers?.length} vouchers`,
  );

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole('button', { name: 'Collapse menu' }).click();
  await page.waitForTimeout(500);
  const cut = await tool.locator('#tablebox').evaluate((e) => e.scrollWidth - e.clientWidth);
  check('with the menu hidden, the whole table fits on a laptop screen', cut <= 1, `${cut}px hidden`);
  await shot('wide');
  await page.getByRole('button', { name: 'Expand menu' }).click();
  for (const [name, width, height] of [
    ['tablet', 820, 1100],
    ['phone', 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await shot(name);
    const wide = await tool
      .locator('body')
      .evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name}: the page does not scroll sideways`, wide <= 0, `${wide}px`);
  }
}

check('nothing was sent from the page', !sent.length, sent.join(', '));
check('no other server was contacted', !outside.length, [...new Set(outside)].join(', '));
check('no error in the console', !errors.length, errors.join(' | ').slice(0, 300));
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1));
console.log(`\n${results.filter((r) => r.ok).length} of ${results.length} checks passed. Files: ${out}`);
await browser.close();
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
