// Step 7 unit tests: spreadsheets through the universal reader (js/core/sheets.js, tokens.fromGrid). Made-up data.
const XLSX = require('xlsx');
const { t } = require('./lib/check');
const K = require('../js/core/tokens.js');
const SH = require('../js/core/sheets.js');

const book = (aoa, opts = {}) => {
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  if (opts.merges) ws['!merges'] = opts.merges;
  if (opts.dateCells) for (const a of opts.dateCells) ws[a].z = 'dd/mm/yyyy';
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
};
const csv = text => new Uint8Array(Buffer.from(text, 'utf8'));
const rowsOf = (n, f) => Array.from({ length: n }, (_, i) => f(i));

module.exports = async function run() {
  t.section('Sheets: cells to tokens');
  {
    const serials = K.typeTokens(K.fromGrid([['Date', 'Ref'], [46113, 51234], [46114, 50111], [46116, 59876]]));
    t.ok('a column of date serials in date order becomes dates', serials.filter(x => x.col === 0 && x.row > 0).every(x => x.k === 'date'));
    t.ok('five-digit references out of order stay numbers', serials.filter(x => x.col === 1 && x.row > 0).every(x => x.k !== 'date'));
    const d = serials.find(x => x.col === 0 && x.row === 1);
    t.eq('serial 46113 is 1 Apr 2026', [d.d.a, d.d.b, d.d.y], [1, 4, 2026]);
    const amt = K.typeTokens(K.fromGrid([['12000.00', '12000']]));
    t.eq('"12000.00" in a CSV cell is an amount', amt[0].k, 'amount');
    const merged = K.fromGrid([['Amount', ''], ['Withdrawal', 'Deposit']], 1, [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }]);
    t.ok('a merged cell spans its columns', merged[0].merged && merged[0].x1 > K.CELL_W);
  }

  t.section('Sheets: workbook files');
  {
    // a date cell must give the same calendar day in every time zone
    const data = book([['Date', 'Narration', 'Debit', 'Credit', 'Balance'], [46252, 'UPI/ASHA RAO/111122223333', 100, '', 900], [46253, 'NEFT/MEERA NAIK', '', 50, 950]], { dateCells: ['A2', 'A3'] });
    const s = SH.workbookSheets(XLSX, data, 'x.xlsx');
    const d = s[0].grid[1][0];
    t.ok('an Excel date cell is its calendar day (18 Aug 2026)', d instanceof Date && d.getFullYear() === 2026 && d.getMonth() === 7 && d.getDate() === 18, String(d));
    const r = SH.readSheets(s, null);
    t.eq('read through the same reader: dates', r.rows.map(x => x.date), ['2026-08-18', '2026-08-19']);
    t.eq('opening from the first row', r.opening, 1000);
  }

  t.section('Sheets: layouts');
  {
    // two header rows with a merged "Amount" over Withdrawal | Deposit
    const aoa = [['Sample Bank'], [], ['Date', 'Particulars', 'Amount', '', 'Balance'], ['', '', 'Withdrawal', 'Deposit', '']];
    let bal = 5000;
    for (const row of rowsOf(6, i => { const cr = i % 2 === 1, v = 100 + i * 10; bal += cr ? v : -v; return [`0${i + 1}/07/2026`, 'UPI/RAVI KHANNA/' + (111100 + i), cr ? '' : v, cr ? v : '', bal]; })) aoa.push(row);
    const s = SH.workbookSheets(XLSX, book(aoa, { merges: [{ s: { r: 2, c: 2 }, e: { r: 2, c: 3 } }] }), 'm.xlsx');
    const r = SH.readSheets(s, null);
    t.ok('merged two-row header: 6 rows, 100%, silent', r.rows.length === 6 && r.score.ok === 6 && r.accept === 'silent', `${r.rows.length} ${r.accept}`);
    const pv = SH.previewSheet(s, {});
    t.eq('preview: header row and labels', [pv.headerRow, pv.cols.map(c => c.label).join('|')], [2, 'Date|Particulars|Amount Withdrawal|Deposit|Balance']);
    t.eq('preview: types', pv.cols.map(c => c.type).join(), 'date,narration,debit,credit,balance');
  }
  {
    // an overdraft opening written with a minus: "Opening Balance -632.63"
    const text = ['Opening Balance,,,-632.63', 'RTGS/ORBIT TRAVELS,13-May-26,1197.88,565.25', 'TO TRANSFER-ASHA RAO,16-May-26,1453.09,887.84 Dr', 'BY TRANSFER-MEERA NAIK,17-May-26,1000.00,112.16'].join('\n');
    const r = SH.readSheets(SH.workbookSheets(XLSX, csv(text), 'o.csv'), null);
    t.eq('a negative opening keeps its minus', r.opening, -632.63);
    t.eq('so the first unsigned amount is a deposit', [r.rows[0].debit, r.rows[0].credit], [0, 1197.88]);
  }
  {
    // narrations carried on to the next rows, word-wrapped at 22 characters: joined with spaces
    const lines = ['Date,Narration,Amount,Balance', ',Opening Balance,,1000.00'];
    let bal = 1000;
    const narr = ['UPI/ORBIT TRAVELS/orbit@okaxis/HOTEL BOOKING', 'NEFT/SUNRISE ENTERPRISES/INVOICE 2231', 'UPI/MEERA NAIK/meera@okicici/RENT FOR JULY', 'IMPS/P2A/111122223333/RAVI KHANNA/LOAN REPAY'];
    narr.forEach((n, i) => {
      bal -= 10;
      const parts = []; let cur = '';
      for (const w of n.split(' ')) { if (cur && (cur + ' ' + w).length > 22) { parts.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
      parts.push(cur);
      lines.push(`0${i + 1}/07/2026,${parts[0]},10.00 Dr,${bal.toFixed(2)}`);
      for (const p of parts.slice(1)) lines.push(`,${p},,`);
    });
    const r = SH.readSheets(SH.workbookSheets(XLSX, csv(lines.join('\n')), 'w.csv'), null);
    t.eq('carried-on narrations joined with spaces', r.rows.map(x => x.narration), narr);
  }
  {
    // title rows straight above one-line rows (no header): not part of the first narration
    const text = ['Sample Bank', 'Account Holder: ASHA RAO', 'UPI/ORBIT TRAVELS/1,01/07/2026,100.00 Cr,1100.00', 'UPI/MEERA NAIK/2,02/07/2026,50.00 Dr,1050.00', 'NEFT/RAVI KHANNA/3,03/07/2026,25.00 Dr,1025.00'].join('\n');
    const r = SH.readSheets(SH.workbookSheets(XLSX, csv(text), 't.csv'), null);
    t.eq('the first narration has no title in it', r.rows[0].narration, 'UPI/ORBIT TRAVELS/1');
  }
};
if (require.main === module) module.exports().then(() => t.done());
