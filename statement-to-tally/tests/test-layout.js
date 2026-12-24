// Stage C–E unit tests: lines, furniture, columns from geometry, fragment repair, header stacking and hints.
const { t } = require('./lib/check');
const K = require('../js/core/tokens.js');
const Y = require('../js/core/layout.js');

// a page from rows of [x, text] cells, `gap` points apart
const page = (rows, { y0 = 760, gap = 12, h = 8, right = new Set() } = {}) => rows.flatMap((cells, i) => cells.map(([x, s]) => {
  const w = String(s).length * h * 0.5;
  return right.has(x) ? { x0: x - w, x1: x, y: y0 - i * gap, h, str: s } : { x0: x, x1: x + w, y: y0 - i * gap, h, str: s };
}));
const model = (pages, opts) => Y.analyse(pages.map((items, i) => K.fromItems(items, i + 1)), opts);

module.exports = async function run() {
  t.section('Stage C: furniture');
  {
    const mk = p => page([[[40, 'Sample Bank  Statement']], [[40, 'Date'], [120, 'Details'], [420, 'Balance']],
      [[40, `0${p}/04/2026`], [120, 'UPI/A'], [420, `1,00${p}.00`]], [[40, `1${p}/04/2026`], [120, 'UPI/B'], [420, `2,00${p}.00`]], [[300, `Page ${p} of 3`]]]);
    const m = model([mk(1), mk(2), mk(3)]);
    const furn = m.lines.filter(l => l.furniture).map(l => l.text);
    t.ok('the repeated title and "Page n of 3" are furniture', furn.filter(x => /Sample Bank/.test(x)).length === 3 && furn.filter(x => /^Page/.test(x)).length === 3, furn.join(' | '));
    t.ok('transaction lines never are', !m.lines.some(l => l.furniture && l.txn));
    const tail = p => page([[[40, '01/04/2026'], [120, 'UPI/A'], [420, '1,000.00']], [[120, `Chq: 12345678${p}0`]]]);
    const m2 = model([tail(1), tail(2), tail(3)]);
    t.ok('a row tail at the same height on every page (digits differ) is not furniture', !m2.lines.some(l => l.furniture));
  }

  {
    // a letterhead block printed again in the middle of a page (two logical pages on one sheet), its page number
    // and print time differing: furniture at any height; the table continues under the repeated header
    const head = n => [[[40, 'Demo Bank Ltd  MG ROAD BRANCH']], [[40, `Statement page ${n}   printed 21-12-2026 1${n}:0${n}`]], [[40, 'www.example.com/statements']],
      [[40, 'Date'], [120, 'Details'], [330, 'Debit'], [420, 'Balance']]];
    const rows = (k) => [0, 1, 2, 3].map(i => [[40, `${10 + k * 4 + i}/04/2026`], [120, `UPI/PERSON ${k}${i}`], [330, '10.00'], [420, (1000 - 10 * (k * 4 + i + 1)).toFixed(2)]]);
    const p1 = page([...head(1), ...rows(0), ...head(2), ...rows(1)], { right: new Set([330, 420]) });
    const p2 = page([...head(3), ...rows(2)], { right: new Set([330, 420]) });
    const m = model([p1, p2]);
    const mid = m.lines.filter(l => l.page === 1 && /Demo Bank|Statement page|example\.com/.test(l.text));
    t.ok('a letterhead repeated mid-page is furniture there too', mid.length === 6 && mid.every(l => l.furniture), mid.map(l => `${l.furniture ? '' : '!'}${l.text}`).join(' | '));
    t.eq('…and no row line is', m.lines.filter(l => l.furniture && /UPI\/PERSON/.test(l.text)).length, 0);
  }
  {
    // a monospace report whose columns are one space apart: the rows' common starts split the runs
    const P = 6, it = (s, col, row) => ({ x0: 30 + col * P, x1: 30 + (col + s.length) * P, y: 760 - row * 12, h: 10, str: s });
    const body = [['Tran Id  Narration            Branch    Amount'], ['S1234567 UPI/ACME TRADERS     MG ROAD   100.00'], ['S7654321 NEFT/KIRAN MEHTA     CIVIL LNS 250.00'],
      ['S1111111 BY CASH              MG ROAD    75.00'], ['S2222222 RTGS/BLUE LOTUS      MG ROAD   300.00'], ['S3333333 ACH/DEMO POWER LTD   STN ROAD   10.00']];
    const items = body.map(([s], r) => it(s, 0, r));
    for (let r = 0; r < 18; r++) items.push(it('NOTE LINE ' + r, 0, 10 + r));
    const M = model([items]);
    const l = M.lines.find(x => /ACME/.test(x.text));
    t.ok('single-space columns of a monospace report are split by the rows', l && l.tokens.map(x => x.text).includes('MG ROAD') && l.tokens.some(x => /^UPI\/ACME TRADERS$/.test(x.text)), l && l.tokens.map(x => x.text).join(' | '));
  }

  t.section('Stage D: columns from geometry');
  {
    const R = new Set([380, 460, 540]);
    const rows = [[[40, 'Date'], [100, 'Particulars'], [380, 'Debit'], [460, 'Credit'], [540, 'Balance']]];
    let bal = 1000;
    for (let i = 0; i < 6; i++) {
      const dr = i % 2 ? 0 : 10 * (i + 1), cr = i % 2 ? 25.5 : 0; bal += cr - dr;
      rows.push([[40, `${10 + i}/04/2026`], [100, i === 2 ? 'NEFT/RAMESH KUMAR/A LONG REMARK' : `UPI/P${i}`], ...(dr ? [[380, dr.toFixed(2)]] : []), ...(cr ? [[460, cr.toFixed(2)]] : []), [540, bal.toFixed(2)]]);
      if (i === 3) rows.push([[100, '123456789']]);
    }
    const m = model([page(rows, { right: R })]);
    t.eq('five columns: date, text, three numbers', m.cols.map(c => c.kind), ['data', 'text', 'data', 'data', 'data']);
    t.ok('a digit-only narration line stays in the narration column', m.cols[1].profile.id >= 1 || m.cols[1].profile.int >= 1);
    t.ok('numbers of varying width are right-aligned', m.cols[4].rightAligned);
    t.eq('header labels found over the columns', m.cols.map(c => c.label), ['Date', 'Particulars', 'Debit', 'Credit', 'Balance']);
    t.eq('header hints', m.cols.map(c => c.hint), ['date', 'narration', 'debit', 'credit', 'balance']);
  }
  {
    // no header at all: columns still come from the values
    const rows = [];
    for (let i = 0; i < 5; i++) rows.push([[40, `0${i + 1}-NOV-2026`], [130, `IMPS/X${i}`], [400, `${i + 1},000.00`], [500, `${9 - i},000.00`]]);
    const m = model([page(rows)]);
    t.eq('no header: 4 columns from the values alone', m.cols.length, 4);
    t.eq('no header: no labels', m.header, null);
  }

  t.section('Stage D: fragment repair');
  {
    const R = new Set([500]);
    const rows = [[[40, '01/09/2026'], [200, '54,00,000.00'], [500, '1,33,38,243.3']], [[500, '6']], [[40, '02/09/2026'], [200, '26,031.00'], [500, '1,33,12,212.3']], [[500, '6']]];
    const m = model([page(rows, { right: R })]);
    const bal = m.lines.flatMap(l => l.tokens).filter(x => x.x1 >= 499).map(x => x.text);
    t.eq('a wrapped last digit joins its number', bal, ['1,33,38,243.36', '1,33,12,212.36']);
    const split = model([page([[[55, '01-NOV-'], [200, '1300'], [400, '502392.75']], [[68, '2026']], [[55, '02-NOV-'], [200, '18'], [400, '502374.75']], [[68, '2026']]])]);
    t.eq('a date split over two lines is joined', split.lines.flatMap(l => l.tokens).filter(x => x.k === 'date').map(x => x.text), ['01-NOV-2026', '02-NOV-2026']);
    const pb = model([page([[[55, '01-NOV-2026'], [200, '1300'], [400, '502392.75']], [[55, '02-NOV-'], [200, '18'], [400, '502374.75']]]), page([[[68, '2026']], [[55, '03-NOV-2026'], [200, '5'], [400, '502369.75']]])]);
    t.ok('… also across a page break', pb.lines.flatMap(l => l.tokens).some(x => x.k === 'date' && x.text === '02-NOV-2026' && x.page === 1));
    const keep = model([page([[[40, '01/04/2026'], [200, '8.5'], [400, '1,000.00']], [[40, '02/04/2026'], [200, '18'], [400, '982.00']]], { gap: 9 })]);
    t.ok('"8.5" with the next row\'s "18" below is not joined (that line has a date)', keep.lines.flatMap(l => l.tokens).some(x => x.text === '8.5'));
  }

  t.section('Stage E: header stacking and hints');
  t.eq('"Transactio" + "n ID" → "Transaction ID"', Y.joinStack(['Transactio', 'n ID']), 'Transaction ID');
  t.eq('"Transaction" + "Amount(INR)" keeps the space', Y.joinStack(['Transaction', 'Amount(INR)']), 'Transaction Amount(INR)');
  t.eq('a lone ")" is dropped', Y.joinStack(['Available', 'Balance(INR', ')']), 'Available Balance(INR');
  const hints = [['Txn Posted Date', 'date'], ['Value Date', 'valueDate'], ['Transaction ID', 'txnId'], ['Withdrawal (Dr.)', 'debit'], ['Deposit (Cr.)', 'credit'],
    ['Transaction Amount(INR)', 'amount'], ['Available Balance(INR', 'balance'], ['Cr/Dr', 'drcr'], ['No.', 'serial'], ['ChequeNo.', 'ref'], ['Chq/Ref. No.', 'ref'],
    ['Narrative', 'narration'], ['Txn Details', 'narration'], ['Money Out', 'debit'], ['Tran Type', 'ignore'], ['Particulars', 'narration'], ['Withdrawal Amount (INR )', 'debit'], ['Something Else', '']];
  let bad = 0;
  for (const [s, want] of hints) { const got = Y.hintOf(s).hint; if (got !== want) { bad++; t.log(`    "${s}": ${got}, want ${want}`); } }
  t.eq(`header hints (${hints.length} labels)`, bad, 0);
  {
    // 3-line stacked header (Federal-like) and a title further up that spans columns
    const rows = [[[40, 'Statement of Account for the period 01-11-2026 to 30-11-2026']], [[323, 'Tran'], [357, 'Cheque']], [[54, 'Date'], [210, 'Particulars'], [400, 'Withdrawals'], [480, 'Balance']], [[323, 'Type'], [358, 'Details']]];
    const pg = page(rows, { gap: 4.3 }).map(it => it.str.startsWith('Statement') ? { ...it, y: it.y + 30 } : it);
    let bal = 900;
    for (let i = 0; i < 4; i++) { bal -= 10; pg.push(...page([[[54, `0${i + 1}-11-2026`], [210, 'IMPS/X'], [323, 'D'], [420, '10.00'], [480, bal.toFixed(2)]]], { y0: 730 - i * 20 })); }
    const m = model([pg]);
    t.ok('stacked header found, the title is not part of it', m.header && m.header.lines.length === 3 && !m.header.lines.some(l => /Statement/.test(l.text)), m.header && m.header.lines.map(l => l.text).join(' / '));
    t.ok('"Tran" over "Type" names the D/C column', m.cols.some(c => c.label === 'Tran Type'));
  }
};
if (require.main === module) module.exports().then(() => t.done());
