// node tools/perf-report.js [label] [--cold]: upload → review in headless Chrome for every real statement present and the
// 60-page synthetic, best of 3, with the page's stage timings (?perf=1). --cold: upload as soon as the page loads.
const path = require('path');
const { launch } = require('../tests/lib/browser');
const { serve } = require('../tests/lib/server');
const { REAL, realPath, haveReal } = require('../tests/lib/real');
const ROOT = path.join(__dirname, '..');
(async () => {
  const browser = await launch(); const srv = await serve(ROOT);
  const files = Object.keys(REAL).filter(haveReal).map(k => [k, realPath(k)]);
  files.push(['perf60', path.join(ROOT, 'tests/synthetic/perf-60-pages.pdf')]);
  const out = {};
  for (const [k, f] of files) {
    let best = null;
    for (let i = 0; i < 3; i++) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask', buffered: true }); });
      await page.goto(srv.url + 'index.html?perf=1', { waitUntil: 'load' });
      await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'load' });
      if (!process.argv.includes('--cold')) await page.waitForFunction(() => window.__sttWorkerReady || !window.Worker, { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => { window.__long = []; });
      await (await page.$('#file')).uploadFile(f);
      await page.waitForFunction(() => window.__sttPerf && window.__sttPerf.total, { timeout: 120000 });
      const r = await page.evaluate(() => ({ ...window.__sttPerf, longest: Math.round(Math.max(0, ...window.__long)) }));
      if (!best || r.total < best.total) best = r;
      await page.close();
    }
    out[k] = best;
    console.log(k.padEnd(10), 'total', Math.round(best.total), 'longest task', best.longest, '|', best.stages.map(s => `${s.name} ${Math.round(s.ms)}`).join(', '));
  }
  if (process.argv[2] && !process.argv[2].startsWith('--')) { require('fs').mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); require('fs').writeFileSync(path.join(ROOT, 'tests/out', 'perf-' + process.argv[2] + '.json'), JSON.stringify(out, null, 1)); }
  await browser.close(); await srv.close();
})();
