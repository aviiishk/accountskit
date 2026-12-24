// 1.9 Scanned PDFs: the page offers "Read with OCR", reads the image-only statement with tesseract.js
// (vendored in lib/tesseract) and shows it for review. OCR output always needs a review, so the check is loose:
// most rows found, most balances right. Runs in headless Chrome over http.
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { launch } = require('./lib/browser');
const { serve } = require('./lib/server');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(__dirname, 'synthetic', 'scanned.pdf');

module.exports = async function run() {
  t.section('OCR: scanned PDF in the browser');
  if (!fs.existsSync(FILE)) { t.skip('OCR', 'tests/synthetic/scanned.pdf missing (run python tests/make-statements.py)'); return; }
  const exp = JSON.parse(fs.readFileSync(path.join(__dirname, 'synthetic', 'expected-scanned.json'), 'utf8'));
  const browser = await launch();
  if (!browser) { t.skip('OCR', 'no Chrome found (set CHROME_PATH)'); return; }
  const srv = await serve(ROOT);
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.goto(srv.url + 'index.html', { waitUntil: 'load' });
    await (await page.$('#file')).uploadFile(FILE);
    await page.waitForSelector('#ocrGo', { timeout: 20000 });
    t.ok('offers "Read with OCR" for a PDF with no text', /scanned PDF/.test(await page.$eval('#msg', e => e.textContent)));
    const t0 = Date.now();
    await page.click('#ocrGo');
    await page.waitForSelector('#review.show', { timeout: 180000 });
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const rows = await page.$$eval('#tb tr', trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())));
    const bal = rows.map(r => +String(r[6]).replace(/,/g, ''));
    const want = exp.rows.map(r => r.balance);
    const right = want.filter(b => bal.some(x => Math.abs(x - b) < 0.005)).length;
    t.ok(`OCR finds the rows (${rows.length} of ${exp.rows.length})`, rows.length >= exp.rows.length - 1 && rows.length <= exp.rows.length + 1);
    t.ok(`OCR reads the balances (${right} of ${want.length} right, ${secs} s)`, right >= Math.ceil(want.length * 0.75));
    const check = await page.$eval('#check', e => e.textContent);
    t.ok('the review says the reading came from OCR', /OCR/.test(check) || /OCR/.test(await page.$eval('#review', e => e.textContent)), check.slice(0, 120));
    // five scanned pages: progress per page, and Cancel stops the OCR with nothing half-read shown
    const FIVE = path.join(__dirname, 'synthetic', 'scanned-5.pdf');
    if (fs.existsSync(FIVE)) {
      await page.evaluate(() => scrollTo(0, 0)); await page.click('#back');
      await (await page.$('#file')).uploadFile(FIVE);
      await page.waitForSelector('#ocrGo', { timeout: 20000 });
      await page.click('#ocrGo');
      await page.waitForFunction(() => /OCR: reading page 2 of 5/.test(document.getElementById('msg').textContent), { timeout: 120000 });
      t.ok('OCR shows its progress per page, with Cancel', await page.$eval('#cancelRead', e => !e.hidden) && await page.$eval('#prog', e => !e.hidden));
      await page.click('#cancelRead');
      await new Promise(r => setTimeout(r, 2500));
      t.ok('Cancel stops the OCR: nothing is shown as read', /Stopped/.test(await page.$eval('#msg', e => e.textContent)) && !(await page.$eval('#review', e => e.classList.contains('show'))));
      t.ok('the page still works after a cancel', await page.$eval('#cancelRead', e => e.hidden));
    } else t.skip('OCR cancel', 'scanned-5.pdf not generated');
    t.eq('no console errors', errors.filter(e => !/favicon/.test(e)), []);
  } catch (e) {
    t.ok('OCR flow completes', false, e.message);
  } finally { await browser.close(); await srv.close(); }
};
if (require.main === module) module.exports().then(() => t.done());
