// Reader (js/core/solve.js) strategies, profiles, scoring and edge cases, on small statements laid out as PDF text items.
const { t } = require('./lib/check');
const N = require('../js/core/normalise.js');
const L = require('../js/core/pdf-lines.js');
const R = require('../js/core/solve.js');

// cells: [[x, text], ...] per line, top to bottom, 12 pt apart.
function page(lines, y0 = 760) {
  const items = [];
  lines.forEach((cells, i) => { for (const [x, s] of cells) items.push({ x0: x, x1: x + s.length * 4.2, y: y0 - i * 12, h: 8, str: s }); });
  return items;
}
const money = v => N.money(v);
// A small statement: header labels given, rows dd/mm/yyyy (or mm/dd/yyyy), debit / credit / balance.
function statement(labels, { mdy = false, n = 8 } = {}) {
  const X = [40, 110, 300, 380, 460];
  const lines = [labels.map((l, k) => [X[k], l])];
  let bal = 1000;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const d = 13 + i, m = 4; // day 13+ so month-first is impossible unless asked for
    const dr = i % 3 ? 100 + i : 0, cr = i % 3 ? 0 : 250 + i;
    bal = Math.round((bal - dr + cr) * 100) / 100;
    const date = mdy ? `0${m}/${d}/2026` : `${d}/0${m}/2026`;
    lines.push([[X[0], date], [X[1], `UPI/PARTY ${i}/SBIN/12345678${i}/UPI`], ...(dr ? [[X[2], money(dr)]] : []), ...(cr ? [[X[3], money(cr)]] : []), [X[4], money(bal)]]);
    rows.push({ date: `2026-0${m}-${d}`, dr, cr, bal });
  }
  return { pages: [page(lines)], rows };
}

module.exports = async function run() {
  t.section('Reader: strategies and profiles');
  {
    const s = statement(['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance']);
    const r = R.readStatement(s.pages, null);
    t.ok('auto reads a plain statement at 100%', r.rows.length === 8 && r.score.ok === 8 && r.strategy === 'auto' && r.accept === 'silent', `${r.rows.length} rows, ${r.strategy}`);
  }
  {
    // Labels the synonym table does not know: the header is optional, so geometry and the balance equation read it.
    // (Before the universal reader: 0 rows, "No header found", mapping screen.)
    const s = statement(['On', 'What', 'Paid', 'Got', 'Left']);
    const r = R.readStatement(s.pages, null);
    t.ok('unknown labels: read by geometry at 100%, silently', r.rows.length === 8 && r.score.ok === 8 && r.accept === 'silent', `${r.rows.length} rows, ${r.accept}`);
    t.ok('unknown labels: debits and credits right', r.rows.every((x, i) => x.debit === s.rows[i].dr && x.credit === s.rows[i].cr && x.balance === s.rows[i].bal));
    // A saved bank profile maps them: read at 100% and applied first.
    const profile = { columnTypes: { On: 'date', What: 'narration', Paid: 'debit', Got: 'credit', Left: 'balance' } };
    const p = R.readStatement(s.pages, profile);
    t.ok('profile column types: 100%, strategy "profile"', p.rows.length === 8 && p.score.ok === 8 && p.strategy === 'profile', `${p.rows.length} rows, ${p.strategy}`);
    t.ok('profile: debits and credits right', p.rows.every((x, i) => x.debit === s.rows[i].dr && x.credit === s.rows[i].cr && x.balance === s.rows[i].bal));
  }
  {
    // A profile that reads worse than auto (month first on a day-first statement) loses to auto.
    const s = statement(['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance']);
    const r = R.readStatement(s.pages, { dateOrder: 'mdy' });
    t.ok('worse profile falls back to auto', r.strategy === 'auto' && r.rows.length === 8, `${r.strategy}, ${r.rows.length} rows`);
  }
  {
    // Month-first statement: a day over 12 decides the order once per document (before: 0 rows until told).
    const s = statement(['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance'], { mdy: true });
    const auto = R.readStatement(s.pages, null);
    t.ok('month-first statement: found by itself, 100%', auto.rows.length === 8 && auto.score.ok === 8 && auto.dateOrder === 'mdy' && auto.rows[0].date === '2026-04-13', `${auto.rows.length} rows, ${auto.dateOrder}`);
    const m = R.readStatement(s.pages, { dateOrder: 'mdy' });
    t.ok('month-first statement with dateOrder mdy: 100%', m.rows.length === 8 && m.score.ok === 8 && m.rows[0].date === '2026-04-13', `${m.rows.length} rows, ${m.rows[0] && m.rows[0].date}`);
  }
  {
    // A manual reading (the mapping screen) always wins, even when auto would score the same.
    const s = statement(['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance']);
    const r = R.readStatement(s.pages, null, { options: { join: 'space' } });
    t.eq('manual options win', r.strategy, 'manual');
    // Forcing the header line by its signature.
    const sig = R.previewLines(s.pages, 40).lines[0].sig;
    const f = R.readStatement(s.pages, null, { options: { headerLine: sig } });
    t.ok('header forced by line signature', f.rows.length === 8 && f.score.ok === 8, `${sig}`);
  }
  {
    // Debit and credit printed the wrong way round: finalize swaps them back.
    const s = statement(['Date', 'Narration', 'Deposit', 'Withdrawal', 'Balance']);
    const r = R.readStatement(s.pages, null);
    t.ok('swapped columns are fixed by the balance check', r.score.ok === 8 && r.warnings.some(w => /swapped/.test(w)), r.warnings.join(' / '));
  }

  t.section('Reader: scoring');
  {
    const rows = [{ date: '2026-01-02', ok: true }, { date: '2026-01-01', ok: true }, { date: '2026-01-03', ok: false }];
    const sc = N.scoreOf(rows, {});
    t.eq('score: ok, total, out-of-order penalty', [sc.ok, sc.total, sc.penalties], [2, 3, 5]);
    t.eq('score value = ok/total×1000 + rows − penalties', sc.value, Math.round(2 / 3 * 1000 + 3 - 5));
  }

  t.section('Reader: lines and OCR items');
  {
    const lines = L.toLines([{ x0: 50, x1: 60, y: 100, h: 8, str: 'b' }, { x0: 10, x1: 20, y: 100.8, h: 8, str: 'a' }, { x0: 10, x1: 20, y: 80, h: 8, str: 'c' }]);
    t.eq('items within 0.35·h form one line, left to right', lines.map(l => l.items.map(i => i.str).join('')), ['ab', 'c']);
    const it = L.itemsFromOcrWords([{ text: 'Balance', bbox: { x0: 100, y0: 200, x1: 180, y1: 220 } }], 0.4, 842);
    t.eq('OCR word → item (scale, y flipped to PDF units)', [it[0].x0, it[0].x1, it[0].y, it[0].h], [40, 72, 842 - 88, 8]);
    t.eq('no text layer is detected', L.textCount([[], [{ str: ' ' }]]), 0);
  }

  t.section('Reader: previewLines (for the mapping screen)');
  {
    const s = statement(['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance']);
    const pv = R.previewLines(s.pages, 40);
    t.ok('first line is marked as the header, columns detected', pv.lines[0].header && pv.cols.length === 5 && pv.cols.map(c => c.type).join() === 'date,narration,debit,credit,balance', pv.cols.map(c => c.type).join());
  }

  t.section('Reader: tie-break and centred blocks');
  {
    // Top layout: each row's narration wraps onto one line below it. Read as "centred", the wrapped tail goes to
    // the next row; both readings balance, so only the narrations tell them apart.
    const X = [40, 110, 300, 380, 460];
    const lines = [['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance'].map((l, k) => [X[k], l])];
    let bal = 1000;
    for (let i = 0; i < 8; i++) {
      bal -= 10;
      lines.push([[X[0], `${10 + i}/04/2026`], [X[1], `UPI/RAMESHKUM${i}`], [X[2], N.money(10)], [X[4], N.money(bal)]]);
      lines.push([[X[1], 'AR/SBIN/123456789/UPI']]);
    }
    const pages = [page(lines)];
    const centred = R.readStatement(pages, { layout: 'centred' });
    t.eq('tie: a "centred" profile on a top-layout statement loses to auto', centred.strategy, 'auto');
    t.eq('tie: narration kept whole', centred.rows[0].narration, 'UPI/RAMESHKUM0AR/SBIN/123456789/UPI');
    const forced = R.readStatement(pages, null, { options: { layout: 'centred' } });
    t.ok('a manual reading still wins outright', forced.strategy === 'manual' && forced.rows[1].narration.startsWith('AR/SBIN'), forced.rows[1].narration);
    t.ok('narrationQuality ranks whole narrations higher', R.narrationQuality(R.readStatement(pages).rows) > R.narrationQuality(forced.rows));
  }
  {
    // Centred, no visual gap between rows: a 5-line block next to one-line rows. The nearest date would give the
    // block's last two lines to the one-line row below; centring keeps them with their own date.
    const X = [40, 110, 300, 380, 460];
    const lines = [['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance'].map((l, k) => [X[k], l])];
    let bal = 1000;
    const want = [];
    for (let i = 0; i < 6; i++) {
      bal -= 10;
      const row = [[X[0], `${10 + i}/04/2026`], [X[2], N.money(10)], [X[4], N.money(bal)]];
      if (i % 2) { lines.push([...row, [X[1], 'SMS CHARGES']]); want.push('SMS CHARGES'); continue; }
      lines.push([[X[1], 'NEFT/A1']], [[X[1], 'B2']], [...row, [X[1], 'C3']], [[X[1], 'D4']], [[X[1], 'E5']]);
      want.push('NEFT/A1 B2 C3 D4 E5');
    }
    const r = R.readStatement([page(lines)], null, { options: { join: 'space' } });
    t.eq('centred blocks without gaps: every narration whole', r.rows.map(x => x.narration), want);
  }
};
if (require.main === module) module.exports().then(() => t.done());
