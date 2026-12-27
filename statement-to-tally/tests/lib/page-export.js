// Upload a statement into the page and collect the Step 1 (ledgers) and Step 2 (vouchers) XML it downloads.
// Uses only stable element ids: #file, #review, #bank, #dlLedgers, #dlVouchers.
const { CAPTURE, fileUrl } = require('./browser');

async function exportViaPage(browser, pagePath, statementPath, opts = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluateOnNewDocument(CAPTURE);
  // A fresh browser profile: no saved rules, profiles or ledger lists.
  await page.goto(/^https?:/.test(pagePath) ? pagePath : fileUrl(pagePath), { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) { } });
  await page.reload({ waitUntil: 'load' });
  const input = await page.$('#file');
  await input.uploadFile(statementPath);
  await page.waitForSelector('#review.show', { timeout: opts.timeout || 60000 });
  // (in a narrow window the export opens over the rows; an older page has no such button)
  await page.evaluate(() => { const b = document.getElementById('sideOpen'); if (b && b.offsetParent) b.click(); });
  const bank = await page.$eval('#bank', e => e.value);
  if (!bank) { await page.type('#bank', opts.bankLedger || 'Test Bank'); }
  await page.click('#dlLedgers');
  await page.click('#dlVouchers');
  await page.waitForFunction(() => window.__dl.length >= 2, { timeout: 10000 }).catch(() => { });
  const files = await page.evaluate(() => Promise.all(window.__dl));
  const out = { bank: bank || opts.bankLedger || 'Test Bank', errors };
  for (const f of files) {
    if (/step1_ledgers/.test(f.name)) out.ledgers = f.text;
    else if (/step2_vouchers/.test(f.name)) out.vouchers = f.text;
  }
  out.page = page;
  return out;
}

module.exports = { exportViaPage };
