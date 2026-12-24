// Frozen copy of the engine from statement-to-tally.html before the adaptive-reader work.
// Used only by tests, to compare the new reader with what the app produced before.
/* Statement parsing and Tally XML building. Runs in the browser and in Node. */
(function (root) {
  'use strict';

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

  // ---------- small helpers ----------
  const pad = n => String(n).padStart(2, '0');
  const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  // Always day first: 11/04/2026 is 11 April. A number is an Excel date serial.
  function parseDate(s) {
    if (typeof s === 'number') {
      if (!(s > 20000 && s < 80000)) return null;
      const d = new Date(Math.round((s - 25569) * 864e5));
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    s = norm(s).replace(/,/g, ' ').replace(/\s+/g, ' ');
    if (!s) return null;
    let m, d, mo, y;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2,4})\b/))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[-\/. ]?([A-Za-z]{3,9})[-\/. ,]*(\d{2,4})\b/))) { d = +m[1]; mo = MONTHS[m[2].slice(0, 4).toLowerCase()] || MONTHS[m[2].slice(0, 3).toLowerCase()]; y = +m[3]; }
    else if ((m = s.match(/^([A-Za-z]{3,9})[-\/. ](\d{1,2})[-\/. ,]+(\d{2,4})\b/))) { mo = MONTHS[m[1].slice(0, 3).toLowerCase()]; d = +m[2]; y = +m[3]; }
    else return null;
    if (y < 100) y += y < 80 ? 2000 : 1900;
    if (!mo || mo > 12 || !d || d > 31 || y < 1990 || y > 2100) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }

  // Returns {value, sign} or null. sign: -1 for Dr / negative, +1 for Cr, 0 unknown.
  function parseAmount(s) {
    s = norm(s);
    if (!s || /^[-–—]+$/.test(s)) return null;
    let sign = 0;
    // Dr / Cr suffix, glued or spaced, with or without brackets: 5956.65Cr, 528.50 (Cr), 8,06,664.00Dr
    const suf = s.match(/(?<![A-Za-z])\(?\s*(dr|cr|debit|credit)\.?\s*\)?$/i);
    if (suf) sign = /^d/i.test(suf[1]) ? -1 : 1;
    let t = (suf ? s.slice(0, suf.index) : s).replace(/(INR|Rs\.?|₹)/gi, '').replace(/[,\s]/g, '');
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (/^-/.test(t)) { neg = true; t = t.slice(1); }
    if (/-$/.test(t)) { neg = true; t = t.slice(0, -1); }
    if (t.startsWith('+')) t = t.slice(1);
    if (!/^\d+(\.\d+)?$/.test(t)) return null;
    if (neg) sign = -1;
    return { value: +t, sign };
  }

  // Classify a column header phrase.
  function classify(h) {
    const s = norm(h).toLowerCase();
    if (!s) return null;
    if (/value\s*d(ate|t)/.test(s)) return 'vdate';
    if (/balance|bal\b/.test(s)) return 'balance';
    if (/dr\s*\/\s*cr|^type$|txn type|cr\s*\/\s*dr/.test(s)) return 'drcr';
    if (/withdraw|debit|\bdr\b|dr\.|paid out|money out/.test(s)) return 'debit';
    if (/deposit|credit|\bcr\b|cr\.|paid in|money in/.test(s)) return 'credit';
    if (/^(txn |tran |transaction |post(ing)? |trans )?date|^date|\bdate$|^dt$/.test(s)) return 'date';
    if (/chq|cheque|ref|instrument|utr|transaction id|tran id|txn id/.test(s)) return 'ref';
    if (/desc|narration|particular|details|remark/.test(s)) return 'narration';
    if (/amount|amt/.test(s)) return 'amount';
    return 'other';
  }

  // Value Date is used as the date only when there is no Txn / Tran / Post Date column.
  function isHeader(types) {
    const set = new Set(types);
    return (set.has('date') || set.has('vdate')) && (set.has('balance') || set.has('narration')) &&
      (set.has('debit') || set.has('credit') || set.has('amount'));
  }
  function promoteVdate(types) {
    if (types.includes('date')) return types;
    const k = types.indexOf('vdate');
    return types.map((t, i) => (i === k ? 'date' : t));
  }

  // ---------- PDF text → lines ----------
  // items: [{x0,x1,y,h,str}] for one page. Groups into lines sorted top→bottom.
  function toLines(items) {
    const its = items.filter(i => i.str && i.str.trim()).sort((a, b) => b.y - a.y || a.x0 - b.x0);
    const lines = [];
    for (const it of its) {
      const tol = Math.max(1.5, it.h * 0.35);
      let line = lines.find(l => Math.abs(l.y - it.y) <= tol);
      if (!line) { line = { y: it.y, h: it.h, items: [] }; lines.push(line); }
      line.items.push(it);
      line.h = Math.max(line.h, it.h);
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) l.items.sort((a, b) => a.x0 - b.x0);
    return lines;
  }

  // Merge neighbouring items into phrases (for headers).
  function phrases(items) {
    const out = [];
    for (const it of items) {
      const last = out[out.length - 1];
      if (last && it.x0 - last.x1 < Math.max(3, it.h * 0.45)) { last.str += ' ' + it.str; last.x1 = Math.max(last.x1, it.x1); }
      else out.push({ x0: it.x0, x1: it.x1, str: it.str, h: it.h });
    }
    return out.map(p => ({ ...p, str: norm(p.str) }));
  }

  function headerFromLines(lines, i) {
    // A header may span one or two lines ("Withdrawal" / "(Dr.)").
    const one = phrases(lines[i].items).map(p => ({ ...p, type: classify(p.str) }));
    const oneOk = isHeader(one.map(p => p.type));
    // One line is enough unless the Balance column only appears with the next line ("Closing" / "Balance").
    if (oneOk && one.some(p => p.type === 'balance')) return foldStacked(one, lines, i);
    const nextAlone = lines[i + 1] && isHeader(phrases(lines[i + 1].items).map(p => classify(p.str)));
    if (lines[i + 1] && !nextAlone && Math.abs(lines[i].y - lines[i + 1].y) < lines[i].h * 2.2) {
      const both = phrases([...lines[i].items, ...lines[i + 1].items].sort((a, b) => a.x0 - b.x0));
      // re-merge vertically stacked header parts by horizontal overlap
      const merged = [];
      for (const p of both) {
        const o = merged.find(m => p.x0 < m.x1 + 2 && p.x1 > m.x0 - 2);
        if (o) { o.str += ' ' + p.str; o.x0 = Math.min(o.x0, p.x0); o.x1 = Math.max(o.x1, p.x1); }
        else merged.push({ ...p });
      }
      merged.sort((a, b) => a.x0 - b.x0);
      const typed = merged.map(p => ({ ...p, type: classify(p.str) }));
      if (isHeader(typed.map(p => p.type)) && (!oneOk || typed.some(p => p.type === 'balance'))) return { cols: finishCols(typed, lines, i), used: 2 };
    }
    if (oneOk) return foldStacked(one, lines, i);
    return null;
  }

  // Header cells stacked above and below the main header line ("Tran" / "Type", "Cheque" / "Details"
  // in Federal Bank) are folded in: lines within 1.4 line-heights that hold no amount or date.
  // A piece goes onto the column it overlaps; a piece that overlaps none becomes a new column.
  function foldStacked(one, lines, i) {
    const near = l => l && Math.abs(l.y - lines[i].y) < lines[i].h * 1.4 && l.items.every(it => !parseAmount(it.str) && !parseDate(it.str));
    const above = near(lines[i - 1]), below = near(lines[i + 1]);
    if (!above && !below) return { cols: finishCols(one, lines, i), used: 1 };
    const cols = one.map(c => ({ ...c })), added = [];
    const extra = [...(above ? phrases(lines[i - 1].items) : []), ...(below ? phrases(lines[i + 1].items) : [])];
    for (const p of extra) {
      const o = cols.find(c => p.x0 < c.x1 + 2 && p.x1 > c.x0 - 2);
      if (o) { o.str += ' ' + p.str; if (added.includes(o)) { o.x0 = Math.min(o.x0, p.x0); o.x1 = Math.max(o.x1, p.x1); } }
      else { const c = { ...p }; cols.push(c); added.push(c); }
    }
    // a stacked pair is only known once both parts are in ("Tran Type" = ignore, "Cheque Details" = ref)
    for (const c of cols) if (added.includes(c) || c.type === 'other') c.type = classify(c.str);
    cols.sort((a, b) => a.x0 - b.x0);
    return { cols: finishCols(cols, lines, i), used: below ? 2 : 1 };
  }

  function finishCols(cols, lines, i) {
    // Only the first column of each kind counts; later duplicates become 'other'.
    const seen = new Set();
    const types = promoteVdate(cols.map(c => c.type));
    cols = cols.map((c, k) => ({ ...c, type: types[k] }));
    return cols.map(c => {
      const t = c.type;
      if (t !== 'other' && seen.has(t)) return { ...c, type: 'other' };
      seen.add(t);
      return c;
    });
  }

  function assign(item, cols) {
    let best = 0, bestScore = -Infinity;
    cols.forEach((c, k) => {
      const overlap = Math.min(item.x1, c.x1) - Math.max(item.x0, c.x0);
      const score = overlap >= 0 ? overlap + 1000 : overlap; // overlap wins, else nearest gap
      if (score > bestScore) { bestScore = score; best = k; }
    });
    // Wrapped narration that drifts under an ignored or Dr/Cr column but starts before the next
    // column to the right of Narration still belongs to Narration. Items are never taken out of Ref.
    const t = cols[best].type;
    if ((t === 'other' || t === 'drcr') && /[A-Za-z]{2}/.test(item.str) && !parseAmount(item.str)) {
      const n = cols.findIndex(c => c.type === 'narration');
      if (n >= 0 && n !== best) {
        const next = cols.filter(c => c.x0 > cols[n].x1 + 1).sort((a, b) => a.x0 - b.x0)[0];
        if (item.x0 >= cols[n].x0 - 8 && (!next || item.x0 < next.x0 - 2)) return n;
      }
    }
    return best;
  }

  // Header words are often centred over a column while its values are left- or right-aligned
  // (Canara: "Particulars" sits far right of the narration text). Widen each column to cover the
  // values below it that overlap it, never past a neighbouring column's header.
  function widenCols(cols, lines, from) {
    const out = cols.map(c => ({ ...c, lo: c.x0, hi: c.x1 }));
    for (let i = from; i < lines.length; i++) {
      for (const it of lines[i].items) {
        let k = -1, best = 0;
        cols.forEach((c, j) => { const ov = Math.min(it.x1, c.x1) - Math.max(it.x0, c.x0); if (ov > best) { best = ov; k = j; } });
        if (k < 0) continue;
        const left = k > 0 ? cols[k - 1].x1 : -Infinity, right = k < cols.length - 1 ? cols[k + 1].x0 : Infinity;
        if (it.x0 <= left || it.x1 >= right) continue; // spans into a neighbour: not a value of this column
        out[k].lo = Math.min(out[k].lo, it.x0); out[k].hi = Math.max(out[k].hi, it.x1);
      }
    }
    for (let j = 1; j < out.length; j++) if (out[j].lo < out[j - 1].hi) { const m = (out[j].lo + out[j - 1].hi) / 2; out[j].lo = m; out[j - 1].hi = m; }
    return out.map(({ lo, hi, ...c }) => ({ ...c, x0: lo, x1: hi }));
  }

  // Lines that end the table or are not transactions (summaries, page furniture, disclaimers).
  const FOOTER = /statement generated|page \d+ of \d+|^page\s*(no\.?\s*:?\s*)?\d+|closing balance|total|carried forward|brought forward|end of statement|this is a computer|computer generated|clrbal|statement summary|never share|registered office|unless the constituent|\+{4}|\*\s*-{3}/i;
  const OPENING_ROW = /opening balance|balance b\/?f|brought forward|^\s*b\/f\b/i;
  const signed = b => (b.sign < 0 ? -b.value : b.value);

  // Join the wrapped pieces of one narration with glue ('' or ' ').
  function joinPieces(parts, glue) {
    return norm(parts.filter(Boolean).join(glue));
  }
  // Decided once per statement from where the narration pieces start. Left-aligned narration (80% or more
  // of pieces start within ~3 pt of each other: Kotak, Canara) is hard-wrapped mid-word, so pieces are
  // glued with no space, as this app always did (ledgers such as RAMESHKUMAR come from that).
  // Centred, right-aligned or ragged narration (Federal) wraps at spaces, so pieces get one space.
  function wrapGlue(xs) {
    const b = xs.filter(isFinite).map(x => Math.round(x / 3));
    if (b.length <= 5) return '';
    const freq = {}; for (const x of b) freq[x] = (freq[x] || 0) + 1;
    const top = Math.max(...Object.keys(freq).map(k => (freq[k] || 0) + (freq[+k - 1] || 0) + (freq[+k + 1] || 0)));
    return top / b.length >= 0.8 ? '' : ' ';
  }
  // A reference at the end of the narration goes to Ref: "Chq: 612345678901" (Canara), "Cheque No: X", "Ref: X".
  function chqToRef(r) {
    const m = r.narration.match(/\s*Chq\s*:?\s*(\d{4,})$/i) || r.narration.match(/\s*(?:Cheque\s*No\.?|Ref(?:\s*No\.?)?)\s*:\s*([A-Za-z0-9\-\/]+)$/i);
    if (m && !r.ref) { r.ref = m[1]; r.narration = r.narration.slice(0, m.index).trim(); }
  }
  // A date cut short by a wrap or a page break: "01-NOV-", "10 Sep", "12/04".
  const PARTIAL_DATE = /^\d{1,2}[-\/. ]?([A-Za-z]{3,9}|\d{1,2})[-\/. ]?$/;

  // pages: array of item arrays. Returns {rows, opening, closing, meta, warnings}
  function parsePdfPages(pages, opts = {}) {
    const rows = [];
    let opening = null, closingStmt = null, cols = null, summaryNext = false;
    const allText = [], pageInfo = [];
    let firstHeader = null; // for the "no transactions" message: the header line and the lines after it
    for (let p = 0; p < pages.length; p++) {
      const lines = toLines(pages[p]);
      let inTable = false, lastY = null, lastRow = null;
      // For statements that print narration ABOVE the date line: every text-only line inside the table, with
      // its y, and the lines no narration may be carried across (header, opening balance, footers, totals).
      const info = { rows: [], conts: [], ends: [], open: false };
      pageInfo.push(info);
      const cellsOf = l => {
        const cells = cols.map(() => []);
        const nk = cols.findIndex(c => c.type === 'narration');
        let nx = Infinity;
        for (const it of l.items) { const k = assign(it, cols); cells[k].push(it.str); if (k === nk && it.x0 < nx) nx = it.x0; }
        const get = t => { const k = cols.findIndex(c => c.type === t); return k < 0 ? '' : norm(cells[k].join(' ')); };
        get.nx = nx; // where the narration piece on this line starts
        return get;
      };
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const text = line.items.map(it => it.str).join(' ');
        allText.push(text);
        // HDFC: summary at the end, "Opening Balance Dr Count Cr Count Debits Credits Closing Bal", then the numbers.
        if (summaryNext) {
          summaryNext = false;
          const nums = (text.match(/-?[\d,]+\.\d{2}(?:\s*(?:Cr|Dr))?/gi) || []).map(parseAmount).filter(Boolean);
          if (nums.length >= 2) { if (opening == null) opening = signed(nums[0]); closingStmt = signed(nums[nums.length - 1]); }
          continue;
        }
        if (/opening balance.*\bdr\s*count/i.test(text)) { summaryNext = true; inTable = false; lastRow = null; info.open = false; continue; }
        // SBI: "Balance as on 1 Sep 2023 : 7,669.92" above the table.
        if (opening == null && !rows.length) {
          const m = text.match(/balance as on\b[^:]*:\s*(-?[\d,]+(?:\.\d+)?\s*(?:\(?(?:cr|dr)\)?)?)/i);
          const b = m && parseAmount(m[1]);
          if (b) { opening = signed(b); continue; }
        }
        const hdr = headerFromLines(lines, i);
        if (hdr) {
          cols = widenCols(hdr.cols, lines, i + hdr.used);
          if (!firstHeader) firstHeader = { header: cols.map(c => c.str).join(' | '), after: lines.slice(i + hdr.used, i + hdr.used + 5).map(l => norm(l.items.map(it => it.str).join(' '))) };
          inTable = true; i += hdr.used - 1; lastY = lines[i].y; lastRow = null; info.open = true; info.ends.push(lines[i].y); continue;
        }
        if (!cols) continue;
        const get = cellsOf(line);
        let dateStr = get('date');
        // A date split over two lines: "01-NOV-" / "2026" (Federal), "10 Sep" / "2023" (SBI).
        if (!parseDate(dateStr) && PARTIAL_DATE.test(dateStr) && lines[i + 1]) {
          const y = cellsOf(lines[i + 1])('date');
          if (/^\d{4}\b/.test(y)) dateStr += (/[-\/.]$/.test(dateStr) ? '' : ' ') + y.slice(0, 4);
        }
        let date = parseDate(dateStr);
        // Still no date but an amount (the date's second half is on the next page): use the value date.
        if (!date && cols.some(c => c.type === 'vdate')) {
          const vd = parseDate(get('vdate'));
          if (vd && (parseAmount(get('debit')) || parseAmount(get('credit')) || parseAmount(get('amount')))) date = vd;
        }
        const narr = get('narration');
        const gap = lastY == null ? 0 : lastY - line.y;
        if (OPENING_ROW.test(text) && !date) {
          const b = parseAmount(get('balance')) || parseAmount(text.split(/\s+/).pop());
          if (b && opening == null) opening = signed(b);
          lastY = line.y; inTable = true; info.open = true; info.ends.push(line.y); continue;
        }
        if (/closing balance/i.test(text)) {
          const b = parseAmount(get('balance')) || parseAmount(text.split(/\s+/).pop());
          if (b) closingStmt = signed(b);
          inTable = false; info.open = false; info.ends.push(line.y); continue;
        }
        if (date) {
          const dr = parseAmount(get('debit')), cr = parseAmount(get('credit'));
          const amt = parseAmount(get('amount')), bal = parseAmount(get('balance'));
          const drcr = get('drcr');
          let debit = dr ? dr.value : 0, credit = cr ? cr.value : 0;
          if (!dr && !cr && amt) {
            const s = /cr|credit|dep/i.test(drcr) ? 1 : /dr|debit|wd/i.test(drcr) ? -1 : amt.sign;
            if (s > 0) credit = amt.value; else debit = amt.value;
          }
          // A dated B/F or opening-balance row carries the opening balance, not a transaction.
          if (!debit && !credit && bal && OPENING_ROW.test(text)) { if (opening == null) opening = signed(bal); lastY = line.y; inTable = true; info.open = true; continue; }
          if (!debit && !credit && !bal) { lastY = line.y; continue; }
          lastRow = {
            date, narration: narr, ref: get('ref'), debit, credit,
            balance: bal ? signed(bal) : null,
            page: p + 1, unsigned: !!(amt && !dr && !cr && !amt.sign && !drcr),
            _y: line.y, _x: get.nx, _below: [], _belowRef: []
          };
          rows.push(lastRow); info.rows.push(lastRow); inTable = true; info.open = true; lastY = line.y;
          continue;
        }
        const foot = FOOTER.test(text);
        const ref = get('ref');
        const onlyText = !parseAmount(get('debit')) && !parseAmount(get('credit')) && !parseAmount(get('balance'));
        if (info.open && !foot && onlyText && (narr || ref)) info.conts.push({ y: line.y, h: line.h, narr, ref, x: get.nx, first: !info.rows.length && !!narr });
        // continuation line of the previous row
        if (lastRow && inTable && gap < line.h * 2.6 && !foot && onlyText) {
          if (narr) lastRow._below.push({ s: narr, x: get.nx });
          if (ref) lastRow._belowRef.push(ref);
          lastY = line.y; continue;
        }
        if (foot || !onlyText) info.ends.push(line.y); // footers, totals and amounts without a date end a block
        if (foot) info.open = false;
        if (foot || !onlyText || gap > line.h * 4) { inTable = false; lastRow = null; }
      }
    }
    // Layout: when text-only lines sit between the header and the first dated line on most pages,
    // narration is printed above (and around) the date line, so each line goes to the NEAREST dated line.
    const withRows = pageInfo.filter(pi => pi.rows.length);
    const above = withRows.filter(pi => pi.conts.some(c => c.first)).length;
    const nearest = withRows.length > 0 && above >= Math.max(1, withRows.length / 2);
    const parts = new Map(), refs = new Map();
    for (const r of rows) { parts.set(r, [{ y: r._y, s: r.narration, x: r._x }]); refs.set(r, [{ y: r._y, s: r.ref }]); }
    if (nearest) {
      for (const pi of withRows) for (const c of pi.conts) {
        let best = null, bd = Infinity;
        for (const r of pi.rows) { const d = Math.abs(r._y - c.y); if (d < bd || (d === bd && r._y < best._y)) { bd = d; best = r; } }
        if (!best || bd > c.h * 6) continue;
        // never carried across a header, opening-balance, footer or total line
        const lo = Math.min(best._y, c.y), hi = Math.max(best._y, c.y);
        if (pi.ends.some(y => y > lo && y < hi)) continue;
        if (c.narr) parts.get(best).push({ y: c.y, s: c.narr, x: c.x });
        if (c.ref) refs.get(best).push({ y: c.y, s: c.ref });
      }
      for (const m of [parts, refs]) for (const list of m.values()) list.sort((a, b) => b.y - a.y);
    } else {
      for (const r of rows) {
        for (const b of r._below) parts.get(r).push(b);
        for (const s of r._belowRef) refs.get(r).push({ s });
      }
    }
    const glue = opts.joinWithSpace ? ' ' : wrapGlue(rows.flatMap(r => parts.get(r).filter(x => x.s).map(x => x.x)));
    rows.forEach(r => {
      r.narration = joinPieces(parts.get(r).map(x => x.s), glue);
      r.ref = norm(refs.get(r).map(x => x.s).join(''));
      chqToRef(r);
      delete r._y; delete r._x; delete r._below; delete r._belowRef;
    });
    const meta = detectMeta(allText.join('\n'));
    const res = finalize(rows, opening, closingStmt, meta);
    if (!rows.length) res.debug = firstHeader || { header: '', after: [] };
    return res;
  }

  // ---------- table input (CSV / Excel) ----------
  function parseTable(grid, opts = {}) {
    let hi = -1, types = [];
    const typesOf = row => (row || []).map(c => classify(c));
    for (let r = 0; r < Math.min(grid.length, 60); r++) {
      const t = typesOf(grid[r]);
      if (isHeader(t)) { hi = r; types = t; break; }
      // a header split over two rows ("Withdrawal" / "Amt.")
      const next = grid[r + 1];
      if (next && !isHeader(typesOf(next))) {
        const both = typesOf(Array.from({ length: Math.max(grid[r].length, next.length) }, (_, k) => norm(grid[r][k]) + ' ' + norm(next[k])));
        if (isHeader(both)) { hi = r + 1; types = both; break; }
      }
    }
    if (hi < 0) throw new Error('Could not find a header row with Date, Debit/Credit (or Amount) and Balance columns.');
    const seen = new Set();
    types = promoteVdate(types).map(t => (t && t !== 'other' && seen.has(t)) ? 'other' : (seen.add(t), t));
    const ix = t => types.indexOf(t);
    const rows = []; let opening = null, closingStmt = null, lastRow = null, summaryNext = false;
    const cell = (row, t) => ix(t) < 0 ? '' : norm(row[ix(t)]);
    for (let r = hi + 1; r < grid.length; r++) {
      const row = grid[r]; if (!row || !row.some(c => norm(c))) continue;
      const rowText = row.map(norm).join(' ');
      if (/^[\s*\-=_.]+$/.test(rowText)) continue; // HDFC puts a row of ******** under the header
      if (summaryNext) {
        summaryNext = false;
        const nums = row.map(c => parseAmount(c)).filter(Boolean);
        if (nums.length >= 2) { if (opening == null) opening = signed(nums[0]); closingStmt = signed(nums[nums.length - 1]); }
        continue;
      }
      let dv = row[ix('date')];
      if (dv instanceof Date) dv = `${dv.getFullYear()}-${pad(dv.getMonth() + 1)}-${pad(dv.getDate())}`;
      const date = parseDate(dv);
      if (!date) {
        if (/opening balance.*\bdr\s*count/i.test(rowText)) { summaryNext = true; lastRow = null; continue; }
        if (OPENING_ROW.test(rowText)) { const b = parseAmount(cell(row, 'balance')); if (b && opening == null) opening = signed(b); lastRow = null; continue; }
        if (/closing balance/i.test(rowText)) { const b = parseAmount(cell(row, 'balance')); if (b) closingStmt = signed(b); lastRow = null; continue; }
        if (FOOTER.test(rowText)) { lastRow = null; continue; }
        if (lastRow && cell(row, 'narration') && !parseAmount(cell(row, 'balance'))) lastRow._parts.push(cell(row, 'narration'));
        continue;
      }
      const dr = parseAmount(cell(row, 'debit')), cr = parseAmount(cell(row, 'credit'));
      const amt = parseAmount(cell(row, 'amount')), bal = parseAmount(cell(row, 'balance'));
      const drcr = cell(row, 'drcr');
      let debit = dr ? dr.value : 0, credit = cr ? cr.value : 0, unsigned = false;
      if (!dr && !cr && amt) {
        const s = /cr|credit|dep/i.test(drcr) ? 1 : /dr|debit|wd/i.test(drcr) ? -1 : amt.sign;
        if (s > 0) credit = amt.value; else { debit = amt.value; unsigned = !s; }
      }
      if (!debit && !credit) {
        if (bal && OPENING_ROW.test(rowText) && opening == null) opening = signed(bal); // dated B/F row
        continue;
      }
      lastRow = { date, narration: cell(row, 'narration'), ref: cell(row, 'ref'), debit, credit, balance: bal ? signed(bal) : null, unsigned, _parts: [] };
      rows.push(lastRow);
    }
    const glue = opts.joinWithSpace ? ' ' : '';
    rows.forEach(r => { r.narration = joinPieces([r.narration, ...r._parts], glue); delete r._parts; chqToRef(r); });
    const res = finalize(rows, opening, closingStmt, detectMeta(grid.slice(0, hi).map(r => r.map(norm).join(' ')).join('\n')));
    if (!rows.length) res.debug = { header: grid[hi].map(norm).filter(Boolean).join(' | '), after: grid.slice(hi + 1).map(r => (r || []).map(norm).filter(Boolean).join(' | ')).filter(Boolean).slice(0, 5) };
    return res;
  }

  // Fix order, infer unsigned amounts from balance, compute checks.
  function finalize(rows, opening, closingStmt, meta) {
    const warnings = [];
    if (!rows.length) return { rows, opening, closing: null, meta, warnings: ['No transactions were found.'] };
    // Some banks list newest first: detect by dates going down.
    const first = rows[0].date, last = rows[rows.length - 1].date;
    if (first > last) { rows.reverse(); warnings.push('Statement was newest-first; rows were put in date order.'); }
    // When over 20% of rows fail previous balance − debit + credit = balance, try swapping the
    // debit/credit columns, reversing the row order, and both; keep whichever matches most rows.
    const fails = list => {
      let prev = null, n = 0;
      for (const r of list) {
        if (r.balance == null) { if (prev != null) prev = round(prev - r.debit + r.credit); continue; }
        if (prev != null && !r.unsigned && Math.abs(round(prev - r.debit + r.credit) - r.balance) >= 0.01) n++;
        prev = r.balance;
      }
      return n;
    };
    const base = fails(rows);
    if (base > rows.length * 0.2) {
      const swap = list => list.map(r => (r.unsigned ? r : { ...r, debit: r.credit, credit: r.debit }));
      const tries = [
        ['swap', swap(rows)],
        ['reverse', rows.slice().reverse()],
        ['both', swap(rows.slice().reverse())]
      ].map(([k, list]) => [k, list, fails(list)]).sort((a, b) => a[2] - b[2]);
      if (tries[0][2] < base) {
        const [k, list] = tries[0];
        rows.splice(0, rows.length, ...list);
        warnings.push(k === 'swap' ? 'Debit and credit columns were swapped to match the balances.'
          : k === 'reverse' ? 'Rows were in reverse order; they were put in statement order to match the balances.'
            : 'Rows were reversed and debit/credit swapped to match the balances.');
      }
    }
    // Opening balance from first row when missing.
    if (opening == null && rows[0].balance != null) opening = round(rows[0].balance + rows[0].debit - rows[0].credit);
    // Use balances to fix unsigned single-amount rows.
    let prev = opening;
    for (const r of rows) {
      if (r.unsigned && prev != null && r.balance != null) {
        const amt = r.debit || r.credit;
        if (Math.abs(prev + amt - r.balance) < 0.005) { r.credit = amt; r.debit = 0; }
        else { r.debit = amt; r.credit = 0; }
      }
      delete r.unsigned;
      if (r.balance != null) prev = r.balance; else if (prev != null) prev = round(prev - r.debit + r.credit);
    }
    // Running balance check.
    let run = opening, bad = 0;
    rows.forEach((r, i) => {
      r.id = i + 1;
      if (run != null) run = round(run - r.debit + r.credit);
      r.calc = run;
      r.ok = r.balance == null || run == null || Math.abs(run - r.balance) < 0.01;
      if (!r.ok) { bad++; run = r.balance; }
    });
    if (bad) warnings.push(`${bad} row(s) do not match the running balance. Check them before export.`, `Balance check: ${rows.length - bad} of ${rows.length} rows match.`);
    const closing = rows[rows.length - 1].balance != null ? rows[rows.length - 1].balance : run;
    if (closingStmt != null && Math.abs(closingStmt - closing) > 0.01) warnings.push(`Closing balance on the statement (${closingStmt}) differs from the last row (${closing}).`);
    return { rows, opening, closing, meta, warnings };
  }

  const round = n => Math.round(n * 100) / 100;

  const IFSC_BANKS = { IBKL: 'IDBI Bank', KKBK: 'Kotak Mahindra Bank', HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', SBIN: 'State Bank of India', UTIB: 'Axis Bank', PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda', CNRB: 'Canara Bank', UBIN: 'Union Bank of India', IDIB: 'Indian Bank', YESB: 'Yes Bank', INDB: 'IndusInd Bank', IDFB: 'IDFC First Bank', FDRL: 'Federal Bank', BKID: 'Bank of India', IOBA: 'Indian Overseas Bank', MAHB: 'Bank of Maharashtra', CBIN: 'Central Bank of India', UCBA: 'UCO Bank', PSIB: 'Punjab & Sind Bank', AUBL: 'AU Small Finance Bank', RATN: 'RBL Bank', KARB: 'Karnataka Bank', SIBL: 'South Indian Bank', TMBL: 'Tamilnad Mercantile Bank', CIUB: 'City Union Bank', KVBL: 'Karur Vysya Bank', DBSS: 'DBS Bank', SCBL: 'Standard Chartered', HSBC: 'HSBC', ESFB: 'Equitas SFB', UJVN: 'Ujjivan SFB' };

  const BANK_FOOTERS = [[/generated through PNB ONE/i, 'Punjab National Bank'], [/\bBOB World\b/i, 'Bank of Baroda'], [/Statement of Axis Account No/i, 'Axis Bank']];
  // Longer names first: "Union Bank of India" before "Bank of India", "Indian Overseas Bank" before "Indian Bank".
  const BANK_NAMES = [
    [/state bank of india/i, 'State Bank of India'], [/union bank of india/i, 'Union Bank of India'], [/central bank of india/i, 'Central Bank of India'],
    [/punjab national bank/i, 'Punjab National Bank'], [/punjab & sind bank|punjab and sind bank/i, 'Punjab & Sind Bank'], [/bank of baroda/i, 'Bank of Baroda'],
    [/bank of maharashtra/i, 'Bank of Maharashtra'], [/indian overseas bank/i, 'Indian Overseas Bank'], [/hdfc bank/i, 'HDFC Bank'], [/icici bank/i, 'ICICI Bank'],
    [/axis bank/i, 'Axis Bank'], [/kotak mahindra/i, 'Kotak Mahindra Bank'], [/canara bank/i, 'Canara Bank'], [/idbi bank/i, 'IDBI Bank'],
    [/idfc first/i, 'IDFC First Bank'], [/indusind/i, 'IndusInd Bank'], [/federal bank/i, 'Federal Bank'], [/au small finance/i, 'AU Small Finance Bank'],
    [/\byes bank\b/i, 'Yes Bank'], [/\buco bank\b/i, 'UCO Bank'], [/\bindian bank\b/i, 'Indian Bank'], [/\bbank of india\b/i, 'Bank of India']
  ];

  function detectMeta(text) {
    const meta = {};
    let m;
    if ((m = text.match(/IFSC(?:\s*Code)?\s*[:\-]?\s*([A-Z]{4}0[A-Z0-9]{6})/i))) { meta.ifsc = m[1].toUpperCase(); meta.bank = IFSC_BANKS[meta.ifsc.slice(0, 4)] || ''; }
    if ((m = text.match(/A\/?c(?:count)?\.?\s*(?:No|Number)\.?\s*[:\-]?\s*([0-9X*x]{6,20})/i))) meta.account = m[1];
    const first = text.split('\n').map(norm).filter(Boolean);
    // Bank from a known footer, the bank's name near the top, or an IFSC near the top.
    if (!meta.bank) {
      const top = first.slice(0, 40).join('\n');
      const hit = BANK_FOOTERS.find(([re]) => re.test(text)) || BANK_NAMES.find(([re]) => re.test(top));
      if (hit) meta.bank = hit[1];
      else if ((m = top.match(/\b([A-Z]{4})0[A-Z0-9]{6}\b/)) && IFSC_BANKS[m[1]]) meta.bank = IFSC_BANKS[m[1]];
    }
    // "Name : ABC TRADERS : City / Branch Road" (Federal), else the first line that looks like a name.
    if ((m = text.match(/^\s*(?:account |a\/c |customer )?name\s*:\s*:?\s*([^:\n]+?)\s*(?::|$)/im))) { meta.holder = norm(m[1]); return meta; }
    const nameLine = first.find(l => /^(mr\.?|mrs\.?|ms\.?|m\/s\.?)?\s*[A-Za-z][A-Za-z .&]{2,40}$/.test(l) && !/statement|account|bank|branch|savings|current|address|customer|date|period/i.test(l));
    if (nameLine) meta.holder = nameLine.replace(/^(name|a\/c name|account name|customer name)\s*[:\-]?\s*/i, '');
    return meta;
  }

  // ---------- party name from the narration ----------
  // extractParty(narration) → { ledger: 'Bank Charges' } for a special ledger, { party: 'Name' }, or { party: '' } (Suspense).

  // Special ledgers, checked first and in this order (charges win over cash: "CASH DEP HOME BRN CHGS").
  // Keywords are whole tokens: the text is split on spaces and / - _ : . etc.
  const SPECIAL = [
    ['Bank Charges', ['CHGS', 'CHRGS', 'CHG', 'CHRG', 'CHARGE', 'CHARGES', 'SMS CHARGE', 'SMS CHG', 'ALERT CHG', 'ANNUAL FEE', 'ANNUAL CARDFEE', 'CARDFEE', 'CARD FEE', 'AMC', 'INCL GST', 'GST ON', 'CONSOLIDATED CHARGES', 'MIN BAL', 'CHRGS REV']],
    ['Interest Paid', ['INT COLL', 'INT DR']],
    ['Interest Received', ['INT PD', 'CREDIT INTEREST', 'INTEREST CREDIT', 'INTEREST CAPITALISED', 'INTEREST CAPITALIZED', 'INT CR', 'REFUND OF INTEREST']],
    ['TDS', ['TDS', 'TAX DEDUCTION']],
    ['Cashback Received', ['CASHBACK']],
    ['Insurance Premium', ['PMSBY', 'PMJJBY']],
    ['Fixed Deposit', ['SWEEP TRF', 'SWEEP TFR', 'TERM OF FD', 'TDR', 'E TDR', 'E STDR', 'STDR', 'FD BOOKING', 'FD CLOSURE']],
    ['Loan Account', ['LOAN RECOVERY', 'LOAN COLL', 'LOAN DISBURSEMENT']],
    ['Cash', ['ATM', 'NFS', 'NWD', 'CASH WDL', 'CCWD', 'ATW', 'CASH DEP', 'CASH DEPOSIT', 'BY CASH', 'SELF']]
  ];
  function specialLedger(text) {
    const toks = ' ' + text.toUpperCase().split(/[^A-Z0-9%&]+/).filter(Boolean).join(' ') + ' ';
    if (/GST\s*@/i.test(text)) return 'Bank Charges';
    for (const [ledger, keys] of SPECIAL) if (keys.some(k => toks.includes(' ' + k + ' '))) return ledger;
    return '';
  }

  const BANK_CODES = new Set('SBIN HDFC ICIC UTIB KKBK CNRB PUNB BARB UBIN IBKL IDIB BKID CBIN IOBA UCBA IDFB YESB INDB FDRL AUBL PYTM AIRP IPOS YBL MAHB PSIB RATN'.split(' '));
  const BANK_NAME = /^(state\s*ban\w*|punjab\s*na\w*|bank\s*of\s*india|bankofindia|bank\s*of\s*baroda|hdfc\s*bank|axis\s*bank|icici\s*bank|kotak(\s*mahindra)?(\s*bank)?|canara\s*bank|union\s*bank(\s*of\s*india)?|yes\s*bank|indian\s*bank|idbi\s*bank|paytm(\s*payments?\s*bank)?|airtel\s*payments?\s*bank)$/i;
  const REMARK = /^(upi|upiar|upiab|imps|neft|rtgs|mmt|ecs|inb|ach|nach|p2a|p2m|p2p|dr|cr|null|na|n\/a|nil|none|unknown|payment|payment from phone|payment from|paid|sent|received|request|check|mandateexecu|inetimps|others|transfer|salary|payment sys|inst|instrument|chq|cheque)$/i;
  const EDGE = /^(inb|upi|imps|neft|rtgs|mmt|null)$/i;      // dropped from either end of a name
  const MASKED = s => /^[X*]{2,}/i.test(s) || /X{4,}\d/i.test(s);

  // Clean a candidate name; '' when it is not a usable name.
  function cleanName(x) {
    let s = norm(x);
    for (let k = 0; k < 3; k++) s = s.replace(/^(?:mr|mrs|ms|miss|dr|m\/s|shri|smt|sri)\.?\s+/i, '').replace(/^(?:Mr|Ms|Mrs)(?=[A-Z]{2})/, '');
    s = s.replace(/[^\w .&()\-']/g, ' ').replace(/\s+/g, ' ').trim();
    let w = s.split(' ').filter(Boolean);
    // codes at either end; a long number at either end too, unless it is part of the only word
    while (w.length && (EDGE.test(w[0]) || (w.length > 1 && /^\d{4,}$/.test(w[0])))) w.shift();
    while (w.length && (EDGE.test(w[w.length - 1]) || (w.length > 1 && /^\d{4,}$/.test(w[w.length - 1])))) w.pop();
    s = w.join(' ').replace(/^[\s.,\-\/]+|[\s.,\-\/]+$/g, '');
    if (!s || /@/.test(x) || MASKED(s) || REMARK.test(s) || BANK_NAME.test(s) || BANK_CODES.has(s.toUpperCase())) return '';
    if ((s.match(/[A-Za-z]/g) || []).length < 3 || /^[\d\s]+$/.test(s)) return '';
    return s;
  }
  const titleCase = s => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(\-.&\/])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : s);

  // UPI / IMPS / NEFT / RTGS / ECS: the first segment that is not a code, a number or a reference.
  // { seg, name } where name '' means the segment is masked or not a name (Suspense).
  const RAIL = /(?:^|[^A-Za-z])(UPIA[RB]|UPI|IMPS(?:-IN)?|NEFT(?:\s+(?:CR|DR))?|RTGS(?:\s+(?:CR|DR))?|MMT\/IMPS|ECS)\s*([\/\-*:])/i;
  function railName(s) {
    const m = s.match(RAIL);
    if (!m) return null;
    const rest = s.slice(m.index + m[0].length);
    for (let seg of rest.split(m[2] === ':' ? /[:\/]/ : m[2])) {
      seg = norm(seg).replace(/[\-.,]+$/, '').trim();
      if (!seg || seg.length <= 2) continue;
      if (/^(UPI|UPIAR|UPIAB|IMPS|NEFT|RTGS|MMT|ECS|INB|P2A|P2M|P2P|P2B)$/i.test(seg)) continue;
      if (/^\d+$/.test(seg)) continue;
      if (MASKED(seg)) return { seg, name: '' };
      if (/\d/.test(seg) && /^[A-Za-z0-9]+$/.test(seg)) continue; // reference, UTR or IFSC
      return { seg, name: cleanName(seg) };
    }
    return { seg: '', name: '' };
  }

  // The patterns this app used before (Kotak and others); tried first and kept as they were, apart from cleaning.
  const OLD_PATTERNS = [
    /^UPI[\/\-]([^\/]+)\//i,                                   // UPI/NAME/BANK/...
    /IMPS[\/\-]\d+[\/\-]([^\/]+)\//i,                         // Recd:IMPS/123/NAME/...
    /^(?:MB|IB|NB)\s*:\s*(?:RECEIVED FROM|SENT TO|PAID TO|TRANSFER TO|TRANSFER FROM)\s+(.+)$/i,
    /^(?:PCD|PCI|POS)[\/\-]\d+[\/\-]([^\/]+)(?:\/|$)/i,         // card spends (Federal "POS/ref/MERCHANT" has no trailing slash)
    /^NACH[-\/](?:\d+[-\/])?(?:DR|CR)[-\/]([^-\/]+)/i,
    /^(?:NEFT|RTGS|IMPS)[\/\- ]+(?:[A-Z0-9]*\d[A-Z0-9]*[\/\- ]+)?([A-Za-z][A-Za-z .&]{2,})/i,
    /^(?:BY TRANSFER|TO TRANSFER|TRANSFER (?:FROM|TO))[\/\- :]+([A-Za-z][A-Za-z .&]{2,})/i
  ];
  // Bank-specific layouts that are not UPI/IMPS/NEFT/RTGS. Each captures the name.
  const NAME_PATTERNS = [
    /\bOF\s+(?:(?:MR|MRS|MS|M\/S|SHRI|SMT)\.?\s*)?([A-Za-z][A-Za-z .&]*?)\s+AT\b/i,                    // SBI branch: WDL TFR ... OF Mr. NAME AT 05106
    /^ACH\s*(?:DR|CR|D|C)?\b[\s\-]*(?:[A-Z]{4}\d{6,}\s+)?([^\-\/]+)/i,                                   // ACH D- NAME-123 ; ACHDr HDFC000170 NAME-
    /(?:SBIPOS|OTHPOS|OTHPG)\s*\d+\s*([^\/]+)/i,                                                         // SBI debit card
    /^(?:POS|ECOM)\s+(?:\S*\d\S*\s+)+([^\/]+)/i,                                                         // POS 512345XXXXXX1234 MERCHANT
    /^(?:VPS|IPS|PCD|PCI)\/(?:[^\/]*\d[^\/]*\/)*([^\/]+)/i,                                              // ICICI card codes
    /^BIL\/[A-Z]+\/[^\/]*\/([^\/]+)/i,                                                                   // BIL/ONL/ref/BILLER
    /\bIIN\/[^\/]*\/([^\/]+)/i,                                                                          // NET BANKING IIN/I-Debit/MERCHANT
    /^INB[\s\/]+([^\-\/]+)/i,                                                                            // INB Groww-Mutual Funds-
    /^BULK POSTING\s+\d+\s+\d+\s+(.+)$/i,
    /^(?:Sent|Recd|Rcvd)\s*:?\s*IMPS\s*\/?\d+\/?([A-Za-z][^\/]*)/i,                                     // SentIMPS123456789012Name/...
    /\b(?:FUNDS? TRANSFER|TRF|TRANSFER)\s+(?:FROM|TO|FR)\s+([A-Za-z][A-Za-z .&]{2,})/i,
    /\b(?:RECEIVED FROM|SENT TO)\s+([A-Za-z][A-Za-z .&]{2,})/i,
    /^FT[\s\-]+([A-Za-z][A-Za-z .&]{2,})/i,
    /\bCHQ PAID[\s\-]+(?!TO\b)([A-Za-z][A-Za-z .&]{2,})/i,
    /\bCLG\/([^\/]+)/i,
    /\bBY CLG\s+([A-Za-z][A-Za-z .&]{2,})/i
  ];
  // A card merchant ends at the first long number: "AMAZONIN 9999999999 NPA" → "AMAZONIN".
  const cutAtNumber = s => s.split(/\s+\d{5,}\b/)[0];

  // Federal Bank: "FT IMPS/IFI/ref/NAME/remark", "IFN/ref NAME acct", "NFT/ref NAME IFSC", "UPIOUT/ref/vpa@bank/...".
  // Returns null when the narration is not one of these, '' when it is but carries no name (IMPS/IFO → Suspense).
  function federalParty(raw) {
    const s = raw.replace(/^FT\s+/i, '');
    let m;
    if (/^IMPS\/IFO\//i.test(s)) return '';
    if ((m = s.match(/^IMPS\/IFI\/\d+\/([^\/]+)/i))) return norm(m[1]);
    if ((m = s.match(/^IFN\/\S+\s+([A-Za-z][A-Za-z .&]+?)(?=\s*\d|$)/))) return norm(m[1]);
    if ((m = s.match(/^NFT\/\S+\s+([A-Za-z][A-Za-z .&]+?)(?=\s*[A-Z]{4}0[A-Z0-9]{2,}|\s*\d|$)/))) return norm(m[1]);
    if ((m = s.match(/^RTG\/[A-Za-z0-9]*\d[A-Za-z0-9]*\s+([A-Za-z][A-Za-z .&]+?)(?=\s*\d|$)/))) return norm(m[1]);
    if ((m = s.match(/^RTG\/([A-Za-z][A-Za-z .&]+?)\//))) return norm(m[1]);
    if ((m = s.match(/^UPI(?:OUT|IN)\/\d+\/([^@\/]+)@/i))) {
      const id = m[1].replace(/([-.])\s+/g, '$1').replace(/\s+/g, '');
      return /^\d{10}$/.test(id) ? 'UPI ' + id : id;
    }
    return null;
  }

  function extractParty(narr) {
    const raw = norm(narr);
    if (!raw) return { party: '' };
    // SBI wrappers around the real narration.
    const s = raw.replace(/^(?:(?:TO|BY)\s+TRANSFER|DEP\s+TFR|WDL\s+TFR)[\s\-]+/i, '').replace(/^(?:DEBIT|CREDIT)-/i, '').replace(/[\s\-]+$/, '');
    const rail = railName(s);
    // A: special ledgers. For UPI/IMPS/NEFT the name segment is left out, so "SELF HELP GROUP" stays a party.
    const old = raw.replace(/([A-Za-z])([A-Z]{4}0[A-Z0-9]{6})$/, '$1'); // a trailing IFSC glued onto the name
    let sp = specialLedger(rail && rail.seg ? raw.replace(rail.seg, ' ') : raw);
    // Cash / SELF count only outside the name: "NEFT N0982... ABCD WXYZ0001000" is a transfer, not cash.
    if (sp === 'Cash' && /^(UPI|IMPS|NEFT|RTGS)\b/i.test(s)) {
      const m = OLD_PATTERNS.map(re => old.match(re)).find(Boolean);
      if (m && specialLedger(raw.replace(m[1], ' ')) !== 'Cash') sp = '';
    }
    if (sp) return { ledger: sp };
    const fed = federalParty(raw);
    if (fed !== null) return { party: fed };
    // B: the patterns used before, then UPI/IMPS/NEFT/RTGS, then the bank-specific layouts.
    for (const re of OLD_PATTERNS) {
      const m = old.match(re);
      if (m) { const x = cleanName(m[1]); if (x) return { party: x }; }
    }
    if (rail) return { party: rail.name ? titleCase(rail.name) : '' };
    for (const re of NAME_PATTERNS) {
      const m = s.match(re);
      if (!m) continue;
      const x = cleanName(cutAtNumber(m[1]));
      if (x) return { party: titleCase(x) };
    }
    return { party: '' };
  }
  // The party name only ('' for special ledgers and Suspense).
  function partyFrom(narr) { return extractParty(narr).party || ''; }

  // ---------- Tally XML ----------
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const ymd = d => d.replace(/-/g, '');
  const money = n => (Math.round(n * 100) / 100).toFixed(2);

  // Groups whose ledgers make a Contra voucher with the bank.
  const CONTRA_GROUPS = /^(cash-in-hand|bank accounts|bank od a\/c|bank occ a\/c)$/i;

  function ledgerXml(name, parent, extra = '') {
    return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<LEDGER NAME="${esc(name)}" ACTION="Create">
<NAME.LIST><NAME>${esc(name)}</NAME></NAME.LIST>
<PARENT>${esc(parent)}</PARENT>
<ISBILLWISEON>No</ISBILLWISEON>
<ISCOSTCENTRESON>No</ISCOSTCENTRESON>
<AFFECTSSTOCK>No</AFFECTSSTOCK>
<ISDELETED>No</ISDELETED>${extra}
</LEDGER>
</TALLYMESSAGE>`;
  }

  // rows: [{date, narration, ref, debit, credit, ledger, vtype?}]
  // opts: {bankLedger, company, ledgers: {name: group}, createBankLedger, bankGroup, holder, from, to, vtypeNames}
  function buildTallyXml(rows, opts) {
    const bank = opts.bankLedger;
    const vt = Object.assign({ Payment: 'Payment', Receipt: 'Receipt', Contra: 'Contra' }, opts.vtypeNames || {});
    const list = rows.filter(r => r.vtype !== 'Skip' && (!opts.from || r.date >= opts.from) && (!opts.to || r.date <= opts.to) && (r.debit || r.credit));
    const used = {};
    for (const r of list) { const l = r.ledger || 'Suspense'; used[l] = (opts.ledgers && opts.ledgers[l]) || 'Suspense A/c'; }
    const masters = [];
    // Ledgers already in Tally are left out entirely, so an import never touches their group or settings.
    const skip = new Set((opts.skipMasters || []).map(nameKey));
    const isSkipped = name => skip.has(nameKey(name));
    if (opts.createBankLedger && !isSkipped(bank)) masters.push(ledgerXml(bank, opts.bankGroup || 'Bank Accounts', opts.holder ? `\n<BANKACCHOLDERNAME>${esc(opts.holder)}</BANKACCHOLDERNAME>` : ''));
    for (const [name, group] of Object.entries(used)) if (name !== bank && !isSkipped(name)) masters.push(ledgerXml(name, group));
    const vouchers = list.map(r => {
      const led = r.ledger || 'Suspense';
      const group = used[led] || '';
      const out = r.debit > 0; // money leaves the bank
      const amt = out ? r.debit : r.credit;
      const type = r.vtype || (CONTRA_GROUPS.test(group) ? 'Contra' : out ? 'Payment' : 'Receipt');
      const vname = vt[type] || type;
      // Tally signs: negative = debit. Payment: other side Dr, bank Cr. Receipt: bank Dr, other Cr.
      const other = out ? -amt : amt, bk = -other;
      const d = ymd(r.date);
      const guid = voucherGuid(opts.account || bank, r);
      const inst = r.ref ? `\n<INSTRUMENTNUMBER>${esc(r.ref)}</INSTRUMENTNUMBER>` : '';
      return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<VOUCHER REMOTEID="${guid}" VCHTYPE="${esc(vname)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
<GUID>${guid}</GUID>
<DATE>${d}</DATE>
<EFFECTIVEDATE>${d}</EFFECTIVEDATE>
<VOUCHERTYPENAME>${esc(vname)}</VOUCHERTYPENAME>
<NARRATION>${esc(r.narration)}</NARRATION>
<PARTYLEDGERNAME>${esc(bank)}</PARTYLEDGERNAME>
<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
<ISINVOICE>No</ISINVOICE>
<HASCASHFLOW>Yes</HASCASHFLOW>
<ALLLEDGERENTRIES.LIST>
<LEDGERNAME>${esc(led)}</LEDGERNAME>
<ISDEEMEDPOSITIVE>${other < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
<ISPARTYLEDGER>No</ISPARTYLEDGER>
<ISLASTDEEMEDPOSITIVE>${other < 0 ? 'Yes' : 'No'}</ISLASTDEEMEDPOSITIVE>
<AMOUNT>${money(other)}</AMOUNT>
</ALLLEDGERENTRIES.LIST>
<ALLLEDGERENTRIES.LIST>
<LEDGERNAME>${esc(bank)}</LEDGERNAME>
<ISDEEMEDPOSITIVE>${bk < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
<ISPARTYLEDGER>Yes</ISPARTYLEDGER>
<ISLASTDEEMEDPOSITIVE>${bk < 0 ? 'Yes' : 'No'}</ISLASTDEEMEDPOSITIVE>
<AMOUNT>${money(bk)}</AMOUNT>
<BANKALLOCATIONS.LIST>
<DATE>${d}</DATE>
<INSTRUMENTDATE>${d}</INSTRUMENTDATE>
<TRANSACTIONTYPE>${esc(opts.txnType || 'Cheque')}</TRANSACTIONTYPE>
<PAYMENTFAVOURING>${esc(led)}</PAYMENTFAVOURING>${inst}
<STATUS>No</STATUS>
<PAYMENTMODE>Transacted</PAYMENTMODE>
<BANKPARTYNAME>${esc(led)}</BANKPARTYNAME>
<ISCONNECTEDPAYMENT>No</ISCONNECTEDPAYMENT>
<AMOUNT>${money(bk)}</AMOUNT>
</BANKALLOCATIONS.LIST>
</ALLLEDGERENTRIES.LIST>
</VOUCHER>
</TALLYMESSAGE>`;
    });
    const company = opts.company ? `\n<SVCURRENTCOMPANY>${esc(opts.company)}</SVCURRENTCOMPANY>` : '';
    return `<ENVELOPE>
<HEADER>
<TALLYREQUEST>Import Data</TALLYREQUEST>
</HEADER>
<BODY>
<IMPORTDATA>
<REQUESTDESC>
<REPORTNAME>All Masters</REPORTNAME>
<STATICVARIABLES>${company}
<SVOverwriteImpVch>Yes</SVOverwriteImpVch>
</STATICVARIABLES>
</REQUESTDESC>
<REQUESTDATA>
${masters.concat(vouchers).join('\n')}
</REQUESTDATA>
</IMPORTDATA>
<\/BODY>
</ENVELOPE>
`;
  }

  // Same bank row → same GUID every time, so Tally overwrites instead of duplicating on re-import.
  function voucherGuid(account, r) {
    const key = [String(account || '').toLowerCase(), r.date, norm(r.ref), money(r.debit || 0), money(r.credit || 0), r.balance == null ? '' : money(r.balance), r.ref ? '' : norm(r.narration)].join('|');
    let h1 = 0x811c9dc5, h2 = 0x9747b28c, h3 = 0x01000193, h4 = 0x2545f491;
    for (let i = 0; i < key.length; i++) {
      const c = key.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822507) >>> 0;
      h3 = Math.imul(h3 ^ c, 3266489909) >>> 0; h4 = Math.imul(h4 ^ c, 668265263) >>> 0;
    }
    const x = [h1, h2, h3, h4].map(n => n.toString(16).padStart(8, '0')).join('');
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
  }

  // ---------- reading what is already in Tally ----------
  const nameKey = s => String(s || '').toLowerCase().replace(/^(mr|mrs|ms|m\/s)\.?\s+/, '').replace(/[^a-z0-9]/g, '');
  const JUNK = /^(by|to|particulars|date|vch type|vch no\.?|debit|credit|opening balance|closing balance|current total|total|dr|cr)$/i;

  // From a Tally XML export (masters and/or vouchers).
  function tallyFromXml(text) {
    const ledgers = [], txns = [];
    const un = v => v.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
    for (const m of text.matchAll(/<LEDGER\b[^>]*\bNAME="([^"]*)"[^>]*>([\s\S]*?)<\/LEDGER>/gi)) {
      const p = m[2].match(/<PARENT>([^<]*)<\/PARENT>/i);
      ledgers.push({ name: un(m[1]), parent: p ? un(p[1]) : '' });
    }
    for (const m of text.matchAll(/<VOUCHER\b([^>]*)>([\s\S]*?)<\/VOUCHER>/gi)) {
      const v = m[2];
      const d = (v.match(/<DATE>(\d{8})<\/DATE>/) || [])[1];
      const t = (m[1].match(/VCHTYPE="([^"]*)"/i) || v.match(/<VOUCHERTYPENAME>([^<]*)/i) || [])[1] || '';
      const amts = [...v.matchAll(/<ALLLEDGERENTRIES\.LIST>[\s\S]*?<LEDGERNAME>([^<]*)<\/LEDGERNAME>[\s\S]*?<AMOUNT>([-\d.]+)<\/AMOUNT>/gi)];
      for (const a of amts) ledgers.push({ name: un(a[1]), parent: '' });
      if (d && amts.length) txns.push({ date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, amount: Math.abs(+amts[0][2]), kind: kindOf(t) });
    }
    return { ledgers, txns };
  }
  // From Excel/CSV exports: List of Accounts, a bank book, a ledger or the Day Book.
  function tallyFromGrid(grid) {
    const ledgers = [], txns = [];
    let hdr = null;
    for (const row of grid) {
      const cells = row.map(c => c instanceof Date ? c : norm(c));
      const low = cells.map(c => typeof c === 'string' ? c.toLowerCase() : '');
      if (low.includes('date') && (low.includes('debit') || low.includes('credit'))) { hdr = { debit: low.indexOf('debit'), credit: low.indexOf('credit'), type: low.findIndex(c => /vch type|voucher type/.test(c)), date: low.indexOf('date') }; continue; }
      for (const c of cells) if (typeof c === 'string' && c.length > 1 && /[A-Za-z]/.test(c) && !JUNK.test(c) && !parseDate(c) && !parseAmount(c)) ledgers.push({ name: c, parent: '' });
      if (!hdr) continue;
      const dv = cells[hdr.date];
      const date = dv instanceof Date ? `${dv.getFullYear()}-${pad(dv.getMonth() + 1)}-${pad(dv.getDate())}` : parseDate(dv);
      if (!date) continue;
      const dr = hdr.debit >= 0 ? parseAmount(cells[hdr.debit]) : null, cr = hdr.credit >= 0 ? parseAmount(cells[hdr.credit]) : null;
      const amt = (dr && dr.value) || (cr && cr.value);
      if (amt) txns.push({ date, amount: amt, kind: hdr.type >= 0 ? kindOf(cells[hdr.type]) : '' });
    }
    return { ledgers, txns };
  }
  // ---------- the ledger list from Tally (names only) ----------
  const unXml = v => v.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
  // Tally XML: <LEDGER NAME="..."> and the names (aliases too) in its NAME.LIST; ledger names used in vouchers;
  // and the names shown in a List of Accounts report export. Group masters are not read.
  function ledgerNamesFromXml(text) {
    const out = [];
    for (const m of text.matchAll(/<LEDGER\b[^>]*?\bNAME="([^"]*)"[^>]*>([\s\S]*?)<\/LEDGER>/gi)) {
      out.push(unXml(m[1]));
      const list = m[2].match(/<NAME\.LIST\b[^>]*>([\s\S]*?)<\/NAME\.LIST>/i);
      if (list) for (const n of list[1].matchAll(/<NAME>([^<]*)<\/NAME>/gi)) out.push(unXml(n[1]));
    }
    for (const m of text.matchAll(/<(?:LEDGERNAME|DSPDISPNAME)>([^<]*)<\/(?:LEDGERNAME|DSPDISPNAME)>/gi)) out.push(unXml(m[1]));
    return [...new Set(out.map(norm).filter(Boolean))];
  }
  // Excel/CSV: the ledger-name column of List of Accounts, or the Particulars column of a Day Book or ledger export.
  const NAME_HEAD = /^(particulars|ledger|ledgers|ledger name|name of ledger|name of the ledger|name|account|accounts|account name|name of account)$/i;
  function ledgerNamesFromGrid(grid) {
    const txt = c => (c instanceof Date ? '' : norm(c));
    const isName = s => s && /[A-Za-z]/.test(s) && !JUNK.test(s) && !parseDate(s) && !parseAmount(s) && !/^(grand )?total\b|^\(as per details\)$/i.test(s);
    let col = -1, start = 0;
    for (let r = 0; r < Math.min(grid.length, 40) && col < 0; r++) {
      const k = (grid[r] || []).findIndex(c => NAME_HEAD.test(txt(c)));
      if (k >= 0) { col = k; start = r + 1; }
    }
    if (col < 0) { // no header: the column with the most name-like cells
      const score = [];
      for (const row of grid) (row || []).forEach((c, k) => { if (isName(txt(c))) score[k] = (score[k] || 0) + 1; });
      col = score.reduce((best, s, k) => (s > (score[best] || 0) ? k : best), 0);
    }
    const out = [];
    for (let r = start; r < grid.length; r++) { const s = txt((grid[r] || [])[col]); if (isName(s)) out.push(s); }
    return [...new Set(out)];
  }

  function kindOf(t) { t = String(t || '').toLowerCase(); return /payment/.test(t) ? 'out' : /receipt/.test(t) ? 'in' : ''; }

  // Marks rows already in Tally (same date and amount, and same direction when known). Count-aware.
  function matchExisting(rows, txns) {
    const pool = {};
    for (const t of txns) { const k = t.date + '|' + money(t.amount); (pool[k] = pool[k] || []).push(t); }
    const hits = [];
    for (const r of rows) {
      const amt = r.debit || r.credit, dir = r.debit ? 'out' : 'in';
      const list = pool[r.date + '|' + money(amt)];
      if (!list || !list.length) continue;
      let i = list.findIndex(t => t.kind === dir);
      if (i < 0) i = list.findIndex(t => !t.kind);
      if (i < 0) continue;
      list.splice(i, 1); hits.push(r);
    }
    return hits;
  }

  function toCsv(rows, extra) {
    const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const head = ['Date', 'Narration', 'Chq/Ref No', 'Debit', 'Credit', 'Balance', 'Ledger', 'Voucher type'];
    const lines = [head.join(',')];
    for (const r of rows) {
      const [y, m, d] = r.date.split('-');
      lines.push([`${d}/${m}/${y}`, r.narration, r.ref, r.debit ? money(r.debit) : '', r.credit ? money(r.credit) : '', r.balance == null ? '' : money(r.balance), r.ledger || 'Suspense', r.vtype || (r.debit ? 'Payment' : 'Receipt')].map(q).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  const api = { voucherGuid, ledgerNamesFromXml, ledgerNamesFromGrid, tallyFromXml, tallyFromGrid, matchExisting, nameKey, parseDate, parseAmount, classify, parsePdfPages, parseTable, buildTallyXml, toCsv, partyFrom, extractParty, detectMeta, IFSC_BANKS, isHeader, headerFromLines };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StmtCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
