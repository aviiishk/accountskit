// Stages F–G (js/core/solve.js): roles from the balance equation, band strategies, the joiner, validation.
// Small statements laid out as PDF text items; made-up names only.
const { t } = require('./lib/check');
const N = require('../js/core/normalise.js');
const S = require('../js/core/solve.js');

// cells: [[x, text], ...] per line, top to bottom, `gap` pt apart.
function page(lines, y0 = 760, gap = 12) {
  const items = [];
  lines.forEach((cells, i) => { for (const [x, s] of cells) items.push({ x0: x, x1: x + String(s).length * 4.2, y: y0 - i * gap, h: 8, str: String(s) }); });
  return items;
}
const m = N.money;
// rows: [{dr, cr}] → lines with a running balance from 1000. cols: x per role; order of printing from the cols.
function table(rows, cols, { header = null, newestFirst = false } = {}) {
  let bal = 1000;
  const lines = header ? [header.map(([x, s]) => [x, s])] : [];
  const out = rows.map((r, i) => { bal = N.round(bal - (r.dr || 0) + (r.cr || 0)); return { ...r, bal, date: `${String(10 + i).padStart(2, '0')}/05/2026` }; });
  const list = newestFirst ? out.slice().reverse() : out;
  for (const r of list) {
    const l = [[cols.date, r.date], [cols.narr, r.narr || 'UPI/TEST PERSON/SBIN/1234567/UPI'], [cols.bal, m(r.bal)]];
    if (cols.amount != null) { l.push([cols.amount, m(r.dr || r.cr)]); l.push([cols.drcr, r.dr ? 'DR' : 'CR']); }
    else { if (r.dr) l.push([cols.dr, m(r.dr)]); if (r.cr) l.push([cols.cr, m(r.cr)]); }
    lines.push(l);
  }
  return { pages: [page(lines)], rows: out };
}
const RS = [{ dr: 100 }, { cr: 250 }, { dr: 30.5 }, { dr: 12 }, { cr: 1000 }, { dr: 99.99 }, { cr: 5 }, { dr: 400 }];
const roleList = res => res.model.cols.map(c => res.roles[c.id]);

module.exports = async function run() {
  t.section('Stage F: roles from the balance equation');
  {
    // no header at all: debit and credit columns are told apart only by the equation
    const s = table(RS, { date: 40, narr: 110, dr: 330, cr: 400, bal: 470 });
    const r = S.read(s.pages);
    t.eq('no header: date, narration, debit, credit, balance', roleList(r), ['date', 'narration', 'debit', 'credit', 'balance']);
    t.ok('no header: 100%, silent', r.score.ok === RS.length && r.accept === 'silent', `${r.score.ok}/${r.score.total} ${r.accept}`);
    // the same with the credit column printed first
    const s2 = table(RS, { date: 40, narr: 110, cr: 330, dr: 400, bal: 470 });
    t.eq('credit printed before debit: the equation puts them right', roleList(S.read(s2.pages)), ['date', 'narration', 'credit', 'debit', 'balance']);
    // balance printed before the amounts
    const s3 = table(RS, { date: 40, narr: 110, bal: 330, dr: 400, cr: 470 });
    t.eq('balance printed first', roleList(S.read(s3.pages)), ['date', 'narration', 'balance', 'debit', 'credit']);
  }
  {
    // one amount column with a Dr/Cr column (scheme b)
    const s = table(RS, { date: 40, narr: 110, amount: 330, drcr: 380, bal: 470 });
    const r = S.read(s.pages);
    t.eq('amount + Dr/Cr column', roleList(r), ['date', 'narration', 'amount', 'drcr', 'balance']);
    t.ok('amount + Dr/Cr: signs right', r.rows.every((x, i) => x.debit === (RS[i].dr || 0) && x.credit === (RS[i].cr || 0)));
  }
  {
    // signed amounts (scheme c): "-100.00" debits
    let bal = 1000;
    const lines = RS.map((x, i) => { const v = (x.cr || 0) - (x.dr || 0); bal = N.round(bal + v); return [[40, `${10 + i}/05/2026`], [110, 'NEFT/ACME TRADERS'], [330, (v < 0 ? '-' : '') + m(Math.abs(v))], [470, m(bal)]]; });
    const r = S.read([page(lines)]);
    t.eq('signed amounts: amount + balance', roleList(r), ['date', 'narration', 'amount', 'balance']);
    t.ok('signed amounts: 100%', r.score.ok === RS.length && r.accept === 'silent');
  }
  {
    // unsigned single amount column (scheme d): the balance direction decides each sign
    let bal = 1000;
    const lines = RS.map((x, i) => { const v = (x.cr || 0) - (x.dr || 0); bal = N.round(bal + v); return [[40, `${10 + i}/05/2026`], [110, 'IMPS/ACME TRADERS'], [330, m(Math.abs(v))], [470, m(bal)]]; });
    const r = S.read([page(lines)]);
    t.ok('unsigned amounts: signed by the balance, 100%', r.score.ok === RS.length && r.rows.every((x, i) => x.debit === (RS[i].dr || 0) && x.credit === (RS[i].cr || 0)));
  }
  {
    // newest first (both row orders are tried)
    const s = table(RS, { date: 40, narr: 110, dr: 330, cr: 400, bal: 470 }, { newestFirst: true });
    const r = S.read(s.pages);
    t.ok('newest first: put in date order, 100%', r.score.ok === RS.length && r.rows[0].date === '2026-05-10' && r.warnings.some(w => /newest-first/.test(w)));
  }
  {
    // a tie: two columns balance equally well (a "running balance" printed twice); the header decides
    let bal = 1000;
    const header = [[40, 'Date'], [110, 'Narration'], [330, 'Withdrawal'], [400, 'Deposit'], [470, 'Total'], [540, 'Balance']];
    const lines = [header];
    RS.forEach((x, i) => { bal = N.round(bal - (x.dr || 0) + (x.cr || 0)); lines.push([[40, `${10 + i}/05/2026`], [110, 'UPI/TEST'], ...(x.dr ? [[330, m(x.dr)]] : []), ...(x.cr ? [[400, m(x.cr)]] : []), [470, m(bal)], [540, m(bal)]]); });
    const r = S.read([page(lines)]);
    t.eq('tie between two balance columns: the one headed "Balance" wins', roleList(r), ['date', 'narration', 'debit', 'credit', 'ignore', 'balance']);
  }
  {
    // the header is a hint only: labels the wrong way round lose to the evidence
    const header = [[40, 'Date'], [110, 'Narration'], [330, 'Deposit'], [400, 'Withdrawal'], [470, 'Balance']];
    const s = table(RS, { date: 40, narr: 110, dr: 330, cr: 400, bal: 470 }, { header });
    const r = S.read(s.pages);
    t.ok('mislabelled columns: the equation wins, with a warning', r.score.ok === RS.length && roleList(r).join() === 'date,narration,debit,credit,balance' && r.warnings.some(w => /swapped/.test(w)), roleList(r).join());
  }
  {
    // no balance column: amounts from the header, marked unverified, never silent
    const header = [[40, 'Date'], [110, 'Narration'], [330, 'Debit'], [400, 'Credit']];
    const lines = [header, ...RS.map((x, i) => [[40, `${10 + i}/05/2026`], [110, 'UPI/TEST'], ...(x.dr ? [[330, m(x.dr)]] : []), ...(x.cr ? [[400, m(x.cr)]] : [])])];
    const r = S.read([page(lines)]);
    t.ok('no balance column: amounts right, unverified, reviewed', r.rows.length === RS.length && r.rows.every((x, i) => x.debit === (RS[i].dr || 0) && x.credit === (RS[i].cr || 0)) && r.verified === false && r.accept !== 'silent', `${r.accept} ${r.verified}`);
  }

  t.section('Stage G: band strategies');
  {
    // the same rows, narration printed above / around / below the date line
    const X = { date: 40, narr: 110, dr: 330, bal: 470 };
    const build = where => {
      const lines = [];
      let bal = 1000;
      for (let i = 0; i < 6; i++) {
        bal -= 10;
        const row = [[X.date, `${10 + i}/05/2026`], [X.dr, m(10)], [X.bal, m(bal)]];
        const parts = [`NEFT/ACME${i}`, 'TRADERS', 'PAYMENT'];
        if (where === 'top') lines.push([...row, [X.narr, parts[0]]], [[X.narr, parts[1]]], [[X.narr, parts[2]]]);
        if (where === 'centred') lines.push([[X.narr, parts[0]]], [...row, [X.narr, parts[1]]], [[X.narr, parts[2]]]);
        if (where === 'bottom') lines.push([[X.narr, parts[0]]], [[X.narr, parts[1]]], [...row, [X.narr, parts[2]]]);
      }
      return [page(lines)];
    };
    for (const where of ['top', 'centred', 'bottom']) {
      const r = S.read(build(where), { joiner: 'space' });
      t.ok(`${where}: every narration whole`, r.rows.length === 6 && r.rows.every((x, i) => x.narration === `NEFT/ACME${i} TRADERS PAYMENT`), `${r.layout}: ${r.rows.map(x => x.narration).join(' | ')}`);
    }
    // rows separated by a visible gap, date anywhere in the block: the gap strategy
    const lines = [];
    let bal = 1000;
    const items = [];
    let y = 760;
    for (let i = 0; i < 5; i++) {
      bal -= 10;
      const at = i % 2 ? 1 : 0;
      for (let j = 0; j < 3; j++) {
        if (j === at) items.push({ x0: 40, x1: 80, y, h: 8, str: `${10 + i}/05/2026` }, { x0: 330, x1: 360, y, h: 8, str: m(10) }, { x0: 470, x1: 510, y, h: 8, str: m(bal) });
        items.push({ x0: 110, x1: 160, y, h: 8, str: ['IMPS/ROW' + i, 'MIDDLE', 'END'][j] });
        y -= 10;
      }
      y -= 14;
    }
    const g = S.read([items], { joiner: 'space' });
    t.ok('gaps between rows: every narration whole', g.rows.every((x, i) => x.narration === `IMPS/ROW${i} MIDDLE END`), `${g.layout}: ${g.rows.map(x => x.narration).join(' | ')}`);
  }
  {
    // a row across a page break (top layout): the narration continues at the top of the next page
    const p1 = page([[[40, '10/05/2026'], [110, 'NEFT/FIRST'], [330, m(10)], [470, m(990)]], [[40, '11/05/2026'], [110, 'NEFT/SECOND'], [330, m(10)], [470, m(980)]], [[110, 'PART TWO']]]);
    const p2 = page([[[110, 'PART THREE']], [[40, '12/05/2026'], [110, 'NEFT/THIRD'], [330, m(10)], [470, m(970)]], [[110, 'MORE']]]);
    const r = S.read([p1, p2], { joiner: 'space', strategy: 'top' });
    t.eq('row across a page break keeps its narration', r.rows.map(x => x.narration), ['NEFT/FIRST', 'NEFT/SECOND PART TWO PART THREE', 'NEFT/THIRD MORE']);
  }

  t.section('Stage G: the narration joiner');
  {
    const pieces = list => list.map(p => p.map(text => ({ text, x0: 110, x1: 110 + text.length * 4 })));
    // cut words: the joined halves are words seen elsewhere ("UPI")
    const cut = S.decideJoiner(pieces([['UPI/CR/123/A'], ['U', 'PI/CR/456/B'], ['UPI/DR/789/C'], ['UP', 'I/CR/1/D'], ['UPI/X']]));
    t.eq('cut words → no space', cut.joiner, 'none');
    // word wrap: both halves are words of their own elsewhere ("HDFC", "BANK")
    const word = S.decideJoiner(pieces([['NEFT/HDFC', 'BANK LTD'], ['HDFC BANK'], ['RTGS/HDFC', 'BANK/X'], ['BANK HDFC']]));
    t.eq('word wrap → space', word.joiner, 'space');
    // fixed width: every first line the same length
    const fixed = S.decideJoiner(pieces([['ABCDEFGHIJKL', 'MN'], ['OPQRSTUVWXYZ', 'AB'], ['CDEFGHIJKLMN', 'OP'], ['QRSTUVWXYZAB', 'C'], ['DEFGHIJKLMNO', 'P']]));
    t.eq('fixed-width cut → no space', fixed.joiner, 'none');
  }
  {
    // the joiner is decided once per document and applied to every row
    const lines = [];
    let bal = 1000;
    for (let i = 0; i < 6; i++) { bal -= 10; lines.push([[40, `${10 + i}/05/2026`], [110, 'NEFT/HDFC'], [330, m(10)], [470, m(bal)]], [[110, 'BANK LTD/ACME']]); }
    lines.push([[40, '20/05/2026'], [110, 'HDFC BANK CHARGES'], [330, m(10)], [470, m(bal - 10)]]);
    const r = S.read([page(lines)]);
    t.eq('document joiner: word wrap → "NEFT/HDFC BANK LTD/ACME"', r.rows[0].narration, 'NEFT/HDFC BANK LTD/ACME');
    t.eq('…the same on every row', r.rows.slice(0, 6).every(x => x.narration === 'NEFT/HDFC BANK LTD/ACME'), true);
  }

  t.section('Stage G: special rows and validation');
  {
    const lines = [
      [[40, 'Date'], [110, 'Narration'], [330, 'Debit'], [400, 'Credit'], [470, 'Balance']],
      [[110, 'Opening Balance'], [470, m(1000)]],
      [[40, '10/05/2026'], [110, 'UPI/A'], [330, m(100)], [470, m(900)]],
      [[40, '11/05/2026'], [110, 'UPI/B'], [400, m(50)], [470, m(950)]],
      [[110, 'Total'], [330, m(100)], [400, m(50)]],
      [[110, 'Closing Balance'], [470, m(950)]]
    ];
    const r = S.read([page(lines)]);
    t.ok('opening, total and closing lines are not vouchers', r.rows.length === 2 && r.opening === 1000 && r.closing === 950 && r.accept === 'silent', `${r.rows.length} rows, ${r.opening} → ${r.closing}, ${r.accept}`);
    t.eq('trailing "Chq: 123456" moves to Ref', (() => { const x = { narration: 'NEFT/ACME Chq: 123456', ref: '' }; S.chqToRef(x); return [x.narration, x.ref]; })(), ['NEFT/ACME', '123456']);
  }
  {
    // serial numbers that skip: a row was lost → not silent
    const lines = [];
    let bal = 1000;
    [1, 2, 4, 5].forEach((n, i) => { bal -= 10; lines.push([[20, String(n)], [40, `${10 + i}/05/2026`], [110, 'UPI/A'], [330, m(10)], [470, m(bal)]]); });
    const r = S.read([page(lines)]);
    t.ok('serials skip → reviewed, not silent', r.issues.some(x => x.kind === 'serials') && r.accept !== 'silent', JSON.stringify(r.issues));
  }
  {
    // ambiguous day/month (every day ≤ 12, both orders run forward over a similar span): ask
    const lines = [[[110, 'Opening Balance'], [470, m(1000)]]];
    let bal = 1000;
    ['01/02/2026', '02/03/2026', '03/04/2026', '04/05/2026'].forEach(d => { bal -= 10; lines.push([[40, d], [110, 'UPI/A'], [330, m(10)], [470, m(bal)]]); });
    const r = S.read([page(lines)]);
    t.ok('ambiguous date order → Adjust reading', r.dateOrderAmbiguous && r.accept === 'mapping' && /ambiguous/.test(r.reason), `${r.accept} ${r.reason}`);
    const d = S.read([page(lines)], { dateOrder: 'mdy' });
    t.ok('…told "month first": silent', d.accept === 'silent' && d.rows[0].date === '2026-01-02');
  }

  t.section('Stage G: page totals, the grand total, the opening row');
  {
    // two pages of three rows; a page total under each; the grand total at the end
    const H = [[40, 'Date'], [110, 'Narration'], [330, 'Debit'], [400, 'Credit'], [470, 'Balance']];
    const mk = (wrong) => {
      let bal = 5000, day = 10, all = { dr: 0, cr: 0 };
      const pages = [];
      for (let p = 0; p < 2; p++) {
        const lines = [H], tot = { dr: 0, cr: 0 };
        for (let i = 0; i < 3; i++) {
          const dr = (i + p) % 2 ? 0 : 100 + 10 * i, cr = dr ? 0 : 250 + p;
          bal = N.round(bal - dr + cr); tot.dr += dr; tot.cr += cr;
          lines.push([[40, `${day++}/05/2026`], [110, `UPI/PERSON ${p}${i}`], ...(dr ? [[330, m(dr)]] : []), ...(cr ? [[400, m(cr)]] : []), [470, m(bal)]]);
        }
        all.dr += tot.dr; all.cr += tot.cr;
        lines.push([[110, 'Page Total'], [330, m(wrong && p === 1 ? tot.dr + 7 : tot.dr)], [400, m(tot.cr)]]);
        if (p === 1) lines.push([[110, 'Grand Total'], [330, m(all.dr)], [400, m(all.cr)]]);
        pages.push(page(lines));
      }
      return pages;
    };
    const r = S.read(mk(false));
    t.ok('page totals and the grand total are verified, no rows', r.rows.length === 6 && r.checks && r.checks.subtotals === 2 && r.checks.grand === true && r.accept === 'silent', `${r.rows.length} rows ${JSON.stringify(r.checks)} ${r.accept}`);
    const w = S.read(mk(true));
    t.ok('a page total that does not add up flags the rows it closes', w.issues.some(x => x.kind === 'subtotal' && x.rows === 3) && w.accept !== 'silent', JSON.stringify(w.issues));
  }
  {
    // the first dated row has only a balance: it is the opening balance, not a voucher
    const lines = [[[40, 'Date'], [110, 'Narration'], [330, 'Debit'], [400, 'Credit'], [470, 'Balance']], [[40, '01/05/2026'], [470, m(1000)]]];
    let bal = 1000;
    [[100, 0], [0, 40], [25, 0]].forEach(([dr, cr], i) => { bal = N.round(bal - dr + cr); lines.push([[40, `${String(2 + i).padStart(2, '0')}/05/2026`], [110, 'NEFT/ACME'], ...(dr ? [[330, m(dr)]] : []), ...(cr ? [[400, m(cr)]] : []), [470, m(bal)]]); });
    const r = S.read([page(lines)]);
    t.ok('a balance-only first dated row is the opening balance', r.rows.length === 3 && r.opening === 1000 && r.accept === 'silent', `${r.rows.length} rows, opening ${r.opening}, ${r.accept}`);
  }
  {
    // one unsigned amount column; the balance carries Cr/Dr and so does the transaction's sign
    const lines = [[[40, 'Date'], [110, 'Narration'], [380, 'Amount'], [470, 'Balance']], [[110, 'Opening Balance'], [470, m(1000) + ' Cr']]];
    let bal = 1000;
    [-300, 120, -900, 50].forEach((a, i) => { bal = N.round(bal + a); lines.push([[40, `${10 + i}/05/2026`], [110, 'UPI/TEST PERSON'], [380, m(Math.abs(a))], [470, m(Math.abs(bal)) + (bal < 0 ? ' Dr' : ' Cr')]]); });
    const r = S.read([page(lines)]);
    t.eq('balances with Cr/Dr: an overdraft crosses zero, the amounts take the balance\'s direction', r.rows.map(x => [x.debit, x.credit, x.balance]), [[300, 0, 700], [0, 120, 820], [900, 0, -80], [0, 50, -30]]);
  }
};
if (require.main === module) module.exports().then(() => t.done());
