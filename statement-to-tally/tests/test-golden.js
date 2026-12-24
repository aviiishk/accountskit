// 7.4 XML golden tests: the Step 1 (ledgers) and Step 2 (vouchers) files the page produces for the real statements
// must be byte-identical to the files recorded from the version before this work (tests/make-goldens.js), and
// both must parse as XML. Skipped when the real statements or the goldens are absent (they are git-ignored).
// tests/golden-synthetic/ holds committed goldens for synthetic statements (made-up names): icici-like.pdf from
// tests/make-statements.py. Record them again only on purpose: node tests/test-golden.js --record-synthetic
const fs = require('fs');
const path = require('path');
const { launch } = require('./lib/browser');
const { serve } = require('./lib/server');
const { exportViaPage } = require('./lib/page-export');
const { REAL, realPath, haveReal } = require('./lib/real');
const { t } = require('./lib/check');

const ROOT = path.join(__dirname, '..');
const GOLD = path.join(__dirname, 'golden');
const SGOLD = path.join(__dirname, 'golden-synthetic'), SYN = path.join(__dirname, 'synthetic');
const SYNTHETIC = ['icici-like'];
const RECORD = process.argv.includes('--record-synthetic');

async function wellFormed(page, xml) {
  return page.evaluate(x => { const d = new DOMParser().parseFromString(x, 'application/xml'); return !d.querySelector('parsererror'); }, xml);
}

module.exports = async function run() {
  const keys = Object.keys(REAL).filter(k => haveReal(k) && fs.existsSync(path.join(GOLD, k + '.step2.xml')));
  if (!keys.length) t.skip('XML goldens (real)', 'real statements or goldens not present');
  const synth = SYNTHETIC.filter(k => fs.existsSync(path.join(SYN, k + '.pdf')));
  if (synth.length < SYNTHETIC.length) t.skip('XML goldens (synthetic)', 'synthetic statements not generated (python tests/make-statements.py)');
  const cases = [...keys.map(k => ({ k, file: realPath(k), dir: GOLD })), ...synth.map(k => ({ k, file: path.join(SYN, k + '.pdf'), dir: SGOLD }))];
  if (!cases.length) return;
  const browser = await launch();
  if (!browser) { t.skip('XML goldens', 'no Chrome found (set CHROME_PATH)'); return; }
  const srv = await serve(ROOT);
  try {
    for (const { k, file, dir } of cases) {
      const out = await exportViaPage(browser, srv.url + 'index.html', file);
      if (RECORD && dir === SGOLD) {
        fs.mkdirSync(SGOLD, { recursive: true });
        fs.writeFileSync(path.join(SGOLD, k + '.step1.xml'), out.ledgers); fs.writeFileSync(path.join(SGOLD, k + '.step2.xml'), out.vouchers);
        console.log(`    recorded ${k}.step1.xml / ${k}.step2.xml`);
      }
      if (!fs.existsSync(path.join(dir, k + '.step2.xml'))) { t.ok(`${k}: golden present`, false, 'record it with --record-synthetic'); await out.page.close(); continue; }
      const s1 = fs.readFileSync(path.join(dir, k + '.step1.xml'), 'utf8'), s2 = fs.readFileSync(path.join(dir, k + '.step2.xml'), 'utf8');
      t.eq(`${k}: Step 1 ledgers XML byte-identical`, out.ledgers === s1, true, out.ledgers ? `${out.ledgers.length} vs ${s1.length} bytes` : 'no file');
      t.eq(`${k}: Step 2 vouchers XML byte-identical`, out.vouchers === s2, true, out.vouchers ? `${out.vouchers.length} vs ${s2.length} bytes` : 'no file');
      if (out.ledgers) t.eq(`${k}: Step 1 parses as XML`, await wellFormed(out.page, out.ledgers), true);
      if (out.vouchers) t.eq(`${k}: Step 2 parses as XML`, await wellFormed(out.page, out.vouchers), true);
      t.eq(`${k}: Step 1 has only ledger masters under All Masters`, /<REPORTNAME>All Masters<\/REPORTNAME>/.test(out.ledgers || '') && !/<VOUCHER\b/.test(out.ledgers || ''), true);
      t.eq(`${k}: Step 2 has only vouchers under Vouchers`, /<REPORTNAME>Vouchers<\/REPORTNAME>/.test(out.vouchers || '') && !/<LEDGER\b/.test(out.vouchers || ''), true);
      t.eq(`${k}: no console errors`, out.errors.length, 0, out.errors.slice(0, 3).join(' / '));
      if (out.vouchers && out.vouchers !== s2) {
        const a = s2.split('\n'), b = out.vouchers.split('\n');
        const i = a.findIndex((l, j) => l !== b[j]);
        console.log(`    first difference at line ${i + 1}:\n      golden: ${a[i]}\n      now:    ${b[i]}`);
      }
      await out.page.close();
    }
  } finally { await browser.close(); await srv.close(); }
};
if (require.main === module) module.exports().then(() => t.done());
