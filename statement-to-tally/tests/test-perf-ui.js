// Speed budgets in headless Chrome (best of 3 on this machine). Synthetic statements; the real ones join in when
// present (git-ignored). Times are from the page's own marks (js/core/perf.js, ?perf=1).
//   5-page text PDF → review on screen          < 700 ms
//   60 pages / 3,000 rows → review               < 2.5 s, no main-thread task over 100 ms while it is read
//   ledger edit, rule apply, filter (3,000 rows) < 50 ms to the next frame
//   Adjust reading preview update                < 150 ms
//   XML export of 3,000 rows                     < 300 ms
//   pdf.js text extraction runs in a real worker (not pdf.js's main-thread fallback)
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { launch } = require('./lib/browser');
const { serve } = require('./lib/server');
const { REAL, realPath, haveReal } = require('./lib/real');

const ROOT = path.join(__dirname, '..');
const SYN = path.join(__dirname, 'synthetic');
const best = async (n, f) => { let b = Infinity, last; for (let i = 0; i < n; i++) { last = await f(); b = Math.min(b, last.ms); if (b < (last.budget || 0) * 0.5) break; } return Object.assign({}, last, { ms: Math.round(b) }); };

module.exports = async function run() {
  t.section('Speed budgets (browser)');
  const five = path.join(SYN, 'perf-5-pages.pdf'), sixty = path.join(SYN, 'perf-60-pages.pdf');
  if (!fs.existsSync(five) || !fs.existsSync(sixty)) { t.skip('speed budgets', 'run tests/make-statements.py first'); return; }
  const browser = await launch();
  if (!browser) { t.skip('speed budgets', 'no Chrome found (set CHROME_PATH)'); return; }
  const srv = await serve(ROOT);
  const fresh = async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.evaluateOnNewDocument(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask', buffered: true }); });
    await page.goto(srv.url + 'index.html?perf=1', { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__sttWorkerReady, { timeout: 30000 });
    return page;
  };
  const upload = async (page, file) => {
    await page.evaluate(() => { window.__sttPerf = null; window.__long = []; });
    await (await page.$('#file')).uploadFile(file);
    await page.waitForFunction(() => window.__sttPerf && window.__sttPerf.total, { timeout: 120000 });
    return page.evaluate(() => ({ ms: window.__sttPerf.total, longest: Math.round(Math.max(0, ...window.__long)), rows: +document.getElementById('grid').getAttribute('aria-rowcount') - 1 }));
  };
  // a change on the page → the next frame after its handler ran
  const frame = (page, act) => page.evaluate(act => new Promise(res => {
    const t0 = performance.now();
    new Function(act)();
    requestAnimationFrame(() => setTimeout(() => res({ ms: performance.now() - t0 }), 0));
  }), act);
  try {
    const page0 = await fresh();
    t.eq('pdf.js runs in a real worker', (await page0.evaluate(() => window.__sttWorkerReady)).realPdfWorker, true);
    await page0.close();

    const files = [['perf-5-pages.pdf (synthetic, 5 pages)', five], ...['icici', 'bob'].filter(haveReal).map(k => [`${k} (real)`, realPath(k)])];
    for (const [name, file] of files) {
      const r = await best(3, async () => { const p = await fresh(); const x = await upload(p, file); await p.close(); return Object.assign(x, { budget: 700 }); });
      t.ok(`${name} → review in under 700 ms (${r.ms} ms)`, r.ms < 700 && r.rows > 0, `${r.ms} ms, ${r.rows} rows`);
    }

    const page = await fresh();
    let big = null;
    for (let i = 0; i < 3; i++) {
      if (i) { await page.evaluate(() => scrollTo(0, 0)); await page.click('#back'); }
      const x = await upload(page, sixty);
      if (!big || x.ms < big.ms) big = x;
      if (big.ms < 1500) break;
    }
    t.ok(`60 pages / 3,000 rows → review in under 2.5 s (${Math.round(big.ms)} ms)`, big.ms < 2500 && big.rows === 3000, `${Math.round(big.ms)} ms, ${big.rows} rows`);
    t.ok(`the page stays responsive: longest main-thread task ${big.longest} ms (≤ 100)`, big.longest <= 100, `${big.longest} ms`);

    // edits on 3,000 rows
    const edit = await best(3, () => frame(page, "const i = document.querySelector('#tb tr .led'); i.value = 'Office Rent ' + Math.random().toString(36).slice(2, 6); i.dispatchEvent(new Event('change', { bubbles: true }));"));
    t.ok(`ledger edit on 3,000 rows: ${edit.ms} ms (< 50)`, edit.ms < 50, `${edit.ms} ms`);
    await page.evaluate(() => { document.getElementById('addRule').click(); const r = [...document.querySelectorAll('#rules .rule')].pop(); r.querySelector('.rm').value = 'UPI'; r.querySelector('.rm').dispatchEvent(new Event('input', { bubbles: true })); r.querySelector('.rl').value = 'UPI Payments'; r.querySelector('.rl').dispatchEvent(new Event('input', { bubbles: true })); });
    const rule = await best(3, () => frame(page, "document.getElementById('runRules').click();"));
    t.ok(`rule apply on 3,000 rows: ${rule.ms} ms (< 50)`, rule.ms < 50, `${rule.ms} ms`);
    const filter = await best(3, () => frame(page, "const f = document.getElementById('filter'); f.value = f.value === 'sus' ? '' : 'sus'; f.dispatchEvent(new Event('change'));"));
    t.ok(`filter on 3,000 rows: ${filter.ms} ms (< 50)`, filter.ms < 50, `${filter.ms} ms`);
    const search = await best(3, () => frame(page, "const q = document.getElementById('q'); q.value = q.value ? '' : 'NEFT'; q.dispatchEvent(new Event('input'));"));
    t.ok(`search on 3,000 rows: ${search.ms} ms (< 50)`, search.ms < 50, `${search.ms} ms`);

    // XML export
    await page.evaluate(() => { const b = document.getElementById('bank'); if (!b.value) { b.value = 'Test Bank'; b.dispatchEvent(new Event('input', { bubbles: true })); b.dispatchEvent(new Event('change', { bubbles: true })); } });
    const xml = await best(3, async () => {
      await page.evaluate(() => { window.__sttPerf = null; });
      await page.click('#dlVouchers');
      await page.waitForFunction(() => window.__sttPerf, { timeout: 10000 });
      return { ms: await page.evaluate(() => (window.__sttPerf.stages.find(s => s.name === 'XML build') || { ms: 1e9 }).ms) };
    });
    t.ok(`XML export of 3,000 rows: ${xml.ms} ms (< 300)`, xml.ms < 300, `${xml.ms} ms`);

    // Adjust reading on 3,000 rows: a change of an option → the preview redrawn
    await page.evaluate(() => scrollTo(0, 0));
    await page.click('#adjust');
    await page.waitForFunction(() => !document.getElementById('mapping').hidden && window.__sttMapMs != null, { timeout: 30000 });
    const prev = await best(3, () => page.evaluate(() => new Promise(res => {
      window.__sttMapMs = null;
      const s = document.querySelector('#mapOpts select[data-opt="join"]');
      const t0 = performance.now();
      s.value = s.value === 'space' ? 'none' : 'space'; s.dispatchEvent(new Event('change', { bubbles: true }));
      const wait = () => (window.__sttMapMs != null ? requestAnimationFrame(() => res({ ms: performance.now() - t0 })) : setTimeout(wait, 5));
      wait();
    })));
    t.ok(`Adjust reading preview on 3,000 rows: ${prev.ms} ms (< 150)`, prev.ms < 150, `${prev.ms} ms`);
    await page.close();
  } finally { await browser.close(); await srv.close(); }
};
if (require.main === module) module.exports().then(() => t.done());
