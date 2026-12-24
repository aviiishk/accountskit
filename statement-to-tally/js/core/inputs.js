/* Input files before the reader: what a file is (by its bytes, never only its name), text encodings, delimited
   text, HTML tables saved as ".xls", several statement files joined into one, and one file holding several
   accounts. Browser (window.STT.inputs) and Node (module.exports). See docs/READER-ALGORITHM.md, "Input files". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'));
  else (root.STT = root.STT || {}).inputs = factory(root.STT.normalise);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N) {
  'use strict';
  const { round, finalize } = N;

  // ---------- what a file is ----------
  // kind: pdf | xlsx (a zip: Excel 2007+) | xls (an OLE compound file: Excel 97–2003) | html (a web page or HTML
  // table, which many banks save with an .xls name) | xmlsheet (Excel 2003 XML) | text (CSV, TSV, TXT, or a
  // "fake .xls" holding tab-separated text) | image | tally (a Tally export, which is not a statement) | empty |
  // binary (anything else). head: the file's first bytes (4 KB is plenty).
  const startsWith = (b, sig) => sig.every((x, i) => b[i] === x);
  function sniff(head, name) {
    const b = head instanceof Uint8Array ? head : new Uint8Array(head || []);
    if (!b.length) return { kind: 'empty' };
    // (a PDF may have a few bytes of junk before its header)
    const lead = latin1(b.subarray(0, 1024));
    if (lead.includes('%PDF-')) return { kind: 'pdf' };
    if (startsWith(b, [0x50, 0x4B, 0x03, 0x04])) return { kind: 'xlsx' };
    if (startsWith(b, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])) return { kind: 'xls' };
    if (startsWith(b, [0x89, 0x50, 0x4E, 0x47]) || startsWith(b, [0xFF, 0xD8, 0xFF]) || startsWith(b, [0x47, 0x49, 0x46, 0x38]) || (lead.startsWith('RIFF') && lead.slice(8, 12) === 'WEBP') || startsWith(b, [0x49, 0x49, 0x2A, 0x00]) || startsWith(b, [0x4D, 0x4D, 0x00, 0x2A])) return { kind: 'image' };
    const text = decodeText(b).text;
    if (/[\x00-\x08\x0E-\x1A]/.test(text.slice(0, 2000).replace(/\x00/g, '').replace(/[\x09\x0A\x0D]/g, '')) || controlShare(text) > 0.1) return { kind: 'binary' };
    const top = text.slice(0, 4096).replace(/^\uFEFF/, '').trimStart();
    if (/<ENVELOPE>|<TALLYMESSAGE|<TALLYREQUEST>/i.test(text.slice(0, 20000))) return { kind: 'tally' };
    if (/^<\?xml/i.test(top) && /urn:schemas-microsoft-com:office:spreadsheet|<Workbook\b/i.test(text.slice(0, 20000))) return { kind: 'xmlsheet' };
    if (/<(html|table|tr|td|body|head|meta)\b/i.test(top) || /<table\b/i.test(text.slice(0, 200000))) return { kind: 'html' };
    if (!text.trim()) return { kind: 'empty' };
    return { kind: 'text' };
  }
  const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; };
  const controlShare = s => { const t = s.slice(0, 4000); if (!t.length) return 0; let n = 0; for (const c of t) { const k = c.charCodeAt(0); if (k < 32 && k !== 9 && k !== 10 && k !== 13) n++; } return n / t.length; };

  // ---------- text encodings ----------
  // UTF-8 (with or without a BOM), UTF-16 LE/BE (BOM, or every other byte zero in Latin text), else Windows-1252
  // (what Excel on Windows saves as "CSV"): a file that is not valid UTF-8 is read as Windows-1252.
  function decodeText(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const dec = (enc, x) => new TextDecoder(enc, { fatal: false }).decode(x);
    if (startsWith(b, [0xEF, 0xBB, 0xBF])) return { text: dec('utf-8', b.subarray(3)), encoding: 'utf-8-bom' };
    if (startsWith(b, [0xFF, 0xFE])) return { text: dec('utf-16le', b.subarray(2)), encoding: 'utf-16le' };
    if (startsWith(b, [0xFE, 0xFF])) return { text: dec('utf-16be', b.subarray(2)), encoding: 'utf-16be' };
    const n = Math.min(b.length, 2000);
    let even = 0, odd = 0;
    for (let i = 0; i < n; i++) if (b[i] === 0) { if (i % 2) odd++; else even++; }
    if (n >= 4 && odd > n * 0.3 && even < n * 0.05) return { text: dec('utf-16le', b), encoding: 'utf-16le' };
    if (n >= 4 && even > n * 0.3 && odd < n * 0.05) return { text: dec('utf-16be', b), encoding: 'utf-16be' };
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' }; }
    catch (e) { return { text: cp1252(b), encoding: 'windows-1252' }; }
  }
  // (by hand: some TextDecoders read "windows-1252" as Latin-1, losing the € – — ‘ ’ “ ” of 0x80–0x9F)
  const HI = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ';
  function cp1252(b) {
    let s = '';
    for (let i = 0; i < b.length; i++) { const c = b[i]; s += c >= 0x80 && c <= 0x9F ? HI[c - 0x80] : String.fromCharCode(c); }
    return s;
  }

  // ---------- delimited text ----------
  // Records split at newlines outside quotes; fields at the delimiter outside quotes; "" inside quotes is one ".
  function splitRecords(text, delim, limit) {
    const out = [];
    let row = [], field = '', q = false, i = 0;
    const n = text.length;
    while (i < n) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
        field += c; i++; continue;
      }
      if (c === '"' && field.trim() === '') { q = true; field = ''; i++; continue; }
      if (c === delim) { row.push(field); field = ''; i++; continue; }
      if (c === '\r' || c === '\n') {
        row.push(field); out.push(row); row = []; field = '';
        if (c === '\r' && text[i + 1] === '\n') i++;
        i++;
        if (limit && out.length >= limit) return out;
        continue;
      }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); out.push(row); }
    return out;
  }
  // The delimiter: the one of , ; tab | that splits the most records into the same number of fields (more than
  // one); an Excel "sep=;" first line says it outright.
  function detectDelimiter(text) {
    const m = text.match(/^\uFEFF?sep=(.)\r?\n/i);
    if (m) return { delim: m[1], skip: m[0].length };
    let best = { delim: ',', score: -1 };
    for (const d of [',', ';', '\t', '|']) {
      const recs = splitRecords(text, d, 60).filter(r => r.some(x => x.trim()));
      if (!recs.length) continue;
      const counts = new Map();
      for (const r of recs) if (r.length > 1) counts.set(r.length, (counts.get(r.length) || 0) + 1);
      const top = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
      if (!top) continue;
      // (the most common field count, its share of records, and records split at all)
      const split = recs.filter(r => r.length > 1).length / recs.length;
      const score = split * 2 + top[1] / recs.length + Math.min(top[0], 12) / 100;
      if (score > best.score) best = { delim: d, score };
    }
    return { delim: best.delim, skip: 0 };
  }
  function parseDelimited(text) {
    const t = String(text || '').replace(/^\uFEFF/, '');
    const { delim, skip } = detectDelimiter(t);
    const grid = splitRecords(t.slice(skip), delim).map(r => r.map(x => x.replace(/\r/g, '')));
    while (grid.length && grid[grid.length - 1].every(x => !x.trim())) grid.pop();
    return { grid, delim };
  }

  // ---------- HTML tables (".xls" files that are web pages) ----------
  // Every table's rows in document order, one grid (a page often has a table of account details above the
  // transactions); a cell spanning columns is followed by blanks; <br> is a line break inside the cell.
  const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'", lsquo: "'", ndash: '-', mdash: '-', rupee: '₹' };
  const entities = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m));
  function htmlGrid(html) {
    const s = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
    const grid = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/table>|$)/gi;
    let m;
    while ((m = rowRe.exec(s))) {
      const row = [];
      const cellRe = /<t([dh])\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/tr>|$)/gi;
      let c;
      while ((c = cellRe.exec(m[1]))) {
        const text = entities(c[3].replace(/<br\s*\/?>/gi, '\n').replace(/<\/t[dh]>[\s\S]*$/i, '').replace(/<[^>]+>/g, ''))
          .split('\n').map(x => x.replace(/[ \t\u00A0]+/g, ' ').trim()).filter(Boolean).join('\n');
        row.push(text);
        const span = +(c[2].match(/colspan\s*=\s*["']?(\d+)/i) || [0, 1])[1];
        for (let k = 1; k < Math.min(span, 50); k++) row.push('');
      }
      if (row.length) grid.push(row);
    }
    return grid;
  }

  // ---------- several files: one statement ----------
  // Readings of one account's statements (any order, possibly overlapping) → one reading in date order. A row of
  // a later file already in an earlier one (same date, amounts and balance, counted) is dropped. Where one
  // file's closing balance is not the next one's opening, a statement is missing: the rows stay, the row after the
  // gap does not match the balance, and a warning says where. Files for different accounts are refused.
  const last4 = a => String(a || '').replace(/\D/g, '').slice(-4);
  function mergeReadings(list) {
    const parts = list.filter(x => x && x.res && x.res.rows && x.res.rows.length);
    if (!parts.length) return { error: 'None of these files has rows to read.' };
    const accounts = [...new Set(parts.map(p => last4(p.res.meta && p.res.meta.account)).filter(Boolean))];
    if (accounts.length > 1) return { error: `These files are for different accounts (ending ${accounts.join(', ')}): read one account at a time.` };
    parts.sort((a, b) => a.res.rows[0].date < b.res.rows[0].date ? -1 : a.res.rows[0].date > b.res.rows[0].date ? 1 : (a.res.rows[a.res.rows.length - 1].date < b.res.rows[b.res.rows.length - 1].date ? -1 : 1));
    const key = r => [r.date, round(r.debit || 0), round(r.credit || 0), r.balance == null ? '' : round(r.balance)].join('|');
    const rows = [], warnings = [], gaps = [];
    let dropped = 0, prevClose = null, prevName = '';
    for (const p of parts) {
      const res = p.res;
      const pool = new Map();
      const lastDate = rows.length ? rows[rows.length - 1].date : null;
      for (const r of rows) if (r.date >= res.rows[0].date) pool.set(key(r), (pool.get(key(r)) || 0) + 1);
      let kept = 0, opening = res.opening;
      for (const r of res.rows) {
        const k = key(r);
        if (lastDate && r.date <= lastDate && pool.get(k)) { pool.set(k, pool.get(k) - 1); dropped++; opening = r.balance != null ? r.balance : opening; continue; }
        rows.push(Object.assign({}, r, { file: p.name })); kept++;
      }
      // continuity: the previous file's closing is this one's opening (after the overlap)
      if (prevClose != null && opening != null && kept && Math.abs(prevClose - opening) > 0.005) gaps.push({ after: prevName, before: p.name, closing: prevClose, opening });
      if (res.closing != null) { prevClose = res.closing; prevName = p.name; }
      for (const w of res.warnings || []) if (!/running balance|Balance check:/.test(w) && !warnings.includes(w)) warnings.push(w);
    }
    const first = parts[0].res;
    const fin = finalize(rows.map(r => Object.assign({}, r)), first.opening, parts[parts.length - 1].res.closing, Object.assign({}, first.meta), {});
    if (dropped) fin.warnings.unshift(`${dropped} row(s) were in two of the files and are kept once.`);
    for (const g of gaps) fin.warnings.unshift(`A statement seems to be missing between ${g.after} and ${g.before}: one closes at ${g.closing.toFixed(2)}, the next opens at ${g.opening.toFixed(2)}.`);
    const verified = parts.every(p => p.res.verified) && !gaps.length;
    const RANK = { silent: 3, review: 2, mapping: 1 };
    const worst = parts.map(p => p.res.accept || 'review').sort((a, b) => RANK[a] - RANK[b])[0];
    const period = { from: fin.rows[0].date, to: fin.rows[fin.rows.length - 1].date };
    fin.meta.period = period;
    return Object.assign(fin, {
      warnings: [...fin.warnings, ...warnings], verified, files: parts.map(p => p.name), dropped, gaps,
      accept: gaps.length ? 'review' : worst, confidenceLabel: verified ? 'verified' : 'unverified',
      issues: [...parts.flatMap(p => p.res.issues || []), ...gaps.map(g => ({ kind: 'gap', n: 0, after: g.after, before: g.before }))],
      reason: gaps.length ? 'A statement is missing between two of the files' : first.reason
    });
  }

  // ---------- one file, several accounts ----------
  // The account number printed on each page (A/c No, Account Number): when two or more different ones appear
  // (by their last four digits), consecutive pages go together, a page without one joining the page before.
  // Returns [{account, pages: [index…]}] with two or more groups, else null. The reader decides whether the
  // groups really are separate statements (see solve.splitByAccount).
  const ACCT = /(?:A\/?c(?:count)?|Acct)\.?\s*(?:No|Number)\.?\s*[:\-]?\s*([0-9X*x]{6,20})/i;
  function accountGroups(pageTexts) {
    const per = pageTexts.map(t => { const m = String(t || '').match(ACCT); return m && /\d{4}$/.test(m[1]) ? m[1] : null; });
    if (new Set(per.filter(Boolean).map(last4)).size < 2) return null;
    const groups = [];
    for (let i = 0; i < per.length; i++) {
      const a = per[i], g = groups[groups.length - 1];
      if (g && (!a || last4(a) === last4(g.account))) { g.pages.push(i); continue; }
      groups.push({ account: a || (g ? g.account : ''), pages: [i] });
    }
    return groups.length > 1 ? groups : null;
  }

  // ---------- a PDF's pages, read ----------
  // read(pages) is the reader (solve.readStatement with its profiles); toLines groups a page's items into lines.
  // Pages with no text among pages with text are scans whose rows are missing: always when they sit between
  // text pages; at the start or the end only when the reading does not balance (a blank last page is common).
  // Pages of two or more accounts (accountGroups), when the whole does not balance but each account's pages
  // read on their own, become res.accounts: [{account, pages, res}] for the user to choose from.
  const pageList = ns => ns.length === 1 ? `Page ${ns[0]} is` : `Pages ${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]} are`;
  function readPages(pages, read, toLines) {
    const res = read(pages);
    const hasText = pages.map(p => p.some(it => it.str && String(it.str).trim()));
    const first = hasText.indexOf(true), last = hasText.lastIndexOf(true);
    const balanced = res.rows.length > 0 && res.score && res.score.ok === res.score.total;
    const empty = hasText.map((t, i) => (!t && ((i > first && i < last) || !balanced) ? i + 1 : 0)).filter(Boolean);
    if (first >= 0 && empty.length) {
      res.scannedPages = empty;
      res.warnings = [`${pageList(empty)} scanned images with no text, so their rows are missing: choose "Read every page with OCR" to read them.`, ...(res.warnings || [])];
      if (res.accept === 'silent') res.accept = 'review';
    }
    if (pages.length > 1 && !(res.rows.length && res.score.ok === res.score.total)) {
      const texts = pages.map(p => toLines(p).map(l => l.items.map(i => i.str).join(' ')).join('\n'));
      const groups = accountGroups(texts);
      if (groups) {
        const parts = groups.map(g => ({ account: g.account, pages: g.pages, res: read(g.pages.map(i => pages[i])) }));
        if (parts.every(p => p.res.rows.length)) res.accounts = parts;
      }
    }
    return res;
  }

  return { readPages, sniff, decodeText, parseDelimited, detectDelimiter, splitRecords, htmlGrid, mergeReadings, accountGroups, last4 };
});
