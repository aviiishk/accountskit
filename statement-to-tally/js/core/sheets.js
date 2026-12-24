/* Spreadsheet statements (XLSX, XLS, CSV) through the same reader as PDFs. Browser (window.STT.sheets) and Node.
   A sheet's cells become tokens (Stage A, tokens.fromGrid: a cell is 100 wide, a row 12 high), and from there
   every stage is the one PDFs use: typing, lines, columns, header, roles by the balance equation, rows, meta,
   confidence. Only the mapping screen's view differs: it shows the cells as a table and the header is picked
   by row number. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'), require('./tokens.js'), require('./layout.js'), require('./solve.js'), require('./inputs.js'));
  else (root.STT = root.STT || {}).sheets = factory(root.STT.normalise, root.STT.tokens, root.STT.layout, root.STT.solve, root.STT.inputs);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N, K, Y, R, IN) {
  'use strict';
  const { norm } = N;

  // A workbook file → [{name, grid, merges}]. XLSX is SheetJS (window.XLSX or require('xlsx')). CSV/TXT cells stay
  // text, so "01/07/26" is not turned into a US date before the reader sees it (the reader decides the date order
  // once for the whole statement).
  // Excel dates are read as their serial numbers and turned into the calendar day here: SheetJS's own Date objects
  // carry the time zone offset (in India 18 Aug 00:00 can come back as 17 Aug 23:59:59).
  // What the file is comes from its bytes, not its name: a ".xls" that is really a web page or tab-separated text
  // is read as such; text in any of the usual encodings, with any of the usual delimiters (js/core/inputs.js).
  function workbookSheets(XLSX, data, fileName) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const kind = IN.sniff(bytes.subarray(0, 4096), fileName).kind;
    const fail = (msg, reason) => { const e = new Error(msg); e.reason = reason; e.plain = true; throw e; };
    if (kind === 'empty') fail('This file is empty: download the statement again from net banking.', 'Empty file');
    if (kind === 'text') return [{ name: 'Sheet1', grid: IN.parseDelimited(IN.decodeText(bytes).text).grid, merges: [] }];
    if (kind === 'html') return [{ name: 'Sheet1', grid: IN.htmlGrid(IN.decodeText(bytes).text), merges: [] }];
    if (kind !== 'xlsx' && kind !== 'xls' && kind !== 'xmlsheet') fail('This file is not a PDF, Excel or CSV statement: download the statement from net banking as PDF, Excel or CSV.', 'Not a statement file');
    let wb;
    try { wb = XLSX.read(bytes, { type: 'array', cellDates: false, cellNF: true, dense: false }); }
    catch (e) { fail('This Excel file is damaged or not a spreadsheet: download it again from net banking.', 'Damaged file'); }
    if (kind === 'xlsx' && !(wb.SheetNames || []).length) fail('This Excel file is damaged or not a spreadsheet: download it again from net banking.', 'Damaged file');
    return wb.SheetNames.map(name => {
      const ws = wb.Sheets[name];
      const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      if (ws['!ref'] && XLSX.SSF) {
        const range = XLSX.utils.decode_range(ws['!ref']);
        for (const addr of Object.keys(ws)) {
          if (addr[0] === '!') continue;
          const cell = ws[addr];
          const isDate = cell.t === 'd' || (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z));
          if (!isDate) continue;
          const at = XLSX.utils.decode_cell(addr), r = at.r - range.s.r, c = at.c - range.s.c;
          if (!grid[r]) continue;
          grid[r][c] = cell.t === 'd' ? new Date(cell.v.getFullYear(), cell.v.getMonth(), cell.v.getDate()) : dateOfSerial(XLSX, cell.v);
        }
      }
      return { name, grid, merges: ws['!merges'] || [] };
    });
  }
  // (a second's slack: 46252.0000001 and 46251.9999999 are both 18 Aug 2026)
  function dateOfSerial(XLSX, v) {
    const p = XLSX.SSF.parse_date_code(v + 1 / 86400 / 2);
    return p ? new Date(p.y, p.m - 1, p.d) : v;
  }
  // (once per sheet: Adjust reading reads the same sheet again for every change)
  const SHEET_TOKENS = new WeakMap();
  const tokensOf = s => { let t = SHEET_TOKENS.get(s); if (!t) { t = [K.fromGrid(s.grid || [], 1, s.merges || [])]; SHEET_TOKENS.set(s, t); } return t; };

  // The mapping screen's sheet options for the reader: a header row number becomes that row's line.
  function readerOptions(toks, o) {
    if (!o) return o;
    const out = Object.assign({}, o);
    delete out.sheet; delete out.headerRow;
    if (o.headerRow != null) {
      const M = R.analyseOf(toks, { dateOrder: o.dateOrder });
      const l = M.lines.find(x => x.tokens.some(t => t.row === o.headerRow));
      if (l) out.headerLine = l.sig;
    }
    return out;
  }
  const RANK = { silent: 3, review: 2, mapping: 1 };
  const better = (a, b) => !!a.verified !== !!b.verified ? !!a.verified
    : RANK[a.accept] !== RANK[b.accept] ? RANK[a.accept] > RANK[b.accept]
      : a.score.value !== b.score.value ? a.score.value > b.score.value : a.rows.length > b.rows.length;

  // Every sheet (or extra.options.sheet) through readStatement; the best reading wins.
  function readSheets(sheets, profile, extra = {}) {
    const wanted = extra.options && extra.options.sheet;
    let best = null;
    for (const s of sheets) {
      if (wanted && s.name !== wanted && sheets.some(x => x.name === wanted)) continue;
      const toks = tokensOf(s);
      if (!toks[0].length) continue;
      const ex = Object.assign({}, extra, { tokens: true });
      if (extra.options) ex.options = readerOptions(toks, extra.options);
      const res = R.readStatement(toks, profile, ex);
      res.sheet = s.name;
      if (extra.options) res.options = Object.assign({}, res.options, { sheet: s.name }, extra.options.headerRow != null ? { headerRow: extra.options.headerRow } : {});
      if (!best || better(res, best)) best = res;
    }
    if (!best) { const e = new Error('The file has no cells with text.'); e.reason = 'Empty file'; throw e; }
    return best;
  }

  // A workbook with one account per sheet: two or more sheets that read with rows, for different accounts (by
  // the last four digits) → [{account, sheet, res}], else null.
  function accountsOf(sheets, profile, best) {
    if (sheets.length < 2) return null;
    const out = [];
    for (const s of sheets) {
      let res = null;
      try { res = readSheets([s], profile); } catch (e) { continue; }
      if (res.rows.length && res.meta && res.meta.account) out.push({ account: res.meta.account, sheet: s.name, res });
    }
    return new Set(out.map(o => IN.last4(o.account))).size >= 2 ? out : null;
  }
  const cellText = c => (c instanceof Date ? `${String(c.getDate()).padStart(2, '0')}/${String(c.getMonth() + 1).padStart(2, '0')}/${c.getFullYear()}` : norm(c));
  // For the mapping screen: the first n rows as text, the header row the reader uses, and each column as the
  // reader sees it ({index, key, label, type}). sheet: opts.sheet, else the sheet the reader reads best.
  function previewSheet(sheets, opts = {}, n = 30) {
    let s = sheets.find(x => x.name === opts.sheet);
    if (!s) { try { const r = readSheets(sheets, null); s = sheets.find(x => x.name === r.sheet); } catch (e) { s = null; } }
    s = s || sheets[0];
    if (!s) return { sheet: '', sheets: [], rows: [], headerRow: -1, cols: [] };
    const toks = tokensOf(s), o = readerOptions(toks, opts) || {};
    const rows = (s.grid || []).slice(0, n).map(r => (r || []).map(cellText));
    let cols = [], headerRow = -1;
    if (toks[0].length) {
      const pv = R.previewLines(toks, 400, o, { tokens: true });
      const M = R.analyseOf(toks, { headerLine: o.headerLine, dateOrder: o.dateOrder });
      const hl = M.header ? M.header.lines.filter(l => l.page === M.header.page && l.tokens.length) : [];
      if (hl.length) headerRow = Math.min(...hl.flatMap(l => l.tokens.map(t => t.row)));
      cols = pv.cols.map((c, k) => ({ index: Math.max(0, Math.floor((c.x0 + 2) / K.CELL_W)), key: c.str, label: c.label || 'Column ' + (Math.floor((c.x0 + 2) / K.CELL_W) + 1), type: c.type, id: k }));
    }
    return { sheet: s.name, sheets: sheets.map(x => x.name), rows, headerRow, cols };
  }

  return { workbookSheets, readSheets, previewSheet, tokensOf, accountsOf };
});
