// node tests/make-goldens.js <page.html>
// Run ONCE, before changing the reader: records what the given page produces for the real statements,
// so later versions can be compared byte for byte (tests/test-golden.js).
// Writes tests/golden/<key>.step1.xml, .step2.xml and .rows.json. The folder is git-ignored: it holds real data.
const fs = require('fs');
const path = require('path');
const { launch } = require('./lib/browser');
const { exportViaPage } = require('./lib/page-export');
const { REAL, pagesOf } = require('./lib/real');

(async () => {
  const pagePath = process.argv[2];
  if (!pagePath) { console.error('usage: node tests/make-goldens.js <page.html>'); process.exit(2); }
  const C = require('./legacy/core-v1.js');
  const dir = path.join(__dirname, 'golden');
  fs.mkdirSync(dir, { recursive: true });
  const browser = await launch();
  if (!browser) { console.error('No Chrome found (set CHROME_PATH).'); process.exit(2); }
  for (const [key, file] of Object.entries(REAL)) {
    const pdf = path.join(__dirname, 'real', file);
    if (!file || !fs.existsSync(pdf)) { console.log(`${key}: ${file || '(not in tests/real/files.json)'} missing, skipped`); continue; }
    const res = C.parsePdfPages(await pagesOf(pdf));
    fs.writeFileSync(path.join(dir, key + '.rows.json'), JSON.stringify(res.rows.map(r => [r.date, r.narration, r.ref, r.debit, r.credit, r.balance])));
    const out = await exportViaPage(browser, pagePath, pdf);
    await out.page.close();
    if (!out.ledgers || !out.vouchers) { console.log(`${key}: export failed`, out.errors); process.exitCode = 1; continue; }
    fs.writeFileSync(path.join(dir, key + '.step1.xml'), out.ledgers);
    fs.writeFileSync(path.join(dir, key + '.step2.xml'), out.vouchers);
    fs.writeFileSync(path.join(dir, key + '.bank.txt'), out.bank);
    console.log(`${key}: ${res.rows.length} rows, step1 ${out.ledgers.length} bytes, step2 ${out.vouchers.length} bytes, bank ledger "${out.bank}", console errors ${out.errors.length}`);
  }
  await browser.close();
})();
