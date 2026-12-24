// 7.2 Synthetic statements: every generated statement must read with a 100% balance score, the right row count,
// opening and closing, and the right narration and party on every row. Generates them first when missing
// (python tests/make-statements.py, needs reportlab and openpyxl).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { t } = require('./lib/check');
const { pagesOf } = require('./lib/real');
const R = require('../js/core/solve.js');
const SH = require('../js/core/sheets.js');
const P = require('../js/core/party.js');

const DIR = path.join(__dirname, 'synthetic');
const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9@]/g, '');

function generate() {
  const py = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  execFileSync(py, [path.join(__dirname, 'make-statements.py'), DIR], { stdio: 'inherit' });
}

async function read(file, s) {
  const full = path.join(DIR, file);
  if (/\.pdf$/i.test(file)) return R.readStatement(await pagesOf(full, s.password), null);
  // XLSX/CSV: the same reader as PDFs (cells → tokens → the same stages)
  return SH.readSheets(SH.workbookSheets(require('xlsx'), new Uint8Array(fs.readFileSync(full)), file), null);
}

const partyOf = narr => { const x = P.extractParty(narr); return x.ledger ? '@' + x.ledger : x.party; };

module.exports = async function run(report = []) {
  if (!fs.existsSync(path.join(DIR, 'expected.json')) || process.env.REGENERATE) {
    try { generate(); } catch (e) { t.skip('synthetic statements', 'could not generate them: ' + e.message); return report; }
  }
  const { statements } = JSON.parse(fs.readFileSync(path.join(DIR, 'expected.json'), 'utf8'));
  for (const s of statements) {
    t.section('Synthetic: ' + s.name);
    const t0 = Date.now();
    let res;
    try { res = await read(s.file, s); } catch (e) { t.ok('reads', false, e.message); continue; }
    const ms = Date.now() - t0;
    t.eq('rows', res.rows.length, s.rows.length);
    t.eq('opening', res.opening, s.opening);
    t.eq('closing', res.closing, s.closing);
    t.ok('balance score 100%', res.score.ok === res.score.total && res.score.total > 0, `${res.score.ok} of ${res.score.total}, ${res.strategy}/${res.layout || '-'}`);
    t.eq('accepted silently', res.accept, 'silent');
    if (s.holder) t.eq('holder', res.meta.holder, s.holder);
    if (s.bank) t.eq('bank', res.meta.bank, s.bank);
    let bad = 0, badNarr = 0, badParty = 0, sus = 0;
    for (let i = 0; i < s.rows.length; i++) {
      const e = s.rows[i], g = res.rows[i];
      if (!g) { bad++; continue; }
      const same = g.date === e.date && Math.abs(g.debit - e.debit) < 0.005 && Math.abs(g.credit - e.credit) < 0.005 && Math.abs(g.balance - e.balance) < 0.005;
      if (!same) { if (bad < 3) t.log(`    row ${i + 1}: got ${g.date} ${g.debit} ${g.credit} ${g.balance}, want ${e.date} ${e.debit} ${e.credit} ${e.balance}`); bad++; }
      if (g.narration !== e.narration) { if (badNarr < 3) t.log(`    row ${i + 1} narration:\n      got  "${g.narration}"\n      want "${e.narration}"`); badNarr++; }
      const p = partyOf(g.narration);
      if (!p) sus++;
      if (key(p) !== key(e.party)) { if (badParty < 3) t.log(`    row ${i + 1} party: got "${p}", want "${e.party}" ("${g.narration}")`); badParty++; }
    }
    t.eq('every row: date, debit, credit, balance', bad, 0);
    t.eq('every row: narration', badNarr, 0);
    t.eq('every row: party / special ledger', badParty, 0);
    report.push({ statement: s.name, rows: res.rows.length, score: `${res.score.ok}/${res.score.total}`, suspense: sus, ms });
  }
  return report;
};
if (require.main === module) module.exports().then(r => { console.table(r); t.done(); });
