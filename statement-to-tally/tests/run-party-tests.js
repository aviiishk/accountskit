// node tests/run-party-tests.js
// Tests party extraction, header detection, dates, amounts and small tables with the universal reader in js/core.
const fs = require('fs');
const path = require('path');
const core = f => require(path.join(__dirname, '..', 'js', 'core', f));
const C = Object.assign({}, core('normalise.js'), core('sheets.js'), core('party.js'));
const R = core('solve.js');

let failed = 0;
const line = (...cols) => console.log(cols.join(' | '));
const section = t => console.log('\n=== ' + t + ' ===');

// ---------- 1. party names ----------
section('Party names (tests/narration-fixtures.json)');
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, 'narration-fixtures.json'), 'utf8')).cases;
const normName = s => String(s).toLowerCase().replace(/[^a-z0-9& ]/g, '').replace(/\s+/g, ' ').trim();
const perBank = {}, reportedFails = [];
for (const c of fixtures) {
  const r = C.extractParty(c.narration);
  const got = r.ledger ? '@' + r.ledger : r.party;
  const pass = c.expect.startsWith('@') ? got === c.expect : !got.startsWith('@') && normName(got) === normName(c.expect);
  const b = (perBank[c.bank] = perBank[c.bank] || { pass: 0, fail: 0 });
  b[pass ? 'pass' : 'fail']++;
  line(c.bank.padEnd(10), c.source.padEnd(8), c.narration.slice(0, 70).padEnd(70), ('"' + c.expect + '"').padEnd(32), ('"' + got + '"').padEnd(32), pass ? 'PASS' : 'FAIL');
  if (!pass) { if (c.source === 'observed') failed++; else reportedFails.push(c); }
}
section('Party names per bank');
for (const [b, n] of Object.entries(perBank)) line(b.padEnd(10), `${n.pass} pass`, `${n.fail} fail`);
const tot = Object.values(perBank).reduce((a, n) => ({ pass: a.pass + n.pass, fail: a.fail + n.fail }), { pass: 0, fail: 0 });
line('TOTAL'.padEnd(10), `${tot.pass} pass`, `${tot.fail} fail`);
if (reportedFails.length) { console.log('Failing "reported" cases:'); for (const c of reportedFails) console.log('  ' + c.bank + ': ' + c.narration); }

// ---------- 2. header detection ----------
section('Header detection (PART 0 layouts)');
const HEADERS = {
  'SBI online': ['Txn Date', 'Value Date', 'Description', 'Ref No./Cheque No.', 'Debit', 'Credit', 'Balance'],
  'SBI branch': ['Post Date', 'Value Date', 'Details', 'Chq.No', 'Debit', 'Credit', 'Balance'],
  'HDFC': ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
  'ICICI older': ['DATE', 'MODE', 'PARTICULARS', 'DEPOSITS', 'WITHDRAWALS', 'BALANCE'],
  'ICICI detailed': ['S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount (INR )', 'Deposit Amount (INR )', 'Balance (INR )'],
  'Axis': ['Tran Date', 'Chq No', 'Particulars', 'Debit', 'Credit', 'Balance', 'Init. Br'],
  'Union': ['S.No', 'Date', 'Transaction Id', 'Remarks', 'Amount(Rs.)', 'Balance(Rs.)'],
  'PNB': ['Date', 'Remarks', 'Instrument ID', 'Amount', 'Type', 'Balance'],
  'BoB branch': ['DATE', 'PARTICULARS', 'CHQ.NO.', 'WITHDRAWALS', 'DEPOSITS', 'BALANCE'],
  'BoB World': ['Date', 'Value Date', 'Transaction Details', 'Cheque Number', 'Debit', 'Credit', 'Balance'],
  'IDBI': ['Srl', 'Txn Date', 'Value Date', 'Cheque No', 'Description', 'CR/DR', 'CCY', 'Amount (INR)', 'Balance (INR)'],
  'Value Date only': ['Value Date', 'Narration', 'Debit', 'Credit', 'Balance']
};
// Expected column for each role, by header text.
const EXPECT = {
  'SBI online': { date: 'Txn Date', narration: 'Description', debit: 'Debit', credit: 'Credit', balance: 'Balance' },
  'SBI branch': { date: 'Post Date', narration: 'Details', debit: 'Debit', credit: 'Credit', balance: 'Balance' },
  'HDFC': { date: 'Date', narration: 'Narration', debit: 'Withdrawal Amt.', credit: 'Deposit Amt.', balance: 'Closing Balance' },
  'ICICI older': { date: 'DATE', narration: 'PARTICULARS', debit: 'WITHDRAWALS', credit: 'DEPOSITS', balance: 'BALANCE' },
  'ICICI detailed': { date: 'Transaction Date', narration: 'Transaction Remarks', debit: 'Withdrawal Amount (INR )', credit: 'Deposit Amount (INR )', balance: 'Balance (INR )' },
  'Axis': { date: 'Tran Date', narration: 'Particulars', debit: 'Debit', credit: 'Credit', balance: 'Balance' },
  'Union': { date: 'Date', narration: 'Remarks', amount: 'Amount(Rs.)', balance: 'Balance(Rs.)' },
  'PNB': { date: 'Date', narration: 'Remarks', amount: 'Amount', drcr: 'Type', balance: 'Balance' },
  'BoB branch': { date: 'DATE', narration: 'PARTICULARS', debit: 'WITHDRAWALS', credit: 'DEPOSITS', balance: 'BALANCE' },
  'BoB World': { date: 'Date', narration: 'Transaction Details', debit: 'Debit', credit: 'Credit', balance: 'Balance' },
  'IDBI': { date: 'Txn Date', narration: 'Description', amount: 'Amount (INR)', drcr: 'CR/DR', balance: 'Balance (INR)' },
  'Value Date only': { date: 'Value Date', narration: 'Narration', debit: 'Debit', credit: 'Credit', balance: 'Balance' }
};
// Lay each header out as PDF text items over four made-up rows and read it with the universal reader
// (stages C–F): the column each role lands in must be the one under the expected label.
const money = v => C.money(v);
function filler(label, i) {
  if (/^(s\.? ?no\.?|srl)$/i.test(label)) return String(i + 1);
  if (/value/i.test(label)) return `${13 + i}/04/2026`;
  if (/chq|cheque|ref|instrument|transaction id/i.test(label)) return '00012' + i;
  if (/^ccy$/i.test(label)) return 'INR';
  if (/init/i.test(label)) return '12' + i;
  return '';
}
function layoutRead(heads, roles) {
  const X = []; let x = 20;
  for (const h of heads) { X.push(x); x += Math.max(h.length * 5, h === roles.narration ? 120 : 60) + 30; }
  const items = [];
  const put = (k, y, s) => { if (s !== '') items.push({ x0: X[k], x1: X[k] + String(s).length * 4.2, y, h: 8, str: String(s) }); };
  heads.forEach((h, k) => put(k, 700, h));
  const col = r => heads.indexOf(roles[r]);
  let bal = 1000;
  for (let i = 0; i < 4; i++) {
    const dr = i % 2 ? 100 + i : 0, cr = i % 2 ? 0 : 250 + i, y = 688 - i * 12;
    bal = Math.round((bal - dr + cr) * 100) / 100;
    heads.forEach((h, k) => put(k, y, filler(h, i)));
    put(col('date'), y, `${13 + i}/04/2026`);
    put(col('narration'), y, `UPI/PARTY ${i}/SBIN/12345678${i}`);
    if (roles.amount) {
      if (roles.drcr) { put(col('amount'), y, money(dr || cr)); put(col('drcr'), y, dr ? 'DR' : 'CR'); }
      else put(col('amount'), y, money(dr || cr) + (dr ? ' (Dr)' : ' (Cr)'));
    } else { if (dr) put(col('debit'), y, money(dr)); if (cr) put(col('credit'), y, money(cr)); }
    put(col('balance'), y, money(bal));
  }
  return R.readStatement([items], null);
}
for (const [bank, heads] of Object.entries(HEADERS)) {
  const want = EXPECT[bank];
  const res = layoutRead(heads, want);
  const found = {};
  for (const c of res.model ? res.model.cols : []) { const role = res.roles[c.id]; if (role && !(role in found)) found[role] = c.label; }
  const bad = Object.entries(want).filter(([t, h]) => found[t] !== h).map(([t, h]) => `${t}: want "${h}", got "${found[t] || ''}"`);
  const full = res.rows.length === 4 && res.score.ok === 4;
  // The same row as a spreadsheet header: the reader finds it there too.
  const sheet = C.readSheets([{ name: 'S', grid: [heads, heads.map((h, k) => k === heads.indexOf(want.date) ? '13/04/2026' : '')], merges: [] }], null);
  const table = !!(sheet.model && sheet.model.header);
  const ok = !bad.length && full && table;
  if (!ok) failed++;
  line(bank.padEnd(16), ok ? 'PASS' : 'FAIL', Object.entries(found).map(([t, h]) => `${t}=${h}`).join(', '), bad.join('; '), full ? '' : `read ${res.score.ok}/${res.rows.length}`, table ? '' : 'the sheet reader did not find the header');
}
// A header split over two lines ("Withdrawal" / "Amt.").
{
  const l1 = [['Date', 20], ['Narration', 90], ['Withdrawal', 300], ['Deposit', 380], ['Closing', 460]].map(([s, x]) => ({ x0: x, x1: x + s.length * 5, y: 700, h: 8, str: s }));
  const l2 = [['Amt.', 305], ['Amt.', 385], ['Balance', 460]].map(([s, x]) => ({ x0: x, x1: x + s.length * 5, y: 691, h: 8, str: s }));
  const rows = [['13/04/2026', 'UPI/ASHA RAO', '100.00', '', '900.00'], ['14/04/2026', 'NEFT/MEERA NAIK', '', '50.00', '950.00'], ['15/04/2026', 'IMPS/RAVI DAS', '25.00', '', '925.00']]
    .flatMap((r, i) => r.map((s, k) => s && { x0: [20, 90, 305, 385, 460][k], x1: [20, 90, 305, 385, 460][k] + s.length * 4.2, y: 679 - i * 12, h: 8, str: s }).filter(Boolean));
  const res = R.readStatement([[...l1, ...l2, ...rows]], null);
  const h = res.model && res.model.header;
  const labels = res.model ? res.model.cols.map(c => `${res.roles[c.id]}=${c.label}`) : [];
  const ok = !!h && h.lines.length === 2 && labels.join(', ') === 'date=Date, narration=Narration, debit=Withdrawal Amt., credit=Deposit Amt., balance=Closing Balance';
  if (!ok) failed++;
  line('Two-line header'.padEnd(16), ok ? 'PASS' : 'FAIL', labels.join(', ') || 'no header found');
}

// ---------- 3. dates ----------
section('Dates (always day first)');
const DATES = [['1 Sep 2023', '2023-09-01'], ['10/12/22', '2022-12-10'], ['17-06-20', '2020-06-17'], ['07-10-2019', '2019-10-07'], ['28/06/2024 10:15:22 AM', '2024-06-28'], ['05-Sep-2026', '2026-09-05'], [45000, '2023-03-15'], ['11/04/2026', '2026-04-11'], ['11.04.2026', '2026-04-11'], ['2026-04-11', '2026-04-11'], ['5-Sep-26', '2026-09-05']];
for (const [inp, want] of DATES) {
  const got = C.parseDate(inp);
  if (got !== want) failed++;
  line(JSON.stringify(inp).padEnd(26), want, got, got === want ? 'PASS' : 'FAIL');
}

// ---------- 4. amounts ----------
section('Amounts');
const AMTS = [['1,23,456.78', 123456.78], ['339637.00', 339637], ['5956.65Cr', 5956.65], ['8,06,664.00Dr', -806664], ['528.50 (Cr)', 528.5], ['528.50 Cr', 528.5], ['(500.00)', -500], ['-584,141.00', -584141], ['₹ 1,000', 1000], ['Rs. 250', 250], ['0.00', 0], ['-', null], ['', null], ['100.00 (Dr)', -100]];
for (const [inp, want] of AMTS) {
  const a = C.parseAmount(inp);
  const got = a == null ? null : (a.sign < 0 ? -a.value : a.value);
  const ok = got === want || (got === 0 && want === 0);
  if (!ok) failed++;
  line(JSON.stringify(inp).padEnd(18), String(want).padEnd(10), String(got).padEnd(10), ok ? 'PASS' : 'FAIL');
}

// ---------- 5. a table read end to end: newest first, single amount with (Dr)/(Cr), footers ----------
section('Table: Union-style, newest first');
{
  const grid = [
    ['Statement of account'],
    ['S.No', 'Date', 'Transaction Id', 'Remarks', 'Amount(Rs.)', 'Balance(Rs.)'],
    ['1', '03/04/2026', 'S1', 'UPIAR/321287105988/DR/MOHIT KUMAR/PYTM/paytm-12345678', '100.00 (Dr)', '900.00 (Cr)'],
    ['2', '02/04/2026', 'S2', 'UPIAB/357711767663/CR/POOJA SHARMA/SBIN/9876543210@p', '500.00 (Cr)', '1,000.00 (Cr)'],
    ['3', '01/04/2026', 'S3', 'ATM CASH 42121 Balrampur', '500.00 (Dr)', '500.00 (Cr)'],
    ['', '', '', 'Closing Balance 900.00 Cr', '', '']
  ];
  const r = C.readSheets([{ name: 'S', grid, merges: [] }], null);
  const ok = r.rows.length === 3 && r.rows[0].date === '2026-04-01' && r.rows.every(x => x.ok) && r.opening === 1000 && r.closing === 900 && r.rows[2].debit === 100;
  if (!ok) failed++;
  line('rows ' + r.rows.length, 'opening ' + r.opening, 'closing ' + r.closing, 'all ok ' + r.rows.every(x => x.ok), ok ? 'PASS' : 'FAIL');
}
section('Table: ICICI-style (Deposits before Withdrawals, B/F and Total rows, ******** row)');
{
  const grid = [
    ['DATE', 'MODE', 'PARTICULARS', 'DEPOSITS', 'WITHDRAWALS', 'BALANCE'],
    ['********', '', '********', '', '', ''],
    ['01-04-2026', '', 'B/F', '', '', '1,000.00'],
    ['02-04-2026', '', 'UPI/RAJESH PATEL/rajesh.p@okhdfcbank/Payment/HDFC BANK/412345678901/ICI1a2', '', '200.00', '800.00'],
    ['', '', 'continued text', '', '', ''],
    ['03-04-2026', '', 'NEFT-SBIN123456789012-MR RAMESH GARG-/ATTN//INB', '300.00', '', '1,100.00'],
    ['', '', 'Total:', '300.00', '200.00', '']
  ];
  const r = C.readSheets([{ name: 'S', grid, merges: [] }], null);
  const ok = r.rows.length === 2 && r.opening === 1000 && r.rows.every(x => x.ok) && r.rows[0].debit === 200 && r.rows[1].credit === 300 && /continued text$/.test(r.rows[0].narration);
  if (!ok) failed++;
  line('rows ' + r.rows.length, 'opening ' + r.opening, 'narration: ' + r.rows[0].narration, ok ? 'PASS' : 'FAIL');
}

console.log('\n' + (failed ? `${failed} FAILED` : 'ALL PASSED'));
process.exit(failed ? 1 : 0);
