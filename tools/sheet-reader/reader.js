/* Turns a spreadsheet into rows of text for AccountsKit's own tool pages. It runs on the tools' origin because the file
   comes from strangers: whatever happens in here, the app's page, its session and its API stay out of reach.
   It talks only to the page that contains it, through one message channel, and stores nothing. */
(function () {
  'use strict';
  const MAX_ROWS = 25_000;
  const MAX_COLUMNS = 80;
  const X = window.XLSX;

  /** Days as 2026-11-05 and numbers without a format, so that nothing depends on how the file shows them. */
  function textOf(cell) {
    if (!cell || cell.v === undefined || cell.v === null) return '';
    if (cell.t === 'n') {
      if (cell.z && X.SSF.is_date(cell.z)) {
        const d = X.SSF.parse_date_code(cell.v);
        if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
      }
      // Binary fractions such as 1180.1000000000001 are cut where Excel itself stops, at 15 digits.
      const n = Number(cell.v.toPrecision(15));
      return Math.abs(n) < 1e21 && !/e/.test(String(n)) ? String(n) : cell.v.toFixed(10);
    }
    if (cell.t === 'b') return cell.v ? 'Yes' : 'No';
    return cell.t === 'e' ? '' : String(cell.v).trim().slice(0, 500);
  }
  function read(bytes) {
    let book;
    try {
      book = X.read(bytes, { type: 'array', cellNF: true, cellHTML: false, sheetRows: MAX_ROWS + 1 });
    } catch (e) {
      // With a password Excel saves an OLE container (D0 CF …). A ZIP that speaks of encryption is a broken ZIP.
      const locked = bytes[0] === 0xd0 && /password|encrypt/i.test(String((e && e.message) || e));
      throw locked ? 'LOCKED_SHEET' : 'DAMAGED';
    }
    return book.SheetNames.slice(0, 40).map((name) => {
      const sheet = book.Sheets[name];
      if (!sheet || !sheet['!ref']) return { name, rows: [] };
      const range = X.utils.decode_range(sheet['!ref']);
      if (range.e.r >= MAX_ROWS) throw 'TOO_MANY_ROWS';
      const rows = [];
      for (let r = 0; r <= range.e.r; r++) {
        const row = [];
        for (let c = 0; c <= Math.min(range.e.c, MAX_COLUMNS - 1); c++)
          row.push(textOf(sheet[X.utils.encode_cell({ r, c })]));
        rows.push(row);
      }
      return { name, rows };
    });
  }

  addEventListener('message', (e) => {
    if (e.source !== parent || e.data !== 'accountskit:reader' || !e.ports[0]) return;
    const port = e.ports[0];
    port.onmessage = ({ data }) => {
      try {
        port.postMessage({ id: data.id, result: data.type === 'sheets' ? read(data.bytes) : null });
      } catch (problem) {
        port.postMessage({ id: data.id, error: typeof problem === 'string' ? problem : 'FAILED' });
      }
    };
    port.postMessage({ ready: true });
  });
})();
