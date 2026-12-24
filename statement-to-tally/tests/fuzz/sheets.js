// Spreadsheet versions of the fuzz statements (step 7): the same truth (tests/fuzz/out/fz-<seed>.json) written as
// an XLSX or CSV file, then read through js/core/sheets.js like an upload. Made-up data only.
// Varies: CSV or XLSX; dates as text in the statement's format, as Excel dates or as bare date serials; amounts as
// numbers or as text with grouping; money as debit/credit columns, amount + Dr/Cr column, signed amount, amount
// with a Dr/Cr suffix or one unsigned amount; known, unknown or no header (one or two header rows); title rows;
// opening, closing and total rows; narrations in one cell, as lines inside the cell or carried on to the next rows;
// newest first. And the file itself (Part 7), on the CSV side, from a stream of its own: CSV, Excel 97–2003, or a
// ".xls" that is an HTML table or tab-separated text; delimiters , ; tab |; UTF-8 (with or without a BOM),
// UTF-16 LE/BE or Windows-1252; amounts with ₹, Rs. or a foreign code before or after them; Devanagari digits;
// Hindi month names.
const XLSX = require('xlsx');
const SH = require('../../js/core/sheets.js');

// header words: listed ones and synonyms no list has (as tests/fuzz/gen.py)
const HEAD = {
  date: [['Date', 'Txn Date', 'Transaction Date', 'Post Date', 'Tran Date'], ['When', 'Day', 'Entry On']],
  valueDate: [['Value Date', 'Value Dt'], ['Val. On', 'Effective']],
  narration: [['Narration', 'Description', 'Particulars', 'Transaction Remarks', 'Details'], ['What', 'Info', 'Purpose']],
  ref: [['Chq/Ref No', 'Cheque No', 'Ref No', 'Reference'], ['Instr.', 'Voucher']],
  txnId: [['Transaction ID', 'Tran Id'], ['Unique Key']],
  serial: [['Sl No', 'S.No', 'Sr No', '#'], ['Row']],
  branch: [['Branch', 'Branch Code'], ['Office']],
  junk: [['Mode', 'Currency'], ['Channel Kind']],
  debit: [['Withdrawal Amt', 'Debit', 'Withdrawals', 'Dr Amount'], ['Out', 'Spent', 'Paid']],
  credit: [['Deposit Amt', 'Credit', 'Deposits', 'Cr Amount'], ['In', 'Got', 'Received']],
  amount: [['Amount', 'Transaction Amount', 'Amount (INR)'], ['Sum', 'Value']],
  drcr: [['Dr/Cr', 'Cr/Dr', 'Type'], ['Side']],
  balance: [['Balance', 'Balance (INR)', 'Running Balance', 'Closing Balance'], ['Left', 'Remaining', 'Holding']]
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = n => String(n).padStart(2, '0');

function rng(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  const r = () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  r.pick = a => a[Math.floor(r() * a.length)];
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  return r;
}
function dateText(iso, f) {
  const [y, m, d] = iso.split('-').map(Number), yy = pad(y % 100);
  return ({ 'dd/mm/yyyy': `${pad(d)}/${pad(m)}/${y}`, 'dd-mm-yyyy': `${pad(d)}-${pad(m)}-${y}`, 'dd.mm.yy': `${pad(d)}.${pad(m)}.${yy}`, 'dd/mm/yy': `${pad(d)}/${pad(m)}/${yy}`, 'dd-Mon-yyyy': `${pad(d)}-${MON[m - 1]}-${y}`, 'dd Mon yyyy': `${pad(d)} ${MON[m - 1]} ${y}`, 'dd-Mon-yy': `${pad(d)}-${MON[m - 1]}-${yy}`, 'yyyy-mm-dd': iso, 'Mon dd, yyyy': `${MON[m - 1]} ${pad(d)}, ${y}` })[f] || `${pad(d)}/${pad(m)}/${y}`;
}
function group(v, style) {
  const [i, f] = Math.abs(v).toFixed(2).split('.');
  if (style === 'none') return `${i}.${f}`;
  if (style === 'west' || i.length <= 3) return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${f}`;
  return `${i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${i.slice(-3)}.${f}`;
}
// split a narration at spaces into lines of about w characters
function wrapWords(text, w) {
  const out = []; let cur = '';
  for (const word of text.split(' ')) { if (cur && (cur + ' ' + word).length > w) { out.push(cur); cur = word; } else cur = cur ? cur + ' ' + word : word; }
  if (cur) out.push(cur);
  return out;
}

// truth (fz-<seed>.json) → { name, data, truth } where truth is what the reader must return
function makeSheet(truth, seed) {
  const r = rng(seed + 7919);
  const P = truth.params;
  const xlsx = seed % 2 === 0;
  const hasBal = truth.hasBalance;
  const scheme = P.scheme;
  // columns: the PDF statement's, money as its scheme says
  const money = scheme === 'a' ? (P.cols.indexOf('credit') >= 0 && P.cols.indexOf('credit') < P.cols.indexOf('debit') ? ['credit', 'debit'] : ['debit', 'credit']) : scheme === 'b' ? (P.cols.indexOf('drcr') < P.cols.indexOf('amount') ? ['drcr', 'amount'] : ['amount', 'drcr']) : ['amount'];
  let cols = P.cols.filter(c => !['debit', 'credit', 'amount', 'drcr', 'balance'].includes(c));
  const at = Math.min(cols.length, Math.max(cols.indexOf('narration'), cols.indexOf('date')) + 1 + r.int(0, 2));
  cols = [...cols.slice(0, at), ...money, ...cols.slice(at)];
  if (hasBal) cols.push('balance');
  const dateKind = xlsx ? r.pick(['text', 'text', 'date', 'serial']) : 'text';
  const numbers = xlsx && r() < 0.6;
  const narrKind = r() < 0.75 ? 'cell' : r() < 0.6 ? 'lines' : 'rows';
  // (as a word wrap does, never narrower than the longest word)
  const width = Math.max(r.int(14, 30), ...truth.rows.flatMap(x => x.narration.split(' ').map(w => w.length)));
  const header = P.header === 'none' ? 0 : (scheme === 'a' && r() < 0.25 ? 2 : 1);
  const title = r() < 0.7;
  const openingRow = hasBal && (P.openingRow || P.summary) && !P.newestFirst;
  const closingRow = hasBal && P.closingRow && !P.newestFirst;
  const totalRow = scheme === 'a' && P.totalRow && !P.newestFirst;

  // the file's own variants (CSV side only; a stream of their own so the statement above stays the same)
  const rv = rng(seed * 31 + 17);
  const F = xlsx ? { format: 'xlsx' } : {
    format: rv.pick(['csv', 'csv', 'csv', 'biff8', 'html', 'tsv']),
    delim: rv.pick([',', ',', ';', '\t', '|']),
    encoding: rv.pick(['utf8', 'utf8', 'utf8bom', 'utf16le', 'utf16be', 'cp1252']),
    cur: rv.pick([null, null, null, null, '₹pre', '₹post', 'Rs', 'USDpre', 'USDpost']),
    devanagari: rv() < 0.06, hindiMonths: rv() < 0.15
  };
  const DEV = s => String(s).replace(/\d/g, c => String.fromCharCode(0x0966 + +c));
  const withCur = s => !F.cur ? s : F.cur === '₹pre' ? '₹' + s : F.cur === '₹post' ? s + ' ₹' : F.cur === 'Rs' ? 'Rs. ' + s : F.cur === 'USDpre' ? 'USD ' + s : s + ' USD';
  const amountCell = (v, sign, suffix) => {
    if (numbers && !suffix) return sign < 0 ? -v : v;
    let s = group(v, P.grouping);
    if (!xlsx && F.cur && !suffix) s = withCur(s);
    if (sign < 0) s = '-' + s;
    if (!xlsx && F.devanagari) s = DEV(s);
    return suffix ? s + ' ' + suffix : s;
  };
  const dateCell = iso => {
    if (dateKind === 'date') { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
    if (dateKind === 'serial') { const [y, m, d] = iso.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); }
    let s = dateText(iso, P.dateFmt);
    if (!xlsx && F.hindiMonths) s = s.replace(/Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/, m => HINDI[MON.indexOf(m)]);
    if (!xlsx && F.devanagari) s = DEV(s);
    return s;
  };
  const ix = c => cols.indexOf(c);
  const blank = () => cols.map(() => '');
  const aoa = [];
  if (title) {
    aoa.push([P.bankName]);
    aoa.push(['Account Holder: ' + P.holder]);
    if (r() < 0.6) aoa.push(['Statement for the period']);
    if (r() < 0.6) aoa.push([]);
  }
  if (header) {
    const lab = c => { const [known, unseen] = HEAD[c]; return P.unseen && r() < 0.6 ? r.pick(unseen) : r.pick(known); };
    if (header === 2) {
      const top = blank(), bot = blank();
      for (const c of cols) { if (c === 'debit' || c === 'credit') { if (c === money[0]) top[ix(c)] = 'Amount'; bot[ix(c)] = c === 'debit' ? r.pick(['Withdrawal', 'Debit']) : r.pick(['Deposit', 'Credit']); } else top[ix(c)] = lab(c); }
      aoa.push(top, bot);
    } else aoa.push(cols.map(lab));
  }
  const order = P.newestFirst ? truth.rows.slice().reverse() : truth.rows;
  if (openingRow) { const o = blank(); o[ix('narration')] = 'Opening Balance'; o[ix('balance')] = amountCell(Math.abs(truth.opening), truth.opening < 0 ? -1 : 0); aoa.push(o); }
  order.forEach((t, i) => {
    const row = blank();
    const credit = t.credit > 0, v = credit ? t.credit : t.debit;
    for (const c of cols) {
      if (c === 'date') row[ix(c)] = dateCell(t.date);
      else if (c === 'valueDate') row[ix(c)] = dateCell(t.date);
      else if (c === 'serial') row[ix(c)] = String(i + 1);
      else if (c === 'ref') row[ix(c)] = (seed * 31 + i * 7) % 3 ? String(100000 + ((seed * 977 + i * 131) % 900000)) : '';
      else if (c === 'txnId') row[ix(c)] = 'S' + String(10000000 + ((seed * 7919 + i * 104729) % 90000000));
      else if (c === 'branch') row[ix(c)] = ['MUMBAI', 'PUNE', 'DELHI'][(seed + i) % 3];
      else if (c === 'junk') row[ix(c)] = ['INR', 'UPI', 'NEFT'][(seed + i) % 3];
      else if (c === 'debit') row[ix(c)] = credit ? '' : amountCell(v, 0);
      else if (c === 'credit') row[ix(c)] = credit ? amountCell(v, 0) : '';
      else if (c === 'amount') row[ix(c)] = scheme === 'c' ? amountCell(v, credit ? 0 : -1) : scheme === 'd' ? amountCell(v, 0, credit ? 'Cr' : 'Dr') : amountCell(v, 0);
      else if (c === 'drcr') row[ix(c)] = credit ? 'CR' : 'DR';
      else if (c === 'balance') row[ix(c)] = P.balSuffix || t.balance < 0 ? group(t.balance, P.grouping) + (t.balance < 0 ? ' Dr' : ' Cr') : amountCell(Math.abs(t.balance), 0);
    }
    const parts = narrKind === 'cell' ? [t.narration] : wrapWords(t.narration, width);
    if (narrKind === 'lines' || parts.length === 1) { row[ix('narration')] = parts.join('\n'); aoa.push(row); }
    else { row[ix('narration')] = parts[0]; aoa.push(row); for (const p of parts.slice(1)) { const x = blank(); x[ix('narration')] = p; aoa.push(x); } }
  });
  if (closingRow) { const o = blank(); o[ix('narration')] = 'Closing Balance'; o[ix('balance')] = amountCell(Math.abs(truth.closing), truth.closing < 0 ? -1 : 0); aoa.push(o); }
  if (totalRow) {
    const o = blank(); o[ix('narration')] = 'Total';
    o[ix('debit')] = amountCell(truth.rows.reduce((s, x) => s + x.debit, 0), 0); o[ix('credit')] = amountCell(truth.rows.reduce((s, x) => s + x.credit, 0), 0);
    aoa.push(o);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  if (header === 2) {
    // the two-row header: labels over one column merged down, "Amount" merged across debit and credit
    const top = aoa.findIndex(row => row.includes('Amount')), merges = [];
    cols.forEach((c, k) => { if (c !== 'debit' && c !== 'credit') merges.push({ s: { r: top, c: k }, e: { r: top + 1, c: k } }); });
    merges.push({ s: { r: top, c: Math.min(ix('debit'), ix('credit')) }, e: { r: top, c: Math.max(ix('debit'), ix('credit')) } });
    if (xlsx) ws['!merges'] = merges;
  }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Statement');
  const name = `fz-${seed}.${xlsx ? 'xlsx' : F.format === 'csv' ? 'csv' : 'xls'}`;
  const data = xlsx ? new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })) : fileOf(aoa, wb, F);
  // the truth as the sheet holds it: whole narrations; the first sign is known when an opening row is printed
  const want = Object.assign({}, truth, {
    rows: truth.rows,
    firstSignUnknown: hasBal && scheme === 'e' && !openingRow,
    sheet: { xlsx, dateKind, numbers, narrKind, header, title, openingRow, closingRow, totalRow, cols, file: F }
  });
  return { name, data, truth: want };
}

const HINDI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const CP1252 = { '€': 0x80, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94 };
// the rows as the file's bytes: CSV with its delimiter and encoding, Excel 97–2003, or a ".xls" holding HTML or TSV
function fileOf(aoa, wb, F) {
  if (F.format === 'biff8') return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'biff8' }));
  const cell = v => (v == null ? '' : String(v));
  if (F.format === 'html') {
    const e = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
    return new Uint8Array(Buffer.from('<html><head><meta charset="utf-8"></head><body><table border="1">' + aoa.map(r => '<tr>' + (r || []).map(v => `<td>${e(cell(v))}</td>`).join('') + '</tr>').join('\n') + '</table></body></html>', 'utf8'));
  }
  const d = F.format === 'tsv' ? '\t' : F.delim;
  const q = s => (/["\r\n]/.test(s) || s.includes(d) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const text = aoa.map(r => (r || []).map(v => q(cell(v))).join(d)).join('\r\n') + '\r\n';
  // (Windows-1252 cannot hold Devanagari: such a file stays UTF-8)
  const enc = F.encoding === 'cp1252' && /[^\x00-\xff€–—‘’“”]/.test(text) ? 'utf8' : F.encoding;
  if (enc === 'utf8') return new Uint8Array(Buffer.from(text, 'utf8'));
  if (enc === 'utf8bom') return new Uint8Array(Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(text, 'utf8')]));
  if (enc === 'cp1252') return Uint8Array.from([...text].map(c => CP1252[c] || c.charCodeAt(0)));
  const le = Buffer.from(text, 'utf16le');
  if (enc === 'utf16le') return new Uint8Array(Buffer.concat([Buffer.from([0xFF, 0xFE]), le]));
  const be = Buffer.alloc(le.length); for (let i = 0; i < le.length; i += 2) { be[i] = le[i + 1]; be[i + 1] = le[i]; }
  return new Uint8Array(Buffer.concat([Buffer.from([0xFE, 0xFF]), be]));
}

function readSheet(made) {
  return SH.readSheets(SH.workbookSheets(XLSX, made.data, made.name), null);
}

module.exports = { makeSheet, readSheet };
