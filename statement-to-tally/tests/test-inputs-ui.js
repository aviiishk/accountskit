// Part 7 in the browser: what the page does with each kind of input. A file it cannot read says so in one
// plain sentence (never a blank screen or a freeze); a 220-page PDF shows its progress and can be cancelled; a
// PDF of two accounts offers a choice; several files of one account are joined; a text PDF with a scanned page
// says so; a statement with no balance column is "Unverified"; a zero-amount row is set to Skip. Made-up data;
// the PDF fixtures come from tests/make-inputs.py (see tests/test-inputs.js).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { t } = require('./lib/check');
const { launch } = require('./lib/browser');
const { serve } = require('./lib/server');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(__dirname, 'synthetic', 'inputs');
const OUT = path.join(__dirname, 'out', 'ui-inputs');
const SHOTS = path.join(__dirname, 'ui-screenshots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const money = v => v.toFixed(2);
const dmy = iso => iso.split('-').reverse().join('/');

// one account's statement as CSV: Date, Narration, Withdrawal, Deposit, Balance
function statement(file, { opening, month, n, seed, account = '1234567890123', zeroAt = -1, noBalance = false }) {
  let bal = opening, x = seed;
  const rnd = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
  const lines = [`A/c No : ${account}`, noBalance ? 'Date,Narration,Withdrawal,Deposit' : 'Date,Narration,Withdrawal,Deposit,Balance'];
  if (!noBalance) lines.push(`,Opening Balance,,,${money(opening)}`);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const d = `2026-${String(month).padStart(2, '0')}-${String(10 + i).padStart(2, '0')}`;
    if (i === zeroAt) { lines.push(`${dmy(d)},SMS CHARGES WAIVED,0.00,,${money(bal)}`); rows.push({ d, z: true }); continue; }
    const cr = rnd() < 0.4, amt = Math.round((100 + rnd() * 3000) * 100) / 100;
    bal = Math.round((bal + (cr ? amt : -amt)) * 100) / 100;
    lines.push(`${dmy(d)},UPI/TEST PERSON ${i}/${700 + i},${cr ? '' : money(amt)},${cr ? money(amt) : ''}${noBalance ? '' : ',' + money(bal)}`);
    rows.push({ d, bal });
  }
  fs.writeFileSync(path.join(OUT, file), lines.join('\r\n') + '\r\n');
  return { closing: bal, rows };
}

module.exports = async function run() {
  t.section('Input formats in the browser');
  if (!fs.existsSync(path.join(DIR, 'expected.json'))) {
    try { execFileSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(__dirname, 'make-inputs.py'), DIR], { stdio: 'pipe' }); }
    catch (e) { t.skip('input formats UI', 'could not generate the PDFs (python + reportlab + Pillow)'); return; }
  }
  const browser = await launch();
  if (!browser) { t.skip('input formats UI', 'no Chrome found (set CHROME_PATH)'); return; }
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve(ROOT);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const home = async () => { if (await page.$eval('#review', e => e.classList.contains('show'))) { await page.evaluate(() => scrollTo(0, 0)); await page.click('#back'); } };
  const choose = async (...files) => { await home(); await (await page.$('#file')).uploadFile(...files); };
  const said = () => page.$eval('#msg', e => ({ text: e.textContent.trim(), err: e.classList.contains('err'), plain: e.classList.contains('plain'), tip: getComputedStyle(e, '::after').content }));
  const waitMsg = re => page.waitForFunction(r => new RegExp(r).test(document.getElementById('msg').textContent), { timeout: 30000 }, re.source);
  const rowCount = () => page.$eval('#grid', e => +e.getAttribute('aria-rowcount') - 1);
  const oneSentence = s => (s.match(/[.!?](\s|$)/g) || []).length === 1;
  try {
    await page.goto(srv.url + 'index.html', { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear());

    // ---- files that are not statements, or damaged ----
    fs.writeFileSync(path.join(OUT, 'empty.csv'), '');
    fs.writeFileSync(path.join(OUT, 'photo.pdf'), Buffer.from([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]));
    fs.writeFileSync(path.join(OUT, 'tally-export.xml'), '<ENVELOPE><HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER><BODY></BODY></ENVELOPE>');
    for (const [file, re, what] of [[path.join(DIR, 'damaged.pdf'), /^This PDF is damaged or incomplete: download it again from net banking\.$/, 'a damaged PDF'],
      [path.join(OUT, 'empty.csv'), /^This file is empty: download the statement again from net banking\.$/, 'an empty file'],
      [path.join(OUT, 'photo.pdf'), /^This is a picture, not a statement file: download/, 'a picture named .pdf'],
      [path.join(OUT, 'tally-export.xml'), /^This is a Tally export, not a bank statement: open/, 'a Tally export']]) {
      await choose(file);
      await waitMsg(re);
      const m = await said();
      t.ok(`${what}: one plain sentence, one thing to do`, m.err && m.plain && m.tip === 'none' && oneSentence(m.text) && await page.$eval('#review', e => !e.classList.contains('show')), m.text);
    }
    await page.screenshot({ path: path.join(SHOTS, 'inputs-tally-export.png') });

    // ---- a wrong password ----
    const pw = path.join(__dirname, 'synthetic', 'password-protected.pdf');
    if (fs.existsSync(pw)) {
      await choose(pw);
      await page.waitForSelector('#pw.show', { timeout: 30000 });
      await page.type('#pwd', 'not-it');
      await page.click('#pw button[type=submit]');
      await waitMsg(/^That password did not open the PDF/);
      const m = await said();
      t.ok('a wrong password: said plainly, the prompt stays', m.plain && oneSentence(m.text) && await page.$eval('#pw', e => e.classList.contains('show')), m.text);
      await page.evaluate(() => { document.getElementById('pwd').value = ''; document.getElementById('pw').classList.remove('show'); });
    }

    // ---- 220 pages: progress, Cancel, then the whole read ----
    const big = path.join(DIR, 'big-220-pages.pdf');
    const exp = JSON.parse(fs.readFileSync(path.join(DIR, 'expected.json'), 'utf8'));
    await choose(big);
    await page.waitForFunction(() => /Reading page (\d+) of 220/.test(document.getElementById('msg').textContent) && !document.getElementById('prog').hidden, { timeout: 30000 });
    t.ok('220 pages: "Reading page n of 220" with a progress bar and Cancel', await page.$eval('#cancelRead', e => !e.hidden));
    await page.click('#cancelRead');
    await waitMsg(/^Stopped\./);
    await sleep(1500);
    t.ok('…Cancel stops it: no review, the page answers', await page.$eval('#review', e => !e.classList.contains('show')) && await page.evaluate(() => 1 + 1) === 2);
    const t0 = Date.now();
    await choose(big);
    await page.waitForSelector('#review.show', { timeout: 120000 });
    t.eq(`…read again to the end: ${exp['big-220-pages.pdf'].rows.length} rows (${Date.now() - t0} ms)`, await rowCount(), exp['big-220-pages.pdf'].rows.length);

    // ---- one PDF, two accounts ----
    await choose(path.join(DIR, 'two-accounts.pdf'));
    await page.waitForSelector('#msg.choose [data-acct]', { timeout: 30000 });
    const opts = await page.$$eval('#msg [data-acct]', b => b.map(x => x.textContent));
    t.ok('two accounts in one PDF: a choice of each, or all', opts.length === 3 && /ending 0123 · 24 rows/.test(opts[0]) && /ending 0456 · 20 rows/.test(opts[1]) && /^All 2/.test(opts[2]), opts.join(' | '));
    await page.screenshot({ path: path.join(SHOTS, 'inputs-two-accounts.png') });
    await page.click('#msg [data-acct="all"]');
    await page.waitForSelector('#review.show');
    t.ok('…"All": the first account, then "Next account"', (await rowCount()) === 24 && await page.$eval('#nextAcct', e => !e.hidden && /ending 0456/.test(e.textContent)));
    await page.click('#nextAcct');
    await page.waitForFunction(() => +document.getElementById('grid').getAttribute('aria-rowcount') - 1 === 20);
    t.ok('…the second account', /green/.test(await page.$eval('#balBadge', e => e.className)) && await page.$eval('#nextAcct', e => e.hidden));

    // ---- several files of one account ----
    const jan = statement('jan.csv', { opening: 20000, month: 1, n: 8, seed: 3 });
    const feb = statement('feb.csv', { opening: jan.closing, month: 2, n: 6, seed: 4 });
    await choose(path.join(OUT, 'feb.csv'), path.join(OUT, 'jan.csv'));
    await page.waitForSelector('#review.show', { timeout: 30000 });
    t.ok('two files of one account: joined in date order, balanced', (await rowCount()) === 14 && /green/.test(await page.$eval('#balBadge', e => e.className)) && /^01\/01|^10\/01/.test(await page.$eval('#tb tr td.d', e => e.textContent)), await page.$eval('#balBadge', e => e.textContent));
    statement('other.csv', { opening: 500, month: 3, n: 4, seed: 9, account: '9876543210456' });
    await choose(path.join(OUT, 'jan.csv'), path.join(OUT, 'other.csv'));
    await waitMsg(/different accounts/);
    t.ok('…files of two accounts: refused in one sentence', (await said()).plain && oneSentence((await said()).text), (await said()).text);

    // ---- a text PDF with a scanned page ----
    await choose(path.join(DIR, 'mixed-scanned.pdf'));
    await page.waitForSelector('#review.show', { timeout: 30000 });
    const ch = await page.$eval('#check', e => e.textContent);
    t.ok('a scanned page in a text PDF: named, with "Read every page with OCR"', /Page 2 is scanned images/.test(ch) && !!(await page.$('#ocrAll')), ch);

    // ---- no balance column; a zero-amount row ----
    statement('nobal.csv', { opening: 0, month: 5, n: 5, seed: 6, noBalance: true });
    await choose(path.join(OUT, 'nobal.csv'));
    await page.waitForSelector('#review.show', { timeout: 30000 });
    t.ok('no balance column: "Unverified", amber, never "Balanced"', /amber/.test(await page.$eval('#balBadge', e => e.className)) && /^Unverified/.test(await page.$eval('#balBadge', e => e.textContent)) && /could not be checked/.test(await page.$eval('#check', e => e.textContent)));
    statement('zero.csv', { opening: 1000, month: 6, n: 6, seed: 8, zeroAt: 2 });
    await choose(path.join(OUT, 'zero.csv'));
    await page.waitForSelector('#review.show', { timeout: 30000 });
    t.ok('a zero-amount row: shown, set to Skip', (await rowCount()) === 6 && await page.$eval('#tb tr:nth-child(3) select.vt', e => e.value) === 'Skip' && /1 row\(s\) with no amount/.test(await page.$eval('#check', e => e.textContent)));

    // ---- a ".xls" that is an HTML table ----
    const lines = fs.readFileSync(path.join(OUT, 'jan.csv'), 'utf8').trim().split(/\r?\n/).map(l => l.split(','));
    fs.writeFileSync(path.join(OUT, 'statement.xls'), '<html><body><table>' + lines.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</table></body></html>');
    await choose(path.join(OUT, 'statement.xls'));
    await page.waitForSelector('#review.show', { timeout: 30000 });
    t.ok('a ".xls" that is an HTML table: read', (await rowCount()) === 8 && /green/.test(await page.$eval('#balBadge', e => e.className)));
    t.eq('no console errors', errors.filter(e => !/favicon/.test(e)), []);
  } catch (e) {
    t.ok('input formats UI flow completes', false, e.message);
    try { await page.screenshot({ path: path.join(SHOTS, 'inputs-failure.png'), fullPage: true }); } catch (x) { }
  } finally { await browser.close(); await srv.close(); }
};
if (require.main === module) module.exports().then(() => t.done());
