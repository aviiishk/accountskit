// Performance budget: a 60-page / 3,000-row statement must read in under 3 s (pdf.js text + reader).
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { pagesOf } = require('./lib/real');
const R = require('../js/core/solve.js');

(async () => {
  t.section('perf: 60-page statement');
  const file = path.join(__dirname, 'synthetic', 'perf-60-pages.pdf');
  if (!fs.existsSync(file)) { t.skip('perf-60-pages.pdf', 'run tests/make-statements.py first'); return t.done(); }
  // best of three: run after the browser suites, the machine can still be busy closing Chrome
  let best = null, res = null, pages = null;
  for (let k = 0; k < 3; k++) {
    const t0 = Date.now();
    pages = await pagesOf(file);
    const t1 = Date.now();
    res = R.readStatement(pages);
    const t2 = Date.now();
    if (!best || t2 - t0 < best.total) best = { pdf: t1 - t0, reader: t2 - t1, total: t2 - t0 };
    if (best.total < 1500) break;
  }
  const rows = res.rows ? res.rows.length : 0;
  t.log(`  pdf.js ${best.pdf} ms, reader ${best.reader} ms, ${pages.length} pages, ${rows} rows`);
  t.eq('3000 rows read', rows, 3000);
  t.ok('total under 3 s', best.total < 3000, `${best.total} ms`);
  t.ok('reader under 1 s', best.reader < 1000, `${best.reader} ms`);
  t.done();
})().catch(e => { console.error(e); process.exitCode = 1; });
