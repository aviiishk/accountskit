/* Stages C–E: lines, page furniture, the table region, columns from geometry and the optional header.
   See docs/READER-ALGORITHM.md §C–E. Input: typed tokens per page (js/core/tokens.js). Output: a layout model
     { pages: [{ page, lines }], lines, cols, header, dateOrder }
   line   { page, y, h, tokens, text, sig, furniture, txn }
   column { id, x0, x1, kind: 'data'|'text', support, profile: {kind: count}, rightAligned, serial, label, hint }
   Browser (window.STT.layout) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'), require('./tokens.js'), require('./data.js'), require('./perf.js'));
  else (root.STT = root.STT || {}).layout = factory(root.STT.normalise, root.STT.tokens, root.STT.data, root.STT.perf);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N, K, DATA, PF) {
  'use strict';
  const { norm } = N;
  const TOTAL = (() => {
    const list = ((DATA && DATA.words && DATA.words.total) || []).map(s => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'));
    return list.length ? new RegExp('(?:^|[^a-z])(?:' + list.join('|') + ')(?:$|[^a-z])', 'i') : /x^/;
  })();

  // ---------- Stage C: lines ----------
  // Tokens whose baselines are within max(1.5, 0.35·h) form a line (per page), top → bottom, left → right.
  function buildLines(tokens, page) {
    const its = tokens.slice().sort((a, b) => b.y - a.y || a.x0 - b.x0);
    const lines = [];
    let recent = [];
    for (const t of its) {
      const tol = Math.max(1.5, t.h * 0.35);
      recent = recent.filter(l => l.y - t.y <= 40);
      let line = t.src === 'cell' ? recent.find(l => l.row === t.row) : recent.find(l => Math.abs(l.y - t.y) <= tol);
      if (!line) { line = { page, y: t.y, h: t.h, tokens: [], row: t.row }; lines.push(line); recent.push(line); }
      line.tokens.push(t);
      line.h = Math.max(line.h, t.h);
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      l.tokens.sort((a, b) => a.x0 - b.x0 || (a.sub || 0) - (b.sub || 0));
      l.tokens = K.glueLine(l.tokens);
      l.text = norm(l.tokens.map(t => t.text).join(' '));
      l.sig = l.text.toLowerCase().replace(/\d/g, '#').replace(/[^a-z#]+/g, ' ').trim();
      // a transaction-looking line: a whole date and a number
      l.hasDate = l.tokens.some(t => t.k === 'date');
      l.hasAmount = l.tokens.some(t => t.k === 'amount' || t.k === 'int');
      l.txn = l.hasDate && (l.hasAmount || l.tokens.some(t => t.k === 'amountPart'));
    }
    return lines;
  }

  // ---------- Stage C: page furniture ----------
  // A line outside the transactions of its page (above the first or below the last transaction-looking line)
  // whose text, digits masked, comes back at about the same height on at least half the pages (and on two or
  // more) is page furniture: running headers, footers, "Page 1 of 7", the bank's address. Repetition is the
  // signal; no footer word list is needed. Lines between transactions are never furniture.
  function markFurniture(pages) {
    if (pages.length < 2) return;
    const seen = new Map();
    for (const p of pages) {
      // (the rows: lines with a date and a number, or, when dates sit on lines of their own, with an amount)
      const rowish = p.lines.some(l => l.txn) ? (l => l.txn) : (l => l.tokens.some(t => t.k === 'amount'));
      let first = p.lines.findIndex(rowish), last = p.lines.length - 1 - p.lines.slice().reverse().findIndex(rowish);
      // a row's last lines below the last dated line (or its first ones above the first), set as close as a
      // row's own lines, are the table's, not the page's
      // (closer than the rows are to each other, so a footer right under the last row stays the page's)
      const rowYs = p.lines.filter(rowish).map(l => l.y);
      const pitch = rowYs.length > 1 ? Math.min(...rowYs.slice(1).map((y, j) => rowYs[j] - y).filter(g => g > 0)) : Infinity;
      const close = (a, b) => a && b && Math.abs(a.y - b.y) <= 1.6 * Math.max(a.h, b.h) && Math.abs(a.y - b.y) < 0.9 * pitch;
      if (first >= 0) {
        for (let n = 0; n < 3 && last + 1 < p.lines.length && close(p.lines[last], p.lines[last + 1]); n++) last++;
        for (let n = 0; n < 3 && first > 0 && close(p.lines[first], p.lines[first - 1]); n++) first--;
      }
      p.lines.forEach((l, i) => {
        l.edge = first < 0 || i < first || i > last;
        if (!l.edge || !l.sig) return;
        const key = l.sig;
        if (!seen.has(key)) seen.set(key, []);
        seen.get(key).push(l);
      });
    }
    const need = Math.max(2, Math.ceil(pages.length * 0.5));
    // The same text, or text whose only changing digits are the page number ("page 2", "Page 3 of 7"). A row's
    // last line ("Chq: 123…", "18:08:53") can sit at the same height on every page, but its digits differ.
    // (a date's digits are not a page number: "01/04/2026" on page 1)
    const pageNumbered = l => !l.tokens.some(t => t.k === 'date' || t.k === 'datePart' || t.k === 'time') && (l.text.match(/\d+/g) || []).some(d => +d === l.page);
    for (const list of seen.values()) {
      // group by height on the page (within two line heights)
      const used = new Set();
      for (const l of list) {
        const near = list.filter(o => Math.abs(o.y - l.y) <= 2 * Math.max(l.h, o.h));
        if (new Set(near.map(o => o.page)).size < need) continue;
        const same = near.filter(o => o.text === l.text);
        const numbered = near.filter(pageNumbered);
        const group = new Set(same.map(o => o.page)).size >= need ? same : new Set(numbered.map(o => o.page)).size >= need ? numbered : [];
        for (const o of group) used.add(o);
      }
      for (const l of used) l.furniture = true;
    }
  }

  // Furniture at any height: several printed pages set on one PDF page (or a letterhead printed again mid-page)
  // repeat the same block of lines wherever the printed page breaks. Four consecutive lines with no
  // transaction and no amount (separator rules count, three of them with text), whose text with its small
  // numbers masked comes back as the same four lines elsewhere in the document, are furniture. A lone repeated line ("SWEEP
  // TRANSFER TO [#]", "BY CASH") or a row's wrapped narration ("MIDDLE" / "END" / the next row's first line) is
  // no furniture; a block of four is the signal.
  const BLOCK = 4;
  // (printed again word for word but for small numbers, a page number or a time: a wrapped narration's lines
  // carry a reference of many digits that differs on every row)
  const LINE_KEY = l => l.text.replace(/(?<!\d)\d{1,3}(?!\d)/g, '#').toLowerCase();
  function markBlocks(pages) {
    const all = pages.flatMap(p => p.lines);
    // (lines already found to be furniture count as copies too: the letterhead at the top of a page, matched by
    // the same letterhead in the middle of another)
    // (nor is a line of a date alone: a row's date set on a line of its own)
    // (a Dr/Cr word on a line with no amount is a header's "Debit" / "Credit", not a row's mark)
    const quiet = l => !l.txn && !l.tokens.some(t => t.k === 'amount') && l.text && !(l.hasDate && l.tokens.every(t => t.k === 'date' || t.k === 'time' || t.k === 'blank'));
    const runs = [];
    let run = [];
    for (let i = 0; i <= all.length; i++) {
      const l = all[i];
      if (l && quiet(l) && (!run.length || run[run.length - 1].page === l.page)) { run.push(l); continue; }
      if (run.length >= BLOCK) runs.push(run);
      run = l && quiet(l) ? [l] : [];
    }
    const seen = new Map();
    for (const r of runs) for (let i = 0; i + BLOCK <= r.length; i++) {
      const w = r.slice(i, i + BLOCK);
      // (separator rules alone are no block of text)
      if (w.filter(l => l.tokens.some(t => t.k !== 'blank')).length < BLOCK - 1) continue;
      const key = w.map(LINE_KEY).join('\n');
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push(w);
    }
    // how often each line's block comes back; at the edges of a block, a line that comes back less often than
    // the block's core and is set apart from it by more than the block's line spacing is a row's last narration
    // line next to it (two pages that happen to end with the same party just above the letterhead)
    // A line counts when the block comes back twice among lines not yet furniture, or when, at its place in
    // the block, another copy's line is already furniture (a mid-page letterhead matched by the top-of-page one).
    // A row's narration line next to a repeated header is furniture in no copy.
    const count = new Map();
    const was = new Set(all.filter(l => l.furniture));
    for (const ws of seen.values()) {
      if (ws.length < 2) continue;
      const pure = ws.filter(w => w.every(l => !was.has(l)));
      for (const w of ws) w.forEach((l, k) => {
        if (was.has(l)) return;
        if (pure.length >= 2 ? pure.includes(w) : ws.some(o => o !== w && was.has(o[k]))) count.set(l, Math.max(count.get(l) || 0, ws.length));
      });
    }
    // (a line of a block whose every other line is furniture in every copy is too: the letterhead's "printed
    // 21-12-2026 11:01 page 2" line, its date and time keeping it from matching at the top of each page)
    for (const ws of seen.values()) {
      if (ws.length < 2) continue;
      const on = l => was.has(l) || count.has(l);
      // (only a line whose copies differ, in digits: one printed the same everywhere was judged above)
      for (let k = 0; k < BLOCK; k++) if (new Set(ws.map(w => w[k].text)).size > 1 && ws.every(w => w.every((l, j) => j === k || on(l)))) for (const w of ws) if (!was.has(w[k])) count.set(w[k], Math.max(count.get(w[k]) || 0, ws.length));
    }
    let n = 0;
    for (const r of runs) {
      for (let i = 0; i < r.length;) {
        if (!count.has(r[i])) { i++; continue; }
        let j = i;
        while (j < r.length && count.has(r[j])) j++;
        const seg = r.slice(i, j), top = Math.max(...seg.map(l => count.get(l)));
        const gaps = seg.slice(1).map((l, k) => seg[k].y - l.y).sort((x, y) => x - y);
        const step = gaps.length ? gaps[gaps.length >> 1] : 0;
        const apart = (k, m) => Math.abs(seg[k].y - seg[m].y) > step * 1.5;
        let a = 0, b = seg.length;
        while (a < b - 1 && count.get(seg[a]) < top && apart(a, a + 1)) a++;
        while (b > a + 1 && count.get(seg[b - 1]) < top && apart(b - 1, b - 2)) b--;
        // (a narration set centred on its row: the block's edge hugs a transaction line, closer than a line)
        // (a row's line: a date or a figure)
        const hug = (l, d) => { const o = all[all.indexOf(l) + d]; return o && o.page === l.page && !o.furniture && (o.txn || o.hasDate || o.tokens.some(t => t.k === 'amount')) && Math.abs(l.y - o.y) < 0.8 * Math.max(l.h, o.h); };
        if (hug(seg[b - 1], 1)) while (b > a && count.get(seg[b - 1]) < top) b--;
        if (hug(seg[a], -1)) while (a < b && count.get(seg[a]) < top) a++;
        // (an edge line nearer the line outside the block than the block: the first line of a narration set
        // just under a repeated header, "UPI/LATA" over "SHARMA/lata@…")
        const nb = (l, d) => { const o = all[all.indexOf(l) + d]; return o && o.page === l.page && !o.furniture ? o : null; };
        const closer = (k, inner, d) => { const o = nb(seg[k], d); return o && seg[inner] && Math.abs(seg[k].y - o.y) < Math.abs(seg[k].y - seg[inner].y) * 0.85 && o.tokens.some(t => t.k !== 'blank'); };
        if (b - a > BLOCK - 1 && closer(b - 1, b - 2, 1)) b--;
        if (b - a > BLOCK - 1 && closer(a, a + 1, -1)) a++;
        // (a rule closes a header or opens a footer: the lines past it are the table's)
        const sep = l => l.tokens.length && l.tokens.every(t => t.k === 'blank') && l.tokens.some(t => t.sep);
        const words = (x, y) => seg.slice(x, y).filter(l => !sep(l)).length;
        const lastRule = seg.slice(a, b).map(sep).lastIndexOf(true) + a, firstRule = seg.slice(a, b).map(sep).indexOf(true) + a;
        if (lastRule >= a && lastRule < b - 1 && words(a, lastRule) >= BLOCK - 1) b = lastRule + 1;
        if (firstRule >= a && firstRule > a && words(firstRule, b) >= BLOCK - 1) a = firstRule;
        for (const l of seg.slice(a, b)) if (!l.furniture) { l.furniture = true; l.block = true; n++; }
        i = j;
      }
    }
    return n;
  }

  // ---------- Stage C: the character grid of a monospace report ----------
  // A text report's columns can be one space apart, so a narration that fills its column runs into the next
  // one as a single phrase ("INVOICE 738890"). On a monospace page a column is a character position where the
  // rows' own lines keep starting a token: at least 3 transaction lines and 30 % of them, and either the
  // header-like lines above the rows start a word there too, or most of those tokens are figures, dates or
  // codes. A token of a transaction line that has a space just before such a position is cut there.
  function gridSplit(pages) {
    let txn = pages.flatMap(p => p.lines.filter(l => l.txn && !l.furniture));
    // (dates on lines of their own: the lines with the rows' figures)
    if (txn.length < 3) txn = pages.flatMap(p => p.lines.filter(l => !l.furniture && l.tokens.some(t => t.k === 'amount') && l.tokens.length >= 3));
    const rowLines = txn;
    if (txn.length < 3 || !txn.every(l => l.tokens.every(t => t.cc != null || t.k === 'blank'))) return false;
    const starts = new Map();
    for (const l of txn) for (const c of new Set(l.tokens.slice(1).map(t => t.cc))) if (c != null) starts.set(c, (starts.get(c) || 0) + 1);
    const heads = new Set(), headLines = new Set();
    for (const p of pages) {
      const i = p.lines.findIndex(l => l.txn && !l.furniture);
      for (const l of p.lines.slice(Math.max(0, i - 4), Math.max(0, i))) if (!l.furniture && l.tokens.filter(t => t.k === 'text').length >= 3) { l.tokens.forEach(t => heads.add(t.cc)); headLines.add(l.sig); }
    }
    const bounds = [...starts].filter(([c, n]) => n >= Math.max(3, txn.length * 0.3)).map(([c]) => c).filter(c => {
      if (heads.has(c) || heads.has(c - 1) || heads.has(c + 1)) return true;
      // (a "-" for an empty cell is neither)
      const at = txn.flatMap(l => l.tokens.filter(t => t.cc === c && t.k !== 'blank'));
      return at.filter(t => K.DATA_KINDS.has(t.k) || t.k === 'id').length > at.length / 2;
    });
    // A column one space after a narration that fills its width never starts a token of its own: its values are
    // the last word of the narration's token, at the same character column on most rows. That column counts when
    // a header word starts there, or when its values are a few repeated words (a branch: DELHI, PUNE), unlike
    // narration words that happen to fall there; and different narrations come before them (one narration
    // printed on many rows is no column)
    const tails = new Map();
    for (const l of rowLines) for (const t of l.tokens) {
      const sp = t.text.lastIndexOf(' ');
      if (t.k !== 'text' || sp < 1 || t.src === 'cell' || t.cc == null) continue;
      const c = t.cc + sp + 1;
      if (!tails.has(c)) tails.set(c, []);
      tails.get(c).push({ w: t.text.slice(sp + 1).toLowerCase(), before: t.text.slice(0, sp) });
    }
    for (const [c, xs] of tails) {
      if (bounds.includes(c) || xs.length < Math.max(3, rowLines.length * 0.5)) continue;
      const kinds = new Set(xs.map(x => x.w)).size, befores = new Set(xs.map(x => x.before)).size;
      if (befores < xs.length * 0.5) continue;
      if (heads.has(c) || (kinds >= 2 && kinds <= xs.length * 0.3)) bounds.push(c);
    }
    // (or a column of codes: on some rows a token of its own there, on the others the narration's last word;
    // together on half the rows, and mostly numbers, codes or "-")
    const codeish = s => { const k = K.typeOf(s).k; return k === 'int' || k === 'id' || k === 'blank'; };
    for (const [c, xs] of tails) {
      if (bounds.includes(c)) continue;
      const own = rowLines.flatMap(l => l.tokens.filter(t => t.cc === c && l.tokens.indexOf(t) > 0));
      const vals = [...xs.map(x => x.w), ...own.map(t => t.text)];
      if (vals.length >= Math.max(3, rowLines.length * 0.5) && vals.filter(codeish).length >= vals.length * 0.7 && new Set(xs.map(x => x.before)).size >= xs.length * 0.5) bounds.push(c);
    }
    // (and the mirror: a column of codes one space before a narration, "S1234567 UPI/ACME": the first word of
    // the rows' phrases, a code on half the rows, ending at the same character column, the codes all different)
    const leads = new Map();
    for (const l of rowLines) for (const t of l.tokens) {
      const sp = t.text.indexOf(' ');
      if (t.k !== 'text' || sp < 1 || t.src === 'cell' || t.cc == null) continue;
      const w = t.text.slice(0, sp), k = K.typeOf(w).k;
      if (k !== 'id' && k !== 'int') continue;
      const c = t.cc + sp + 1;
      if (!leads.has(c)) leads.set(c, []);
      leads.get(c).push(w);
    }
    for (const [c, ws] of leads) if (!bounds.includes(c) && ws.length >= Math.max(3, rowLines.length * 0.5) && new Set(ws).size >= ws.length * 0.8) bounds.push(c);
    bounds.sort((a, b) => a - b);
    if (!bounds.length) return false;
    let cut = false;
    // (the header's own lines too, and their copies further down: "Spent Value Date" is two labels)
    const heads2 = pages.flatMap(p => p.lines.filter(l => !l.txn && headLines.has(l.sig) && !l.tokens.some(t => t.k === 'amount' || t.k === 'date')));
    for (const l of [...txn, ...heads2]) {
      const out = [];
      for (const t of l.tokens) {
        let cur = t;
        for (const b of bounds) {
          const o = b - cur.cc;
          if (cur.src === 'cell' || o <= 1 || o >= cur.text.length || cur.text[o - 1] !== ' ' || cur.text[o] === ' ') continue;
          const w = (cur.x1 - cur.x0) / cur.text.length;
          const bare = ({ k, num, d, sep, ...r }) => r;
          const [a, z] = K.typeTokens([{ ...bare(cur), text: cur.text.slice(0, o - 1), x1: cur.x0 + (o - 1) * w }, { ...bare(cur), text: cur.text.slice(o), x0: cur.x0 + o * w, cc: b }]);
          out.push(a); cur = z; cut = true;
        }
        out.push(cur);
      }
      if (out.length !== l.tokens.length) { l.tokens = out; l.text = norm(out.map(t => t.text).join(' ')); }
    }
    return cut;
  }

  // ---------- Stage D: columns from geometry ----------
  // Interval components: tokens sorted by left edge; a new component starts where a token begins right of
  // everything so far. Right-aligned numbers all share the right edge, left-aligned dates and text the left one,
  // so a column's tokens always overlap.
  function components(tokens) {
    const s = tokens.slice().sort((a, b) => a.x0 - b.x0);
    const out = [];
    let cur = null;
    for (const t of s) {
      if (!cur || t.x0 > cur.x1) { cur = { x0: t.x0, x1: t.x1, tokens: [t] }; out.push(cur); }
      else { cur.x1 = Math.max(cur.x1, t.x1); cur.tokens.push(t); }
    }
    for (const c of out) c.support = new Set(c.tokens.map(t => t.line)).size;
    return out;
  }
  const STRONG = new Set(['amount', 'date', 'drcr']);
  const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);

  // The lines of the transaction table: from the first to the last transaction-looking line of each page (not
  // furniture). When no line holds both a date and a number (cells of a row on different lines), lines with
  // either count.
  function tableLines(pages) {
    let txn = pages.flatMap(p => p.lines.filter(l => l.txn && !l.furniture));
    const pick = (test, first = test) => pages.flatMap(p => {
      const idx = p.lines.map((l, i) => (test(l) && !l.furniture ? i : -1)).filter(i => i >= 0);
      let a = p.lines.findIndex(l => first(l) && !l.furniture);
      if (a < 0) a = idx[0];
      // (the row's figures may sit just above its date: the line right above counts)
      const up = p.lines[a - 1];
      if (up && !up.furniture && test(up) && up.y - p.lines[a].y <= 1.5 * Math.max(up.h, p.lines[a].h)) a--;
      return idx.length ? p.lines.slice(Math.min(a, idx[idx.length - 1]), idx[idx.length - 1] + 1).filter(l => !l.furniture) : [];
    });
    // (a date cut by the wrap, "12-06-" over "2026", is a date of a row too)
    const dated = l => l.hasDate || l.tokens.some(t => t.k === 'datePart');
    // (a date and a stray whole number, "INVOICE 2" beside a date, make no row: when lines with a date and an
    // amount are rare among many dated lines, the rows' dates sit on lines of their own)
    const nDated = pages.flatMap(p => p.lines).filter(l => dated(l) && !l.furniture).length;
    const real = txn.filter(l => l.tokens.some(t => t.k === 'amount' || t.k === 'amountPart')).length;
    const enough = real >= 2 || (txn.length >= 2 && txn.length >= nDated * 0.5);
    if (enough || (txn.length === 1 && nDated <= 2)) return pick(l => l.txn);
    // (dates on lines of their own: the table starts at the first date, not at an "Opening Balance" figure
    // above it, whose amount would bridge columns)
    return pick(l => dated(l) || l.tokens.some(t => t.k === 'amount'), dated);
  }

  // Columns the user drew (Adjust reading: dragged boundaries): x positions between columns, left to right.
  function columnsFromBounds(pages, bounds) {
    const lines = tableLines(pages);
    const toks = lines.flatMap(l => l.tokens.filter(t => t.k !== 'blank').map(t => { t.line = l; return t; }));
    const b = bounds.slice().sort((x, y) => x - y);
    const lo = Math.min(b[0] - 1, ...toks.map(t => t.x0)), hi = Math.max(b[b.length - 1] + 1, ...toks.map(t => t.x1));
    const edges = [lo, ...b, hi];
    const cols = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const x0 = edges[i], x1 = edges[i + 1];
      const own = toks.filter(t => { const m = (t.x0 + t.x1) / 2; return m >= x0 && (m < x1 || i === edges.length - 2); });
      const kind = own.filter(t => K.DATA_KINDS.has(t.k)).length > own.length / 2 ? 'data' : 'text';
      const c = profile({ id: i, x0, x1, kind, tokens: own, support: new Set(own.map(t => t.line)).size });
      c.drawn = true;
      cols.push(c);
    }
    return { cols, lines };
  }

  function findColumns(pages, bounds) {
    if (bounds && bounds.length) return columnsFromBounds(pages, bounds);
    const lines = tableLines(pages);
    const toks = [];
    // (a copy of the header inside the table, several statement pages printed on one sheet, is no evidence of
    // where values sit: a line of three or more words and no figure that comes back word for word)
    const wide = l => !l.tokens.some(t => t.k === 'amount' || t.k === 'date' || t.k === 'time' || t.src === 'cell') && l.tokens.filter(t => t.k !== 'blank').length >= 3;
    const sigs = new Map();
    for (const l of lines) if (wide(l)) sigs.set(l.sig, (sigs.get(l.sig) || 0) + 1);
    // (nor is a printed total: a checksum of the rows, its figures may be wider than the column, "Grand Total:"
    // with eight-figure sums reaching into the next column of a text report)
    const total = l => !l.hasDate && TOTAL.test(l.text) && l.tokens.some(t => t.k === 'amount');
    // (a lone "C" or "D" on a line with no figure is the rest of a word cut by the wrap, "HDF" / "C BANK/…",
    // not a Cr/Dr mark: those stand on the rows' own lines)
    for (const l of lines) if (!l.tokens.some(t => t.k === 'amount')) for (const t of l.tokens) if (t.k === 'drcr' && t.text.length === 1) t.k = 'text';
    lines.forEach(l => l.tokens.forEach(t => { t.line = l; if (t.k !== 'blank' && !(wide(l) && sigs.get(l.sig) >= 2) && !total(l)) toks.push(t); }));
    // A date or a whole number set one space after a word, on a line with no amount, is part of that phrase
    // ("…01-02-2025 to 30-04-2025" in a narration's second line): text, not column evidence. A space is at most
    // SPACE character pitches (js/core/tokens.js).
    const phrase = new Set();
    // where each token's phrase starts (tokens a space apart continue a phrase)
    const start = new Map();
    for (const l of lines) l.tokens.forEach((t, i) => {
      const a = l.tokens[i - 1];
      if (a && t.src !== 'cell' && t.x0 - a.x1 <= K.SPACE * (t.pitch || t.h * 0.5)) start.set(t, start.get(a) ?? a.x0);
    });
    for (const l of lines) {
      if (l.tokens.some(t => t.k === 'amount' || t.src === 'cell')) continue;
      l.tokens.forEach((t, i) => {
        const a = l.tokens[i - 1];
        if (!a || (t.k !== 'date' && t.k !== 'int') || !(a.k === 'text' || a.k === 'id' || phrase.has(a))) return;
        const pitch = t.pitch || t.h * 0.5;
        if (t.x0 - a.x1 <= K.SPACE * pitch) phrase.add(t);
      });
    }
    const data = components(toks.filter(t => K.DATA_KINDS.has(t.k) && !phrase.has(t)));
    const strongSupport = c => new Set(c.tokens.filter(t => STRONG.has(t.k)).map(t => t.line)).size;
    // Overflow: a narration's line with no amount whose phrase starts left of a column of figures or dates and
    // runs on across it (a label + detail report's detail line, a long second line). It is no evidence of where
    // text columns are: left out of them, it joins the text column it starts in (assignColumns).
    const firm = data.filter(d => strongSupport(d) >= 2);
    const txnN0 = new Set(toks.filter(t => t.line.txn).map(t => t.line)).size;
    // (so does a column of codes or words on the rows' own lines, set flush left: a transaction id, a branch)
    const txnN = new Set(toks.filter(t => t.line.txn).map(t => t.line)).size;
    const ids = toks.filter(t => (t.k === 'id' || t.k === 'text' || t.k === 'int') && t.line.txn && !start.has(t) && t.src !== 'cell').sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < ids.length;) {
      let j = i;
      while (j + 1 < ids.length && ids[j + 1].x0 - ids[i].x0 <= ids[i].h * 0.5) j++;
      const g = ids.slice(i, j + 1), n = new Set(g.map(t => t.line)).size;
      const box = { x0: g[0].x0, x1: Math.max(...g.map(t => t.x1)) };
      // (the lines running across it start where a column of the rows' lines starts: a narration's detail line
      // under its label crosses a branch column; a detail line starting where no row's word does is the
      // narration's own, and the words it runs under are its column's labels, set centred)
      const across = toks.filter(t => !t.line.txn && !t.line.tokens.some(o => o.k === 'amount') && overlap(t, box) > 0 && t.x0 < box.x0 - t.h * 0.5);
      const starts0 = toks.filter(t => t.line.txn && !g.includes(t)).map(t => t.x0);
      const anchored = across.filter(t => starts0.some(x => Math.abs(x - t.x0) <= t.h * 0.5)).length >= across.length * 0.8;
      if (n >= 3 && n >= txnN * 0.3 && anchored) firm.push(box);
      i = j + 1;
    }
    // (and on such a line the rest of a phrase goes where its first word goes)
    const runsOver = t => !t.line.tokens.some(o => o.k === 'amount') && (start.has(t) || firm.some(d => overlap(t, d) > 0 && t.x0 < d.x0 - t.h * 0.5));
    let text = components(toks.filter(t => (t.k === 'text' || t.k === 'id' || phrase.has(t)) && !runsOver(t)));
    // (a word or two that only ever continue a phrase from the left, one space on, are that phrase's: the one
    // narration line that fills its column to the last character)
    text = text.filter(x => !(x.support <= 2 && x.support < txnN0 * 0.05 && x.tokens.every(t => start.has(t))));
    // Reconcile overlapping data and text components. Numbers or dates inside wide text (a digit-only or time
    // line of a narration) are text; a stray label inside a numeric column (an "Opening Balance" caption) is
    // dropped when the numbers have more support.
    const keepData = [];
    for (const d of data) {
      const over = text.filter(x => overlap(x, d) > 0);
      if (!over.length) { keepData.push(d); continue; }
      const big = over.reduce((a, b) => (b.support > a.support ? b : a));
      // only the text lines that reach into the data column count against it (a long narration overflowing into
      // the value-date column is one line, not the whole narration column)
      // (a narration's second line running in from the left across the figures' columns, on a line with no
      // amount of its own, is overflow: it does not contest a column the rows' own lines set up)
      const overflow = t => (start.get(t) ?? t.x0) < d.x0 - t.h * 0.5 && !t.line.tokens.some(o => o.k === 'amount');
      const flush = e => Math.max(...d.tokens.map(t => t[e])) - Math.min(...d.tokens.map(t => t[e])) <= d.tokens[0].h * 0.5;
      // (codes on the rows' own lines set flush with the numbers are more of the same column's values:
      // "UPI-0969…" among cheque numbers)
      const left = flush('x0') ? Math.min(...d.tokens.map(t => t.x0)) : null;
      const same = t => left != null && t.line.txn && t.k === 'id' && Math.abs(t.x0 - left) <= t.h * 0.5 && !start.has(t);
      const inside = new Set(over.flatMap(x => x.tokens.filter(t => overlap(t, d) > 0 && !overflow(t) && !same(t)).map(t => t.line))).size;
      // a column of whole numbers on the rows' own lines (a cheque number), set flush and crossed by no row's
      // text, is a column of its own however much overflow runs across it
      const withSame = new Set([...d.tokens, ...over.flatMap(x => x.tokens.filter(same))].map(t => t.line)).size;
      const rowsOnly = d.tokens.every(t => t.line.txn) && withSame >= 3 && !inside && (flush('x0') || flush('x1'));
      if (rowsOnly) for (const x of over) {
        const mine = x.tokens.filter(same);
        if (!mine.length) continue;
        x.tokens = x.tokens.filter(t => !same(t));
        d.tokens.push(...mine); d.x1 = Math.max(d.x1, ...mine.map(t => t.x1));
        d.support = new Set(d.tokens.map(t => t.line)).size;
        if (!x.tokens.length) text = text.filter(y => y !== x);
      }
      if (rowsOnly || (strongSupport(d) >= 2 && (strongSupport(d) >= big.support * 0.5 || strongSupport(d) >= inside * 2))) {
        // the data column wins: text inside it that is weaker goes; stronger text keeps the tokens that lie mostly
        // outside it and is clipped to outside it
        for (const x of over) {
          if (x.support <= Math.max(2, strongSupport(d) * 0.25)) { text = text.filter(y => y !== x); continue; }
          x.tokens = x.tokens.filter(t => overlap(t, d) <= (t.x1 - t.x0) / 2);
          if (!x.tokens.length) { text = text.filter(y => y !== x); continue; }
          const outside = x.tokens.filter(t => overlap(t, d) <= 0);
          // (overflow running across the data column does not widen the text column)
          const core = outside.filter(t => !overflow(t) || t.x1 <= d.x0);
          const xs = core.length ? core : outside.length ? outside : x.tokens;
          x.x0 = Math.min(...xs.map(t => t.x0)); x.x1 = Math.max(...xs.map(t => t.x1));
        }
        keepData.push(d);
      } else {
        big.tokens.push(...d.tokens);
        big.x0 = Math.min(big.x0, d.x0); big.x1 = Math.max(big.x1, d.x1);
      }
    }
    for (const x of text) x.support = new Set(x.tokens.map(t => t.line)).size;
    let cols = [...keepData.map(c => ({ ...c, kind: 'data' })), ...text.map(c => ({ ...c, kind: 'text' }))].sort((a, b) => a.x0 - b.x0);
    // overlapping neighbours (clipped text, widened components): split at the middle of the overlap
    for (let i = 1; i < cols.length; i++) {
      if (cols[i].x0 < cols[i - 1].x1) { const m = (cols[i].x0 + cols[i - 1].x1) / 2; cols[i - 1].x1 = m; cols[i].x0 = m; }
    }
    cols = cols.map((c, i) => profile({ id: i, x0: c.x0, x1: c.x1, kind: c.kind, tokens: c.tokens, support: c.support }));
    return { cols, lines };
  }

  // What a column's values look like (Stage D.4).
  function profile(c) {
    const p = {};
    for (const t of c.tokens) p[t.k] = (p[t.k] || 0) + 1;
    c.profile = p;
    c.n = c.tokens.length;
    const sd = xs => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
    const nums = c.tokens.filter(t => K.isNumberKind(t.k));
    c.rightAligned = nums.length > 1 && sd(nums.map(t => t.x1)) < sd(nums.map(t => t.x0));
    // a serial: whole numbers that go up by one in reading order
    const ints = c.tokens.filter(t => t.num && t.num.dec < 0 && (t.k === 'int' || t.k === 'amountPart'));
    const steps = ints.filter((t, i) => i > 0 && Math.abs(t.num.value - ints[i - 1].num.value) === 1).length;
    // (most steps +1 or -1; a lost row or a page restart breaks a few, so a column starting at 1 needs only 60%)
    const starts1 = ints.some(t => t.num.value <= 1);
    c.serial = ints.length >= 2 && ints.length >= c.n * 0.8 && steps >= (ints.length - 1) * (starts1 ? 0.6 : 0.9);
    delete c.tokens;
    return c;
  }
  const share = (c, ...kinds) => kinds.reduce((a, k) => a + (c.profile[k] || 0), 0) / Math.max(1, c.n);

  // Which column a token is in: the one it overlaps most; else the nearest within one text height.
  // (columns the user drew own a token by its middle)
  function columnOf(t, cols) {
    let best = null, bo = 0;
    if (cols.length && cols[0].drawn) { const m = (t.x0 + t.x1) / 2; return cols.find((c, i) => m >= c.x0 && (m < c.x1 || i === cols.length - 1)) || (m < cols[0].x0 ? cols[0] : cols[cols.length - 1]); }
    for (const c of cols) { const o = overlap(t, c); if (o > bo) { bo = o; best = c; } }
    if (best) return best;
    let bd = Infinity;
    for (const c of cols) { const d = Math.max(c.x0 - t.x1, t.x0 - c.x1); if (d < bd) { bd = d; best = c; } }
    return bd <= t.h ? best : null;
  }

  // ---------- Stage D: fragment repair inside a column ----------
  // Joins a number or date cut by a wrap or a page break with its fragment below in the same column:
  //   "1,33,12,212.3" + "6" (the fragment's right edge aligned, its line holding no date or other number)
  //   "1,33,12," + "212.36"; "01-NOV-" + "2026"; "02/09/" + "2026" — also from the bottom of one page to the top of
  //   the next. The fragment token is removed; the joined token keeps the first part's place.
  const retext = l => { l.text = norm(l.tokens.map(t => t.text).join(' ')); l.sig = l.text.toLowerCase().replace(/\d/g, '#').replace(/[^a-z#]+/g, ' ').trim(); };
  // Every token's column. On a line with no amount, date or Dr/Cr (a narration's second line), a phrase that
  // starts in a text column stays in it however far it runs: each token set within a space (SPACE pitches) of
  // the one before it continues that token's column ("ACHCR/USL INT DIV 230781/6406…" over the cheque and
  // withdrawal columns is narration).
  function assignColumns(lines, cols) {
    const byId = new Map(cols.map(c => [c.id, c]));
    for (const l of lines) {
      for (const t of l.tokens) { t.line = l; const c = columnOf(t, cols); t.col = c ? c.id : -1; }
      // (a spreadsheet's cells are its columns already)
      if ((cols.length && cols[0].drawn) || l.tokens.some(t => t.src === 'cell')) continue;
      if (l.tokens.some(t => t.k === 'amount')) {
        // (a word one space after a text column's word, put by distance in a column of figures, is that word's)
        l.tokens.forEach((t, i) => {
          const a = l.tokens[i - 1], c = byId.get(t.col);
          if (!a || t.k !== 'text' || !c || c.kind !== 'data' || a.col < 0 || byId.get(a.col).kind !== 'text') return;
          if (t.x0 - a.x1 <= K.SPACE * (t.pitch || t.h * 0.5) && overlap(t, c) <= 0) t.col = a.col;
        });
        continue;
      }
      l.tokens.forEach((t, i) => {
        // (a token that starts in a text column and runs on across the columns to its right is that column's)
        const home = cols.find(c => c.kind === 'text' && t.x0 >= c.x0 - t.h * 1.5 && t.x0 < c.x1);
        if (home && t.x1 > home.x1 && t.k !== 'blank') t.col = home.id;
        // (one that starts in no text column and covers one whole is that one's: a detail line set left in a
        // column whose labels are centred)
        if (!home && t.k === 'text') {
          const over = cols.filter(c => c.kind === 'text' && t.x0 < c.x0 && t.x1 > c.x1);
          if (over.length === 1 && byId.get(t.col) && byId.get(t.col).kind !== 'text') t.col = over[0].id;
        }
        const a = l.tokens[i - 1];
        if (!a || a.col < 0 || t.k === 'blank' || byId.get(a.col).kind !== 'text' || (t.k === 'date' && a.k === 'date')) return;
        if (t.x0 - a.x1 <= K.SPACE * (t.pitch || t.h * 0.5)) t.col = a.col;
        // (words past every column, after a text column's words, run on from them: lost otherwise)
        else if (t.col < 0 && (t.k === 'text' || t.k === 'id')) t.col = a.col;
      });
    }
  }
  function repairFragments(pages, cols) {
    const all = pages.flatMap(p => p.lines);
    const byCol = new Map();
    assignColumns(all, cols);
    for (const l of all) for (const t of l.tokens) if (t.col >= 0) { if (!byCol.has(t.col)) byCol.set(t.col, []); byCol.get(t.col).push(t); }
    // the fragment is the only number of its column on its line (other columns may hold anything: in a bottom- or
    // centre-aligned row the fragment shares the line with the row's date and balance)
    const alone = (u, kinds) => u.line.tokens.every(o => o === u || o.k === 'blank' || o.col !== u.col || !kinds.has(o.k));
    const NUMS = new Set(['amount', 'int', 'date', 'amountPart']);
    let joined = 0;
    for (const [, list] of byCol) {
      for (let i = 0; i < list.length - 1; i++) {
        const t = list[i];
        // (the piece under it: the next token of the column set over it on a later line; the column may still
        // hold the narration beside it, "11-06- UPI/…" over "2026 FC BANK/…")
        const u = list.slice(i + 1, i + 8).find(o => o.line !== t.line && !o.dead && overlap(o, t) > 0) || list[i + 1];
        if (!t || !u || t.dead || u.dead) continue;
        const samePage = t.page === u.page;
        const below = samePage ? t.y - u.y > 0 && t.y - u.y <= 2.2 * Math.max(t.h, u.h) : u.page === t.page + 1 && u.line === pages.find(p => p.page === u.page).lines.find(l => l.tokens.some(x => x.col === t.col && x.k !== 'blank'));
        if (!below) continue;
        let text = null;
        // (a Dr/Cr suffix stays last: "1342.7 DR" over "5")
        const sfx = t.numX1 != null ? /^(.*\d)(\s+\D+)$/.exec(t.text) : null;
        if (t.k === 'amount' && t.num && t.num.dec === 1 && /^\d{1,2}$/.test(u.text) && Math.abs((sfx ? t.numX1 : t.x1) - u.x1) <= Math.max(2, t.h * 0.4) && alone(u, NUMS)) text = sfx ? sfx[1] + u.text + sfx[2] : t.text + u.text;
        else if (t.k === 'amountPart' && /[,.]$/.test(t.text) && /^\d/.test(u.text) && alone(u, NUMS)) text = t.text + u.text;
        else if (t.k === 'datePart' && (/^\d{2,4}$/.test(u.text) || u.k === 'int') && alone(u, new Set(['date', 'amount']))) text = t.text + (/[-\/.]$/.test(t.text) ? '' : ' ') + u.text;
        if (!text) continue;
        const k = K.typeOf(text);
        if ((t.k === 'datePart' && k.k !== 'date') || (t.k !== 'datePart' && k.k !== 'amount')) continue;
        Object.assign(t, k, { text, repaired: true });
        u.dead = true; joined++;
        // the number belongs to the line holding the rest of its row: a lone upper piece above a full row moves down
        // (the line with more of the row's other dates and numbers: a lone upper piece above a full row moves down)
        const weight = l => l.tokens.reduce((n, x) => n + (x === t || x === u || x.k === 'blank' ? 0 : x.col !== t.col && (x.k === 'date' || x.k === 'amount' || x.k === 'drcr') ? 10 : 1), 0);
        if (samePage && weight(u.line) > weight(t.line)) {
          t.line.tokens = t.line.tokens.filter(x => x !== t);
          retext(t.line);
          const at = u.line.tokens.indexOf(u);
          u.line.tokens.splice(at, 1, t);
          Object.assign(t, { y: u.y, line: u.line });
          retext(u.line);
        } else {
          u.line.tokens = u.line.tokens.filter(x => x !== u);
          retext(u.line); retext(t.line);
        }
      }
    }
    return joined;
  }

  // ---------- Stage E: header (optional; names and hints only) ----------
  const HINTS = (DATA && DATA.headerWords && DATA.headerWords.hints) || {};
  const words = s => String(s || '').toLowerCase().replace(/\((?:inr|rs\.?|₹)\s*\)?|\binr\b/g, ' ').replace(/[^a-z0-9#]+/g, ' ').trim().split(' ').filter(Boolean);
  // Header text → { hint, score }: the listed phrase whose words all appear (equal, or the header word starts with
  // the listed word of 4+ letters, or a cut "transactio" starts the listed word) with the most words wins.
  function hintOf(label) {
    const ws = words(label);
    if (!ws.length) return { hint: '', score: 0 };
    const match = (w, x) => w === x || (x.length >= 4 && w.startsWith(x)) || (w.length >= 6 && x.startsWith(w));
    let best = { hint: '', score: 0 };
    for (const [hint, phrases] of Object.entries(HINTS)) {
      for (const p of phrases) {
        const pw = words(p.replace(/\//g, ' '));
        if (!pw.length) continue;
        if (!pw.every(x => ws.some(w => match(w, x)))) continue;
        // more matched words, then fewer unmatched header words
        const score = pw.length * 10 - (ws.length - pw.length) + (hint === 'amount' ? -1 : 0);
        if (score > best.score) best = { hint, score };
      }
    }
    // "amount" anywhere in the phrase, when nothing more specific matched
    if (!best.hint && ws.some(w => w.startsWith('amount') || w === 'amt')) best = { hint: 'amount', score: 5 };
    return best;
  }
  // Join stacked header parts top to bottom: no space when the upper part ends in a letter and the lower starts
  // with a lower-case letter ("Transactio" + "n ID"); a lone ")" or "." is dropped.
  function joinStack(parts) {
    let s = '';
    for (const p of parts) {
      const q = norm(p);
      if (!q || /^[)(.:,;\-]+$/.test(q)) continue;
      s = !s ? q : /[A-Za-z]$/.test(s) && /^[a-z]/.test(q) ? s + q : s + ' ' + q;
    }
    return s;
  }
  // Up to 4 lines above the first transaction line, stacked within 1.5 text heights, with no date or amount, each
  // token over at most one column. Lines are read bottom-up from just above the data (an opening-balance line in
  // between is skipped). opts.headerLine (a line signature) forces the header block's main line.
  // Labels one space apart read as one phrase (OCR, a text report): a word of a header-like phrase that spans
  // columns, starting at a column's left edge, starts a label of its own ("Spent Value Date" over two columns).
  function cutAtColumns(l, cols) {
    if (l.txn || l.tokens.some(t => t.k === 'date' || t.k === 'amount' || t.src === 'cell') || cols.length < 2 || cols[0].drawn) return;
    const out = [];
    for (const t of l.tokens) {
      const over = cols.filter(c => overlap(t, c) > 0);
      if (over.length < 2 || !/\s/.test(t.text) || t.k !== 'text') { out.push(t); continue; }
      const w = (t.x1 - t.x0) / t.text.length;
      let cur = t;
      for (const c of over.slice(1)) {
        const at = Math.round((c.x0 - cur.x0) / w);
        const sp = [at - 1, at - 2, at].find(i => i > 0 && i < cur.text.length - 1 && cur.text[i] === ' ' && Math.abs(cur.x0 + (i + 1) * w - c.x0) <= Math.max(1.5 * w, cur.h * 0.5));
        if (sp == null) continue;
        const a = { ...cur, text: cur.text.slice(0, sp), x1: cur.x0 + sp * w };
        const z = { ...cur, text: cur.text.slice(sp + 1), x0: cur.x0 + (sp + 1) * w };
        if (z.cc != null) z.cc = cur.cc + sp + 1;
        a.col = (columnOf(a, cols) || {}).id; z.col = c.id;
        out.push(a); cur = z;
      }
      out.push(cur);
    }
    l.tokens = out;
  }
  function findHeader(pages, cols, opts = {}) {
    const lines = pages.flatMap(p => p.lines);
    let start;
    if (opts.headerLine) start = lines.findIndex(l => l.sig === opts.headerLine);
    else {
      // the first row: a line with a date and a number, or (dates on lines of their own) the first amount or date
      let first = lines.findIndex(l => l.txn && !l.furniture);
      // (no line has both: the first date, or the figures just above it; an "Opening Balance" figure above the
      // header is no row)
      if (first < 0) {
        first = lines.findIndex(l => !l.furniture && l.tokens.some(t => t.k === 'date'));
        const up = lines[first - 1];
        if (first > 0 && up.page === lines[first].page && !up.furniture && up.tokens.some(t => t.k === 'amount') && up.y - lines[first].y <= 1.5 * Math.max(up.h, lines[first].h)) first--;
      }
      if (first < 0) first = lines.findIndex(l => !l.furniture && l.tokens.some(t => t.k === 'amount'));
      if (first < 0) return null;
      start = -1;
      for (let i = first - 1; i >= 0 && i >= first - 6; i--) {
        const l = lines[i];
        if (l.page !== lines[first].page) break;
        cutAtColumns(l, cols);
        if (isHeaderish(l, cols)) { start = i; break; }
      }
    }
    if (start < 0) return null;
    const block = [lines[start]];
    // stacked lines above and below the found line
    for (let i = start - 1; i >= 0 && block.length < 4; i--) {
      const l = lines[i], prev = block[0];
      if (l.page !== prev.page || l.y - prev.y > 1.5 * Math.max(l.h, prev.h) || !isHeaderish(l, cols, true)) break;
      // in a sheet every row is the same distance apart: a lone cell that is no header word is a title ("Bank name")
      if (l.tokens.every(t => t.src === 'cell') && l.tokens.length < 2 && !l.tokens.some(t => hintOf(String(t.text)).hint)) break;
      block.unshift(l);
    }
    // the table's tightest usual line pitch (a wrapped narration's lines): header lines set closer than that are
    // one block, whatever their words say; the block ends at a wider gap
    const page = lines.filter(l => l.page === lines[start].page);
    const firstRow = Math.max(page.indexOf(lines[start]) + 1, page.findIndex(l => l.txn && !l.furniture));
    const gaps = page.slice(1).map((l, j) => page[j].y - l.y).filter((g, j) => g > 0 && g < 2.2 * Math.max(page[j].h, page[j + 1].h) && j >= firstRow).sort((a, b) => a - b);
    const pitch = gaps.length >= 4 ? gaps[Math.floor(gaps.length / 4)] : 0;
    const tight = [];
    for (let i = start + 1; i < lines.length && block.length + tight.length < 5; i++) {
      const l = lines[i], prev = tight.length ? tight[tight.length - 1] : block[block.length - 1];
      if (l.page !== prev.page || prev.y - l.y > 1.5 * Math.max(l.h, prev.h) || !isHeaderish(l, cols, true)) break;
      const g = prev.y - l.y;
      // below the main line only header-like parts: a header word, a lone ")", or the rest of a cut word ("n ID")
      const wordy = l.tokens.every(t => /^[)(.\s]*$/.test(t.text) || /^[a-z]/.test(t.text) || hintOf(t.text).hint);
      if (!tight.length && wordy) { block.push(l); continue; }
      // (or set exactly as close as the block's own lines, when the header already has two)
      const own = block.length >= 2 ? block[block.length - 2].y - block[block.length - 1].y : 0;
      if ((pitch && g <= 0.9 * pitch) || (own && Math.abs(g - own) <= own * 0.05)) { tight.push(l); continue; }
      break;
    }
    if (tight.length) {
      // the stacked lines count when a wider gap follows them (the first row starts below the header block)
      const last = tight[tight.length - 1], nx = lines[lines.indexOf(last) + 1];
      const g = (tight.length > 1 ? tight[tight.length - 2] : block[block.length - 1]).y - last.y;
      if (!nx || nx.page !== last.page || last.y - nx.y > g * 1.2) block.push(...tight);
    }
    const labels = cols.map(() => []);
    const orphan = [];
    for (const l of block) for (const t of l.tokens) {
      const c = headerColumn(t, cols);
      if (c) labels[cols.indexOf(c)].push(t.text); else orphan.push(t);
    }
    return { lines: block, sig: lines[start].sig, page: lines[start].page, labels: labels.map(joinStack), orphan };
  }
  // A header line: no date and no amount; every token over at most one column (a title spans several).
  function isHeaderish(l, cols, stacked) {
    if (l.furniture && !stacked && l.page > 1) return false;
    // (a "label : value" line is the statement's details, not a header: "Account No : 3575…")
    if (/[A-Za-z]\s*:\s*\S/.test(l.text) && l.tokens.some(t => t.k === 'id' || t.k === 'int' || /:\s*\S/.test(t.text) || t.text === ':')) return false;
    if (l.tokens.some(t => t.k === 'date' || t.k === 'amount')) return false;
    if (!l.tokens.some(t => /[A-Za-z#]/.test(t.text))) return /^[)\s.]+$/.test(l.text) && stacked;
    // (a merged spreadsheet cell over two columns is a label for both: "Amount" over Withdrawal | Deposit)
    // (a word reaching a little into the next column, under a third of it, is over one: "CHQ.NO." set left of
    // right-aligned cheque numbers)
    const spans = l.tokens.map(t => t.merged ? 1 : cols.filter(c => { const o = overlap(t, c); return o > 0 && (o >= 0.3 * (t.x1 - t.x0) || o >= c.x1 - c.x0 - 1e-6); }).length);
    if (spans.some(n => n > 1)) return false;
    // a header names columns: at least two of its tokens sit over columns (or, stacked, one part of a label)
    const over = l.tokens.filter(t => headerColumn(t, cols)).length;
    if (stacked) return over >= 1;
    if (over >= 2 && l.tokens.filter(t => hintOf(t.text).hint).length >= (cols.length >= 3 ? 1 : 0)) return true;
    // words no list knows ("Day  Instr.  Value  Left"): one word over each of most columns
    const named = new Set(l.tokens.map(t => headerColumn(t, cols)).filter(Boolean));
    return cols.length >= 4 && named.size >= Math.max(3, Math.ceil(cols.length * 0.6)) && named.size === l.tokens.filter(t => headerColumn(t, cols)).length && l.tokens.every(t => t.k === 'text' || t.k === 'blank');
  }
  // A header word belongs to the column it overlaps; a word just beside a column (within 1.5 heights, nearer
  // than any other column) belongs to that column too ("Balance" printed left of right-aligned figures).
  function headerColumn(t, cols) {
    let best = null, bo = 0;
    for (const c of cols) { const o = overlap(t, c); if (o > bo) { bo = o; best = c; } }
    if (best) return best;
    let bd = Infinity;
    for (const c of cols) { const d = Math.max(c.x0 - t.x1, t.x0 - c.x1); if (d < bd) { bd = d; best = c; } }
    return bd <= 1.5 * t.h ? best : null;
  }

  // ---------- the layout model ----------
  // tokensByPage: [[token…] per page]. opts: { headerLine?, dateOrder? }.
  const TYPED = new WeakMap();
  const typePage = (toks, i) => K.typeTokens(toks.map(t => ({ ...t, page: i + 1 })));
  // A reader that typed the pages as they arrived (js/app/read-worker.js) hands them over here.
  const primeTyped = (tokensByPage, typed) => { TYPED.set(tokensByPage, typed); };
  function analyse(tokensByPage, opts = {}) {
    const T = PF ? PF.time : (n, f) => f();
    // typing depends on the tokens alone: done once per document, each reading works on its own copies
    let cached = TYPED.get(tokensByPage);
    if (!cached) { cached = T('B typing', () => tokensByPage.map(typePage)); TYPED.set(tokensByPage, cached); }
    const typed = cached.map(p => p.map(t => ({ ...t })));
    const pages = T('C lines', () => typed.map((toks, i) => ({ page: i + 1, lines: buildLines(toks, i + 1) })));
    T('C furniture', () => { markFurniture(pages); markBlocks(pages); gridSplit(pages); });
    let { cols, lines: table } = T('D columns', () => findColumns(pages, opts.bounds));
    const repaired = T('D repair', () => repairFragments(pages, cols));
    if (repaired) {
      // a repaired line may now be a transaction line (a date completed across lines)
      for (const p of pages) for (const l of p.lines) { l.hasDate = l.tokens.some(t => t.k === 'date'); l.txn = l.hasDate && l.tokens.some(t => t.k === 'amount' || t.k === 'int' || t.k === 'amountPart'); }
      ({ cols, lines: table } = findColumns(pages, opts.bounds));
      assignColumns(pages.flatMap(p => p.lines), cols);
    }
    // a line whose only token was a fragment joined to the line above is gone
    for (const p of pages) p.lines = p.lines.filter(l => l.tokens.length);
    const header = T('E header', () => findHeader(pages, cols, opts));
    if (header) cols.forEach((c, i) => { c.label = header.labels[i] || ''; const h = hintOf(c.label); c.hint = h.hint; });
    // the header repeated on later pages: the same stacked lines around each copy of its main line
    if (header) {
      const k = header.lines.findIndex(l => l.sig === header.sig);
      for (const p of pages) p.lines.forEach((l, i) => {
        if (l.sig !== header.sig || header.lines.includes(l)) return;
        header.lines.forEach((b, j) => { const o = p.lines[i + j - k]; if (j !== k && o && o.sig === b.sig && !header.lines.includes(o)) header.lines.push(o); });
      });
    }
    // a header's last stacked label, centred lower than the others ("Purpose" under "Dt"), set off from the
    // rows by a rule: the lines with no figure between a copy of the header and the rule just below it
    if (header) {
      const sep = l => l.tokens.length && l.tokens.every(t => t.k === 'blank') && l.tokens.some(t => t.sep);
      for (const p of pages) {
        const mine = p.lines.map((l, i) => (header.lines.includes(l) ? i : -1)).filter(i => i >= 0);
        if (!mine.length) continue;
        const last = Math.max(...mine), more = [];
        for (let i = last + 1; i < p.lines.length && i <= last + 3; i++) {
          const l = p.lines[i];
          if (sep(l)) { header.lines.push(...more); break; }
          if (l.txn || l.tokens.some(t => t.k === 'amount' || t.k === 'date' || t.k === 'int' || t.k === 'id')) break;
          more.push(l);
        }
      }
    }
    // day/month order from the date-heaviest column
    const dateCol = cols.filter(c => share(c, 'date') > 0.3).sort((a, b) => (b.profile.date || 0) - (a.profile.date || 0))[0];
    const dparts = dateCol ? pages.flatMap(p => p.lines.flatMap(l => l.tokens.filter(t => t.col === dateCol.id && t.k === 'date').map(t => t.d))) : [];
    const order = opts.dateOrder && opts.dateOrder !== 'auto' ? { order: opts.dateOrder, ambiguous: false } : K.decideDateOrder(dparts);
    return { pages, lines: pages.flatMap(p => p.lines), table, cols, header, dateOrder: order.order, dateOrderAmbiguous: order.ambiguous, repaired };
  }

  return { typePage, primeTyped, buildLines, markFurniture, markBlocks, gridSplit, components, findColumns, profile, share, columnOf, repairFragments, hintOf, joinStack, findHeader, analyse, words };
});
