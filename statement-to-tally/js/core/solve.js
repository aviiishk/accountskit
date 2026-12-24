/* Stages F–G: column roles from the balance equation, rows from anchors and bands, the narration joiner,
   validation and the acceptance level. See docs/READER-ALGORITHM.md §F–G and §I.
   read(pages, opts) — pages: text items per page ({x0,x1,y,h,str}, from pdf.js or OCR) or ready tokens
   (opts.tokens: true). Returns
     { rows, opening, closing, meta, warnings, score, accept, confidence, reason?, roles, strategy, joiner,
       options, model, issues }
   Browser (window.STT.solve) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'), require('./tokens.js'), require('./layout.js'), require('./meta.js'), require('./data.js'), require('./profiles.js'), require('./perf.js'));
  else (root.STT = root.STT || {}).solve = factory(root.STT.normalise, root.STT.tokens, root.STT.layout, root.STT.meta, root.STT.data, root.STT.profiles, root.STT.perf);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N, K, Y, MT, DATA, PR, PF) {
  'use strict';
  const T = PF ? PF.time : (n, f) => f();
  const { norm, round, finalize } = N;
  const WD = (DATA && DATA.words) || { opening: [], closing: [], total: [], footer: [] };
  const CONV = (DATA && DATA.banks && DATA.banks.conventions) || {};
  const CHAN = new Set(((DATA && DATA.channels && DATA.channels.channels) || []).filter(c => /^[A-Z]{2,}$/.test(c)));
  // a four-letter channel glued to the end of a word by a no-space join ("SHARMANEFT/"): also the next row's start
  const GLUEDCHAN = new RegExp('[A-Z](?:' + ([...CHAN].filter(c => c.length >= 4 && !/^(?:FROM|CASH|PAYMENT|TRANSFER|SENT|RECEIVED|REQUEST|OTHERS|CHEQUE|NULL|TRFR|UPIOUT|UPIAR|UPIAB|UPIIN|ECOM)$/.test(c)).join('|') || 'x^') + ')\\/');
  const MIDCHAN = new RegExp('\\s(?:' + ([...CHAN].filter(c => c.length >= 3 && !/^(?:BY|TO|FROM|IN|OUT|CR|DR|NA|NIL|NULL|CASH|PAYMENT|TRANSFER|SENT|RECEIVED|REQUEST|OTHERS|DEP|WDL|CHQ|CHEQUE)$/.test(c)).join('|') || 'x^') + ')[\\/\\-]');
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
  const phraseRe = list => new RegExp('(?:^|[^a-z])(?:' + list.map(escRe).join('|') + ')(?:$|[^a-z])', 'i');
  const OPENING = phraseRe(WD.opening), CLOSING = phraseRe(WD.closing), TOTAL = phraseRe(WD.total);
  const SPECIAL_ONLY = new Set([...WD.opening, ...WD.closing, ...WD.total]);
  const FOOTER = phraseRe(WD.footer.filter(w => w !== 'page'));
  const PAGE_NO = /^page\s*(?:no\.?\s*:?\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$|\bpage \d+ of \d+\b/i;
  const ROLES = ['date', 'valueDate', 'narration', 'ref', 'txnId', 'serial', 'debit', 'credit', 'amount', 'drcr', 'balance', 'ignore'];
  const MONEY = new Set(['debit', 'credit', 'amount', 'balance']);
  const STRATEGIES = ['top', 'centred', 'bottom', 'gap'];

  // ---------- cells ----------
  function cellsOf(l) {
    if (!l.cells) {
      l.cells = {};
      // (a lone dash between two words of one cell is part of its text: "BY INST 494459 - MICR CLG")
      const ts = l.tokens, inner = i => ts[i].text.length <= 2 && i > 0 && i < ts.length - 1 && ts[i - 1].k !== 'blank' && ts[i + 1].k !== 'blank' && ts[i - 1].col === ts[i].col && ts[i + 1].col === ts[i].col;
      ts.forEach((t, i) => { if (t.col >= 0 && (t.k !== 'blank' || inner(i))) (l.cells[t.col] = l.cells[t.col] || []).push(t); });
    }
    return l.cells;
  }
  const cell = (l, c) => (c == null || c < 0 ? [] : cellsOf(l)[c] || []);
  // The number in a numeric cell: an amount, else a whole number.
  function numIn(l, c) {
    const ts = cell(l, c);
    const t = ts.find(x => x.k === 'amount') || ts.find(x => x.num && (x.k === 'int' || x.k === 'amountPart'));
    return t ? t.num : null;
  }
  const sval = n => (n.sign < 0 ? -n.value : n.value);
  // A Dr/Cr word printed one space after the balance may be the transaction's own Dr/Cr column (a text report
  // whose columns are one space apart): the sign it gives, kept apart from the balance once that is decided.
  const SFX = /\s(dr|cr)\.?$/i;
  function balSign(l, c) {
    const t = cell(l, c).find(x => x.k === 'amount' && (x.txnSign != null || SFX.test(x.text)));
    return t ? (t.txnSign != null ? t.txnSign : t.num.sign) : 0;
  }
  const textIn = (l, c) => norm(cell(l, c).map(t => t.text).join(' '));

  // ---------- Stage F: what each column can be ----------
  // lines: all lines (a column of times whose dates sit on the line above or below is a date column)
  function categorise(cols, lines) {
    for (const c of cols) {
      const timed = lines && Y.share(c, 'time') >= 0.5 && lines.reduce((n, l) => n + l.tokens.filter(t => t.col === c.id && t.k === 'date').length, 0) >= (c.profile.time || 0) * 0.8;
      c.cat = c.serial ? 'serial'
        : Y.share(c, 'date', 'datePart') >= 0.5 || timed ? 'date'
          : Y.share(c, 'drcr') >= 0.5 ? 'drcr'
            : Y.share(c, 'amount', 'int', 'amountPart') >= 0.5 ? 'num' : 'text';
    }
  }

  // The balance equation on the lines that carry an amount: share of consecutive balances that agree.
  // scheme { bal, mode: 'dc'|'drcr'|'signed'|'unsigned', D, C, A, X }
  // A balance printed half a line above or below its amount (cells aligned differently): the nearest line within
  // 1.5 heights on the same page that holds a balance and no amount.
  function nearBalance(lines, i, sc, hasAmt) {
    const l = lines[i];
    let best = null, bd = Infinity;
    for (const j of [i - 1, i + 1]) {
      const o = lines[j];
      if (!o || o.page !== l.page) continue;
      const d = Math.abs(o.y - l.y);
      if (d > 1.5 * Math.max(l.h, o.h) || d >= bd || hasAmt(o)) continue;
      const n = numIn(o, sc.bal);
      if (n) { best = n; bd = d; }
    }
    return best;
  }
  function points(lines, sc) {
    const pts = [];
    const hasAmt = o => [sc.D, sc.C, sc.A].some(c => c != null && numIn(o, c));
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let s, u = false;
      if (sc.mode === 'dc') {
        const d = numIn(l, sc.D), c = numIn(l, sc.C);
        if (!d && !c) continue;
        s = (c ? c.value : 0) - (d ? d.value : 0);
      } else {
        const a = numIn(l, sc.A);
        if (!a) continue;
        if (sc.mode === 'drcr') {
          const x = cell(l, sc.X).find(t => t.k === 'drcr');
          if (x) s = x.sign * a.value; else { s = a.value; u = true; }
        } else if (sc.balTxn) {
          const g = balSign(l, sc.bal);
          if (g) s = g * a.value; else { s = a.value; u = true; }
        } else if (sc.mode === 'signed') s = sval(a);
        else { s = a.value; u = true; }
      }
      const b = sc.bal != null ? numIn(l, sc.bal) || nearBalance(lines, i, sc, hasAmt) : null;
      pts.push({ s, u, b: b ? (sc.balTxn ? b.value : sval(b)) : null });
    }
    return pts;
  }
  function passes(pts) {
    let prev = null, acc = 0, accU = false, n = 0, pairs = 0, pass = 0;
    for (const p of pts) {
      acc += p.s; accU = accU || p.u; n++;
      if (p.b == null) continue;
      if (prev != null) {
        pairs++;
        const ok = accU ? n === 1 && Math.abs(Math.abs(p.b - prev) - Math.abs(acc)) < 0.01 : Math.abs(round(prev + acc) - p.b) < 0.01;
        if (ok) pass++;
      }
      prev = p.b; acc = 0; accU = false; n = 0;
    }
    return { pairs, pass };
  }
  function evaluate(lines, sc) {
    const pts = points(lines, sc);
    const f = passes(pts), r = passes(pts.slice().reverse());
    const best = r.pass > f.pass ? { ...r, order: 'reverse' } : { ...f, order: 'forward' };
    best.n = pts.length;
    return best;
  }

  // Roles for every column. manual: { colId: role } from a profile or the mapping screen (wins outright).
  function solveRoles(M, manual = {}) {
    const cols = M.cols;
    categorise(cols, M.lines);
    const lines = M.table.filter(l => !l.furniture);
    const roles = {};
    for (const c of cols) if (manual[c.id]) roles[c.id] = manual[c.id];
    const fixed = id => roles[id] != null;
    const nums = cols.filter(c => c.cat === 'num' && !fixed(c.id)).map(c => c.id);
    const drcrs = cols.filter(c => c.cat === 'drcr' && !fixed(c.id)).map(c => c.id);
    const hint = id => (cols[id] && cols[id].hint) || '';
    const manualMoney = Object.values(manual).some(r => MONEY.has(r));
    let best = null;
    const signedAny = id => lines.some(l => { const n = numIn(l, id); return n && n.sign !== 0; });
    const consider = sc => {
      const e = evaluate(lines, sc);
      // header agreement: money roles that match their column's header word
      const used = [['bal', 'balance'], ['D', 'debit'], ['C', 'credit'], ['A', 'amount'], ['X', 'drcr']].filter(([k]) => sc[k] != null);
      let agree = 0;
      for (const [k, role] of used) { const h = hint(sc[k]); if (h === role || (role === 'amount' && (h === 'debit' || h === 'credit'))) agree++; else if (h && MONEY.has(h)) agree -= 0.5; }
      const cand = { sc, ...e, agree, fixedSign: sc.mode !== 'unsigned' || !!sc.balTxn, unassigned: nums.length - used.filter(([k]) => k !== 'X').length };
      if (!best || better(cand, best)) best = cand;
    };
    const better = (a, b) => a.pass !== b.pass ? a.pass > b.pass
      : a.fixedSign !== b.fixedSign ? a.fixedSign
        : a.agree !== b.agree ? a.agree > b.agree
          : a.unassigned !== b.unassigned ? a.unassigned < b.unassigned : false;
    if (manualMoney) {
      const find = r => { const k = Object.keys(roles).find(id => roles[id] === r); return k == null ? null : +k; };
      const sc = { bal: find('balance') };
      if (find('debit') != null || find('credit') != null) Object.assign(sc, { mode: 'dc', D: find('debit'), C: find('credit') });
      else { const A = find('amount'), X = find('drcr'); Object.assign(sc, { A, X, mode: X != null ? 'drcr' : signedAny(A) ? 'signed' : 'unsigned' }); }
      // the money columns chosen by hand, the balance not: still found by the equation among the other numbers
      if (sc.bal == null) for (const bal of nums) consider({ ...sc, bal });
      consider(sc);
    } else {
      for (const bal of nums) {
        const rest = nums.filter(x => x !== bal);
        for (const D of rest) for (const C of rest) if (D !== C) consider({ bal, mode: 'dc', D, C });
        // (the balance's Dr/Cr word as the transaction's: only when most balances carry one, the amounts none,
        // and there is no Dr/Cr column)
        const withSfx = lines.filter(l => numIn(l, bal)).map(l => balSign(l, bal) !== 0);
        const sfx = withSfx.length >= 3 && withSfx.filter(Boolean).length >= withSfx.length * 0.8 && !drcrs.length;
        for (const A of rest) {
          for (const X of drcrs) consider({ bal, mode: 'drcr', A, X });
          consider({ bal, mode: signedAny(A) ? 'signed' : 'unsigned', A });
          if (sfx && !signedAny(A)) consider({ bal, mode: 'unsigned', A, balTxn: true });
        }
      }
    }
    let verified = !!(best && best.pass > 0);
    if (!verified && !manualMoney) {
      // No balance column (or nothing balances): roles from the header words, else from the values.
      best = null;
      const byHint = r => nums.find(id => hint(id) === r);
      const bal = byHint('balance');
      const money = nums.filter(id => id !== bal && Y.share(cols[id], 'amount') >= 0.5);
      let sc;
      if (byHint('debit') != null || byHint('credit') != null) sc = { mode: 'dc', D: byHint('debit'), C: byHint('credit') };
      else if (money.length >= 2) sc = { mode: 'dc', D: money[0], C: money[1], guessed: true };
      else if (money.length === 1 || byHint('amount') != null) { const A = byHint('amount') != null ? byHint('amount') : money[0]; sc = drcrs.length ? { mode: 'drcr', A, X: drcrs[0] } : { mode: signedAny(A) ? 'signed' : 'unsigned', A }; if (sc.mode === 'unsigned') sc.guessed = true; }
      if (sc) { sc.bal = bal; consider(sc); }
    }
    const sc = best ? best.sc : {};
    if (sc.bal != null && !fixed(sc.bal)) roles[sc.bal] = 'balance';
    if (sc.mode === 'dc') { if (sc.D != null) roles[sc.D] = roles[sc.D] || 'debit'; if (sc.C != null) roles[sc.C] = roles[sc.C] || 'credit'; }
    else if (sc.A != null) { roles[sc.A] = roles[sc.A] || 'amount'; if (sc.X != null) roles[sc.X] = roles[sc.X] || 'drcr'; }
    // the other columns
    const free = cols.filter(c => roles[c.id] == null);
    const dates = free.filter(c => c.cat === 'date');
    if (dates.length) {
      const hasDate = Object.values(roles).includes('date');
      const pick = dates.find(c => c.hint === 'date') || (dates.length > 1 && dates.some(c => c.hint === 'valueDate') ? dates.find(c => c.hint !== 'valueDate') : null) || postingDate(dates) || dates.slice().sort((a, b) => (b.profile.date || 0) - (a.profile.date || 0) || a.x0 - b.x0)[0];
      for (const c of dates) roles[c.id] = !hasDate && c === pick ? 'date' : c.hint === 'valueDate' || !Object.values(roles).includes('valueDate') ? 'valueDate' : 'ignore';
    }
    for (const c of free.filter(c => c.cat === 'serial')) roles[c.id] = c.hint && !MONEY.has(c.hint) && c.hint !== 'date' ? (c.hint === 'ignore' ? 'serial' : c.hint) : 'serial';
    const texts = free.filter(c => c.cat === 'text');
    const chars = c => lines.reduce((n, l) => n + textIn(l, c.id).length, 0);
    if (!Object.values(roles).includes('narration') && texts.length) {
      const hinted = texts.filter(c => c.hint === 'narration');
      const pick = (hinted.length ? hinted : texts).slice().sort((a, b) => chars(b) - chars(a))[0];
      roles[pick.id] = 'narration';
    }
    for (const c of texts) {
      if (roles[c.id]) continue;
      if (c.hint === 'ref' || c.hint === 'txnId') roles[c.id] = Object.values(roles).includes(c.hint) ? 'ignore' : c.hint;
      else if (!c.hint && Y.share(c, 'id', 'int') >= 0.5 && !Object.values(roles).includes('ref')) roles[c.id] = 'ref';
      else roles[c.id] = 'ignore';
    }
    for (const c of cols) {
      if (roles[c.id]) continue;
      // unused numbers: a cheque or reference number when the header says so or it has no decimals
      if (c.cat === 'num') roles[c.id] = (c.hint === 'ref' || c.hint === 'txnId' || c.hint === 'serial') && !Object.values(roles).includes(c.hint) ? c.hint : Y.share(c, 'int') >= 0.5 && !c.hint && !Object.values(roles).includes('ref') ? 'ref' : 'ignore';
      else roles[c.id] = 'ignore';
    }
    return { roles, scheme: sc, verified, dateGuess: postingDate.guess && !hasHintedDate(dates), fit: best ? { pass: best.pass, pairs: best.pairs, order: best.order } : null };
    function hasHintedDate(ds) { return ds.some(c => c.hint === 'date' || c.hint === 'valueDate') || Object.values(manual).includes('date'); }
    // Two date columns and no header to name them: the posting date is the one the statement is sorted by; when
    // both are sorted, the earlier one (a value date is the same day or later). Neither: a guess, for review.
    function postingDate(ds) {
      postingDate.guess = false;
      if (ds.length < 2 || hasHintedDate(ds)) return null;
      const main = ds.slice().sort((a, b) => (b.profile.date || 0) - (a.profile.date || 0)).slice(0, 2);
      // each column's dates in reading order (a date may sit on a line of its own above or below the amounts)
      const seq = c => M.lines.filter(l => !l.furniture).flatMap(l => l.tokens.filter(x => x.col === c.id && x.k === 'date').map(x => K.resolveDate(x.d, M.dateOrder))).filter(Boolean);
      const s0 = seq(main[0]), s1 = seq(main[1]);
      if (s0.length !== s1.length) return null;
      const both = s0.map((d, i) => [d, s1[i]]);
      if (!both.some(p => p[0] !== p[1])) return null;
      const breaks = j => { let up = 0, down = 0; for (let i = 1; i < both.length; i++) { if (both[i][j] > both[i - 1][j]) up++; else if (both[i][j] < both[i - 1][j]) down++; } return Math.min(up, down); };
      const b0 = breaks(0), b1 = breaks(1);
      if (b0 !== b1) return b0 < b1 ? main[0] : main[1];
      const early0 = both.every(p => p[0] <= p[1]), early1 = both.every(p => p[1] <= p[0]);
      if (early0 !== early1) return early0 ? main[0] : main[1];
      postingDate.guess = true;
      return null;
    }
  }

  // ---------- Stage G: regions, anchors, bands ----------
  const colOf = (roles, r) => { for (const k of Object.keys(roles)) if (roles[k] === r) return +k; return null; };

  function lineKind(l, ctx) {
    const { R, headerSig } = ctx;
    const money = R.debit != null || R.credit != null || R.amount != null;
    const hasAmt = money && [R.debit, R.credit, R.amount].some(c => numIn(l, c));
    const hasBal = R.balance != null && !!numIn(l, R.balance);
    const hasDate = cell(l, R.date).some(t => t.k === 'date');
    const text = l.text;
    if (headerSig && l.sig === headerSig) return 'hard';
    if (!hasDate && (OPENING.test(text) || CLOSING.test(text)) && (hasBal || hasAmt || l.tokens.some(t => t.k === 'amount'))) return OPENING.test(text) ? 'opening' : 'closing';
    if (hasDate && !hasAmt && hasBal && OPENING.test(text)) return 'opening';
    if (!hasDate && TOTAL.test(text) && (hasAmt || l.tokens.some(t => t.k === 'amount'))) return 'total';
    // a line that is only such a word ("Total", "Closing Balance") ends the rows above it, numbers or not
    if (!hasAmt && SPECIAL_ONLY.has(text.toLowerCase().replace(/[^a-z\/ ]+/g, ' ').replace(/\s+/g, ' ').trim())) return 'hard';
    if (hasAmt) return 'anchor';
    if (!hasBal && (FOOTER.test(text) || PAGE_NO.test(text))) return 'hard';
    if (hasBal && !hasDate) return 'balanceOnly';
    if (hasBal && hasDate) return 'datedBalance';
    return 'free';
  }

  // The lines of each page that rows can own: the table lines, extended up and down over lines that only hold
  // text in the narration/ref columns (a centred or bottom-aligned block reaching past its first/last row).
  function regions(M, ctx) {
    const inTable = new Set(M.table);
    const textRoles = new Set(['narration', 'ref', 'txnId', 'valueDate', 'ignore', 'serial']);
    const out = [];
    for (const p of M.pages) {
      const ls = p.lines;
      const idx = ls.map((l, i) => (inTable.has(l) ? i : -1)).filter(i => i >= 0);
      if (!idx.length) { out.push({ page: p.page, lines: [] }); continue; }
      let a = idx[0], b = idx[idx.length - 1];
      const ok = l => !l.furniture && l.tokens.length && (ctx.kinds && ctx.kinds.get(l) === 'anchor' ? true : l.tokens.every(t => t.col >= 0 && ((textRoles.has(ctx.roles[t.col] || 'ignore') && ctx.roles[t.col] !== 'ignore') || (ctx.roles[t.col] === 'date' && (t.k === 'time' || t.k === 'date' || t.k === 'datePart' || (t.k === 'int' && t.year)))))) && (!ctx.headerSig || l.sig !== ctx.headerSig) && !(ctx.header && ctx.header.lines.includes(l));
      // (or a balance printed half a line from the anchor next to it)
      const hugs = (l, o) => ctx.kinds && ctx.kinds.get(o) === 'anchor' && (ctx.kinds.get(l) === 'balanceOnly' || ctx.kinds.get(l) === 'datedBalance') && Math.abs(l.y - o.y) <= 1.5 * Math.max(l.h, o.h) && !l.furniture;
      for (let n = 0; n < 6 && a > 0 && (ok(ls[a - 1]) || hugs(ls[a - 1], ls[a])) && ls[a - 1].y - ls[a].y <= 2.6 * Math.max(ls[a].h, ls[a - 1].h); n++) a--;
      // (below the last row a little further: a label row's detail line sits two lines down)
      for (let n = 0; n < 6 && b < ls.length - 1 && (ok(ls[b + 1]) || hugs(ls[b + 1], ls[b])) && ls[b].y - ls[b + 1].y <= 3.2 * Math.max(ls[b].h, ls[b + 1].h); n++) b++;
      out.push({ page: p.page, all: ls, lines: ls.slice(a, b + 1).filter(l => !l.furniture && !(ctx.header && ctx.header.lines.includes(l))) });
    }
    return out;
  }

  // Which anchor owns each free line, for one band strategy. Returns Map(line → anchor line) and orphan lines.
  function ownership(regs, kinds, strategy, hug) {
    hug = hug || new Map();
    const own = new Map(), orphans = [];
    let splits = 0, unclear = 0;
    const pageAnchors = regs.map(r => r.lines.filter(l => kinds.get(l) === 'anchor'));
    const prevAnchor = pi => { for (let q = pi - 1; q >= 0; q--) if (pageAnchors[q].length) return pageAnchors[q][pageAnchors[q].length - 1]; return null; };
    const nextAnchor = pi => { for (let q = pi + 1; q < regs.length; q++) if (pageAnchors[q].length) return pageAnchors[q][0]; return null; };
    const give = (l, a) => { if (a) own.set(l, a); else orphans.push(l); };
    regs.forEach((reg, pi) => {
      // (a total line between rows does not end the table: a printed page's total, then the next printed page's
      // letterhead and header, then the rest of the last row's narration)
      const ls = reg.lines.filter(l => kinds.get(l) !== 'total');
      let i = 0;
      let reach = 0; // how far the current anchor's block reaches above it (centred)
      while (i < ls.length) {
        if (kinds.get(ls[i]) !== 'free') { i++; continue; }
        const s = i;
        while (i < ls.length && kinds.get(ls[i]) === 'free') i++;
        let run = ls.slice(s, i);
        const above = s > 0 ? ls[s - 1] : null, below = i < ls.length ? ls[i] : null;
        let A = above && kinds.get(above) === 'anchor' ? above : null;
        let B = below && kinds.get(below) === 'anchor' ? below : null;
        // lines hugging A or B are theirs; the rest of the run is split from the edges of those pairs
        let lead = 0, tail = run.length;
        while (A && lead < run.length && hug.get(run[lead]) === A) give(run[lead++], A);
        while (B && tail > lead && hug.get(run[tail - 1]) === B) give(run[--tail], B);
        const hasTail = tail < run.length;
        const Ay = lead ? run[lead - 1].y : A && A.y, By = hasTail ? run[tail].y : B && B.y;
        run = run.slice(lead, tail);
        // (the row's block then reaches above that edge by at least the anchor itself: a centred row's middle is
        // the hugging line, not the anchor)
        if (A && lead) { reach += A.y - Ay; A = { y: Ay, h: A.h, page: A.page, real: A }; }
        if (B && hasTail) B = { y: By, h: B.h, page: B.page, real: B };
        const realOf = a => (a && a.real) || a;
        if (A && B) {
          let k; // run[0..k) → A
          if (strategy === 'top') k = run.length;
          else if (strategy === 'bottom') k = 0;
          else if (strategy === 'gap') { k = gapSplit(A, run, B); splits++; if (!gapSplit.clear) unclear++; }
          else k = centredSplit(A, run, B, reach);
          run.forEach((l, j) => give(l, realOf(j < k ? A : B)));
          reach = k < run.length ? run[k].y - B.y : 0;
        } else if (A) {
          // after the last anchor of the page (or before a hard line)
          if (strategy === 'bottom') { const nx = !below ? nextAnchor(pi) : null; run.forEach(l => give(l, nx)); }
          else run.forEach(l => give(l, realOf(A)));
        } else if (B) {
          if (strategy === 'top') { const pv = !above ? prevAnchor(pi) : null; run.forEach(l => give(l, pv)); }
          else run.forEach(l => give(l, realOf(B)));
          reach = run.length ? run[0].y - B.y : 0;
        } else run.forEach(l => give(l, null));
        if (B) continue;
      }
    });
    // lines too far from their anchor on the same page are nobody's (furniture, a header or a total in between
    // does not count: the table goes on past them)
    const regOf = new Map(regs.map(r => [r.page, r]));
    const gapOf = (l, a) => {
      const r = regOf.get(l.page);
      if (!r || !r.all) return Math.abs(l.y - a.y);
      const inReg = new Set(r.lines.filter(x => kinds.get(x) !== 'total'));
      let i = r.all.indexOf(l), j = r.all.indexOf(a);
      if (i > j) [i, j] = [j, i];
      // the span between them, less the lines that are not the table's
      let d = Math.abs(l.y - a.y);
      for (let k = i + 1; k < j; k++) if (!inReg.has(r.all[k])) d -= Math.min(d, Math.abs(r.all[k - 1].y - r.all[k].y));
      return d;
    };
    for (const [l, a] of own) if (l.page === a.page && Math.abs(l.y - a.y) > 8 * Math.max(l.h, a.h) && gapOf(l, a) > 8 * Math.max(l.h, a.h)) { own.delete(l); orphans.push(l); }
    return { own, orphans, splits, unclear };
  }
  // Split at a gap clearly wider than the others (the space between two rows); else the nearer anchor.
  function gapSplit(A, run, B) {
    const ys = [A.y, ...run.map(l => l.y), B.y];
    const gaps = ys.slice(1).map((y, j) => ys[j] - y);
    const order = gaps.map((g, j) => [g, j]).sort((a, b) => b[0] - a[0]);
    const h = Math.max(1, ...run.map(l => l.h));
    gapSplit.clear = gaps.length > 1 && order[0][0] >= order[1][0] * 1.2 && order[0][0] - order[1][0] >= h * 0.25;
    if (gapSplit.clear) return order[0][1];
    let k = 0;
    while (k < run.length && A.y - run[k].y <= run[k].y - B.y) k++;
    return k;
  }
  // Centred: a clear row gap, else keep A's block as far below its date as it reaches above it.
  function centredSplit(A, run, B, reach) {
    const ys = [A.y, ...run.map(l => l.y), B.y];
    const gaps = ys.slice(1).map((y, j) => ys[j] - y);
    const order = gaps.map((g, j) => [g, j]).sort((a, b) => b[0] - a[0]);
    const h = Math.max(1, ...run.map(l => l.h));
    if (gaps.length > 1 && order[0][0] >= order[1][0] * 1.2 && order[0][0] - order[1][0] >= h * 0.25) return order[0][1];
    let best = 0, cost = Infinity;
    for (let k = 0; k <= run.length; k++) {
      const below = k ? A.y - run[k - 1].y : 0;
      const near = run.reduce((m, l, j) => m + ((j < k) !== (A.y - l.y <= l.y - B.y) ? 1 : 0), 0);
      const c = Math.abs(below - reach) + near * 1e-3;
      if (c < cost - 1e-9) { cost = c; best = k; }
    }
    return best;
  }

  // ---------- the narration joiner (decided once per document) ----------
  // A wrapped narration is joined without a space when the wrap cuts words (fixed-width text, or the document's
  // own words show the two halves as one word elsewhere: "U" + "PI" where "UPI" is common) and with a space when it
  // breaks between words (both halves are words of their own elsewhere: "HDFC" + "BANK"). A tie: left-aligned
  // pieces are cut text (no space), ragged or centred ones word-wrapped (space).
  function decideJoiner(pieceLists) {
    const pairs = [];
    const all = [];
    // a wrap is the next line; a piece after a blank line (a "Chq:" line under the narration) starts a new paragraph
    const wrapped = (a, b) => a.y == null || a.page !== b.page || Math.abs(a.y - b.y) <= 1.6 * Math.max(a.h || 8, b.h || 8);
    pieceLists.forEach(list => { list.forEach((p, j) => { all.push({ p, end: j < list.length - 1, start: j > 0 }); if (j && wrapped(list[j - 1], p)) pairs.push([list[j - 1], p]); }); });
    const W = new Map();
    for (const { p, end, start } of all) {
      const ws = p.text.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
      ws.forEach((w, j) => {
        if (w.length < 2) return;
        if (j === ws.length - 1 && end && /[A-Za-z0-9]$/.test(p.text)) return;
        if (j === 0 && start && /^[A-Za-z0-9]/.test(p.text)) return;
        W.set(w, (W.get(w) || 0) + 1);
      });
    }
    let cut = 0, word = 0;
    const lens = [];
    for (const [a, b] of pairs) {
      lens.push(a.text.length);
      if (!/[A-Za-z0-9]$/.test(a.text) || !/^[A-Za-z0-9]/.test(b.text)) continue;
      const x = a.text.toUpperCase().match(/[A-Z0-9]+$/)[0], y = b.text.toUpperCase().match(/^[A-Z0-9]+/)[0];
      if (/^\d+$/.test(x) && /^\d+$/.test(y)) continue;
      const joined = W.get(x + y) || 0, split = Math.min(W.get(x) || 0, W.get(y) || 0);
      if (joined > split) cut++; else if (split > joined) word++;
    }
    // a word wrap never leaves room for the next word: a next word that would have fitted on the line means the
    // text was cut (no space); a short line whose next word would not have fitted is a word wrap
    const fitVotes = () => {
      const full = Math.max(...pieceLists.flat().map(p => p.x1 - p.x0));
      let fit = 0, nofit = 0;
      for (const [a, b] of pairs) {
        const w = b.text.match(/^\S+/), cw = (b.x1 - b.x0) / Math.max(1, b.text.length);
        if (!w || a.page !== b.page) continue;
        if ((a.x1 - a.x0) + cw * (1 + w[0].length) <= full * 0.99) fit++;
        else if (a.x1 - a.x0 < 0.9 * full) nofit++;
      }
      return { fit, nofit };
    };
    // in a spreadsheet the lengths in characters are exact: they decide before the words do (narrations may spell
    // one name both ways, "AXISBANK" and "AXIS BANK")
    const cells = pairs.length && pairs.every(([a]) => a.cell);
    // fixed width: different texts cut at exactly the same length (one less where the cut fell on a space that was
    // dropped); lengths only close to each other are word wraps of similar words
    const freq = new Map();
    for (const n of lens) freq.set(n, (freq.get(n) || 0) + 1);
    const mode = [...freq].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const atMode = mode ? lens.filter(n => n === mode[0] || n === mode[0] - 1).length : 0;
    const distinct = new Set(pairs.map(([a]) => a.text)).size;
    // (with only three or four equal lengths, a coincidence is possible: then the line after a cut must not be
    // longer than it, as a cut line is the longest)
    const longer = mode ? pairs.filter(([, b]) => b.text.length > mode[0] + 1).length : 0;
    if (mode && mode[1] >= 3 && atMode >= lens.length * 0.8 && distinct >= 3 && (mode[1] >= 5 || longer <= lens.length * 0.1)) return { joiner: 'none', why: 'fixed-width' };
    if (cells) {
      const v = fitVotes();
      if (v.nofit - v.fit >= 2) return { joiner: 'space', why: `cells wrapped before words that did not fit (${v.nofit}:${v.fit})` };
      if (v.fit - v.nofit >= 2) return { joiner: 'none', why: `cells: next words would have fitted (${v.fit}:${v.nofit})` };
    }
    if (cut > word) return { joiner: 'none', why: `cut words (${cut}:${word})` };
    if (word > cut) return { joiner: 'space', why: `word wrap (${word}:${cut})` };
    // no word evidence: text cut at a width fills its lines (the pieces before a break reach the column's full
    // width); word-wrapped text leaves ragged, shorter lines
    if (!pairs.length) return { joiner: 'none', why: 'no wraps' };
    const all2 = pieceLists.flat();
    const full = Math.max(...all2.map(p => p.x1 - p.x0));
    const filled = pairs.filter(([a]) => a.x1 - a.x0 >= 0.9 * full).length / pairs.length;
    const { fit, nofit } = fitVotes();
    // with fewer than three wraps between letters or digits this is a guess, and the reading says so
    const matters = pairs.filter(([a, b]) => /[A-Za-z0-9]$/.test(a.text) && /^[A-Za-z0-9]/.test(b.text)).length;
    const unsure = matters > 0 && (pairs.length < 3 || Math.abs(fit - nofit) < 2);
    if (fit > nofit) return { joiner: 'none', why: `next words would have fitted (${fit}:${nofit})`, unsure };
    if (nofit > fit) return { joiner: 'space', why: `wrapped before words that did not fit (${nofit}:${fit})`, unsure };
    return filled >= 0.8 ? { joiner: 'none', why: `lines filled (${Math.round(filled * 100)}%)`, unsure } : { joiner: 'space', why: `ragged lines (${Math.round(filled * 100)}% filled)`, unsure };
  }

  // A reference at the end of the narration goes to Ref: "Chq: 000123", "Cheque No: X", "Ref: X", "UTR: X".
  function chqToRef(r) {
    const m = r.narration.match(/\s*Chq\s*:?\s*(\d{4,})$/i) || r.narration.match(/\s*(?:Cheque\s*No\.?|Ref(?:\s*No\.?)?|UTR(?:\s*No\.?)?)\s*:\s*([A-Za-z0-9\-\/]+)$/i);
    if (m && !r.ref) { r.ref = m[1]; r.narration = r.narration.slice(0, m.index).trim(); }
  }

  // ---------- rows for one band strategy ----------
  function buildRows(M, ctx, strategy, owned) {
    const { R, kinds, regs, dateOrder } = ctx;
    const { own, orphans } = owned || ownership(regs, kinds, strategy, ctx.hug);
    const anchors = regs.flatMap(r => r.lines.filter(l => kinds.get(l) === 'anchor'));
    const byAnchor = new Map(anchors.map(a => [a, [a]]));
    for (const [l, a] of own) byAnchor.get(a).push(l);
    const order = new Map(M.lines.map((l, i) => [l, i]));
    const issues = [];
    const rows = [];
    let lostDates = 0;
    const dist = (a, l) => (a.page === l.page ? Math.abs(a.y - l.y) : 1e6);
    const one = (ls, a, col, test) => {
      // the value nearest the anchor; others with a different value are extra
      const found = [];
      for (const l of ls) for (const t of cell(l, col)) if (test(t)) found.push({ t, l, d: dist(a, l) });
      found.sort((x, y) => x.d - y.d);
      return found;
    };
    for (const a of anchors) {
      const ls = byAnchor.get(a).sort((x, y) => order.get(x) - order.get(y));
      const dates = one(ls, a, R.date, t => t.k === 'date');
      let date = dates.length ? K.resolveDate(dates[0].t.d, dateOrder) : null;
      const distinct = new Set(dates.map(x => x.t.text));
      if (distinct.size > 1) lostDates += distinct.size - 1;
      const vds = R.valueDate != null ? one(ls, a, R.valueDate, t => t.k === 'date') : [];
      const valueDate = vds.length ? K.resolveDate(vds[0].t.d, dateOrder) : null;
      let usedValueDate = false;
      if (!date && valueDate) { date = valueDate; usedValueDate = true; }
      const num = c => { if (c == null) return null; for (const l of [a, ...ls.filter(x => x !== a)]) { const n = numIn(l, c); if (n) return n; } return null; };
      const d = num(R.debit), c = num(R.credit), am = num(R.amount), b = num(R.balance);
      let debit = d ? d.value : 0, credit = c ? c.value : 0, unsigned = false;
      if (R.amount != null && am) {
        const x = R.drcr != null ? one(ls, a, R.drcr, t => t.k === 'drcr')[0] : null;
        const bs = ctx.balTxn ? [a, ...ls.filter(o => o !== a)].map(l => balSign(l, R.balance)).find(Boolean) || 0 : 0;
        const s = x ? x.t.sign : bs || am.sign;
        // signed figures: no minus is a deposit; otherwise an unsigned figure is decided by the balance
        if (s > 0 || (s === 0 && ctx.mode === 'signed')) credit = am.value; else if (s < 0) debit = am.value; else { debit = am.value; unsigned = true; }
      }
      const pieces = [];
      // (a spreadsheet cell is as wide as its column whatever it holds: there the text's length is its width)
      if (R.narration != null) for (const l of ls) { const ts = cell(l, R.narration); if (!ts.length) continue; const text = norm(ts.map(t => t.text).join(' ')); pieces.push(ts.every(t => t.src === 'cell') ? { text, x0: 0, x1: text.length * 5, y: l.y, h: l.h, page: l.page, cell: true } : { text, x0: ts[0].x0, x1: ts[ts.length - 1].x1, y: l.y, h: l.h, page: l.page }); }
      const refParts = R.ref != null ? ls.map(l => textIn(l, R.ref)).filter(Boolean) : [];
      const first = (role) => { if (R[role] == null) return ''; for (const l of ls) { const s = textIn(l, R[role]); if (s) return s; } return ''; };
      const row = {
        date, narration: '', ref: refParts.join(''), debit, credit, balance: b ? sval(b) : null, unsigned,
        page: a.page, _pieces: pieces, _anchor: a
      };
      if (valueDate) row.valueDate = valueDate;
      if (R.serial != null) row.serial = first('serial');
      if (R.txnId != null) row.txnId = first('txnId');
      if (usedValueDate) row._valueDate = true;
      if (!date) row._noDate = true;
      rows.push(row);
    }
    const checks = subtotals(rows, M.lines.filter(l => !l.furniture && kinds.get(l) === 'total'), R, order);
    // anchors without a date: totals (no balance) are not vouchers; others are lost rows
    const kept = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r._subtotal) continue;
      if (r._noDate && (r.balance == null || TOTAL.test(r._anchor.text))) continue;
      if (r._noDate) { issues.push({ kind: 'noDate', page: r.page }); r.date = kept.length ? kept[kept.length - 1].date : null; }
      if (r.date) kept.push(r);
    }
    // dates no row took: a row the reading lost
    const usedLines = new Set([...anchors, ...own.keys()]);
    for (const reg of regs) for (const l of reg.lines) {
      const k = kinds.get(l);
      if (usedLines.has(l) || k === 'opening' || k === 'closing' || k === 'total' || k === 'hard' || k === 'datedBalance') continue;
      if (cell(l, R.date).some(t => t.k === 'date')) lostDates++;
    }
    if (lostDates) issues.push({ kind: 'lostDates', n: lostDates });
    let orphanText = 0;
    for (const l of orphans) if (R.narration != null && cell(l, R.narration).length) orphanText++;
    for (const m of checks.mismatches) issues.push({ kind: 'subtotal', n: 0, page: m.page, rows: m.rows });
    return { rows: kept, issues, orphanText, anchors: anchors.length, checks };
  }

  // Subtotals and the grand total (Stage G.5). A line with no date whose withdrawal and deposit figures equal the
  // sums of the rows since the previous subtotal (or since its page began) is a subtotal; one equal to the sums of
  // every row so far is the grand total. Verified, they are no rows, and they check the rows they close. A total
  // by its label ("Page Total", data/words.json) whose figures match neither flags the rows in between. Without a
  // label the arithmetic alone decides; a label without matching sums is only a hint that something was lost.
  function subtotals(rows, totals, R, order) {
    const out = { subtotals: 0, grand: false, mismatches: [] };
    if (R.debit == null || R.credit == null) return out;
    const events = rows.map(r => ({ i: order.get(r._anchor), r }));
    for (const l of totals) events.push({ i: order.get(l), l });
    events.sort((a, b) => a.i - b.i);
    const near = (a, b) => Math.abs(a - b) < 0.005;
    let since = [], page = null, pageRows = [], all = [];
    const sum = (list, k) => round(list.reduce((s, r) => s + (r[k] || 0), 0));
    for (const e of events) {
      const line = e.l || e.r._anchor;
      if (line.page !== page) { page = line.page; pageRows = []; }
      const cand = e.l || (e.r._noDate ? e.r : null);
      if (!cand) { since.push(e.r); pageRows.push(e.r); all.push(e.r); continue; }
      const d = e.l ? numIn(e.l, R.debit) : null, c = e.l ? numIn(e.l, R.credit) : null;
      const dv = e.l ? (d ? d.value : null) : e.r.debit || null, cv = e.l ? (c ? c.value : null) : e.r.credit || null;
      const fits1 = list => list.length > 0 && (dv != null || cv != null) && (dv == null || near(dv, sum(list, 'debit'))) && (cv == null || near(cv, sum(list, 'credit')));
      // (with or without the rows that have no date: such a row may be a stray line, "Page No: 3" read as 3)
      const fits = list => fits1(list) || fits1(list.filter(r => !r._noDate));
      const labelled = TOTAL.test(line.text);
      if (fits(since) || fits(pageRows) || fits(all)) {
        const grand = !fits(since) && !fits(pageRows);
        line.subtotal = grand ? 'grand' : 'page';
        if (grand) out.grand = true; else out.subtotals++;
        if (e.r) e.r._subtotal = true;
        since = [];
        continue;
      }
      if (labelled && (dv != null || cv != null) && since.length) {
        for (const r of since) r._flag = 'subtotal';
        out.mismatches.push({ page: line.page, rows: since.length });
        since = [];
        continue;
      }
      if (e.r) { since.push(e.r); pageRows.push(e.r); all.push(e.r); }
    }
    return out;
  }

  // Label rows: some reports print a row as a short label on the dated line (the narration cut to the column)
  // and the whole narration on the line below it: "SWEEP" / "SWEEP TRANSFER TO [#]", "Repayment" / "Repayment
  // credit [#]". The row then owns the line its label echoes. Echoes counts the rows whose second line is
  // longer than the first and begins with its first word, or holds the whole first line; the reading with
  // clearly more echoes keeps label and detail together, whatever the line spacing suggests.
  function echoed(ps) {
    if (!ps || ps.length < 2) return false;
    const a = ps[0].text, b = ps[1].text, lo = b.toLowerCase(), w = (a.match(/^[A-Za-z]{3,}/) || [''])[0].toLowerCase();
    return b.length >= a.length && ((w && lo.startsWith(w)) || (a.length >= 2 && lo.startsWith(a.toLowerCase())) || (a.length >= 6 && b.includes(a)));
  }
  const echoes = rows => rows.filter(r => echoed(r._pieces)).length;
  // (a third of the rows at least, and three more than the other reading)
  const moreEchoes = (a, b) => a.echo >= a.nrows * 0.3 && a.echo - b.echo >= 3;
  // How many rows' narrations look whole, bank-agnostic (see docs §G tie-break).
  function narrationQuality(rows) {
    const lead = r => { const m = String(r.narration || '').match(/^[A-Za-z]{2,}/); return m ? m[0].toUpperCase() : ''; };
    const freq = {};
    for (const r of rows) { const w = lead(r); if (w) freq[w] = (freq[w] || 0) + 1; }
    const P = partyModule();
    let q = 0;
    for (const r of rows) {
      const n = String(r.narration || '');
      if (!n) continue;
      const w = lead(r);
      if (w && freq[w] >= 2) q++;
      if (/^(?:[\d\/:.\-]|[A-Za-z][\/\-:])/.test(n)) q--;
      // a narration starts with its payment channel; a channel code after a word is the next row's start
      if (w && CHAN.has(w)) q++;
      if (MIDCHAN.test(n) || GLUEDCHAN.test(n)) q--;
      if (P) {
        if (!PARTY_SEEN.has(n)) { const x = P.extractParty(n); PARTY_SEEN.set(n, !!(x && (x.ledger || x.party))); if (PARTY_SEEN.size > 20000) PARTY_SEEN.clear(); }
        if (PARTY_SEEN.get(n)) q++;
      }
    }
    return q;
  }
  const PARTY_SEEN = new Map();
  function partyModule() {
    if (typeof module === 'object' && module.exports) { try { return require('./party.js'); } catch (e) { return null; } }
    const g = typeof globalThis !== 'undefined' ? globalThis : this;
    return (g && g.STT && g.STT.party) || null;
  }

  // ---------- opening and closing ----------
  function balances(M, ctx, regs) {
    const { R, kinds } = ctx;
    let opening = null, closing = null, openingFrom = '';
    const amountOn = l => { const n = R.balance != null ? numIn(l, R.balance) : null; if (n) return sval(n); const t = l.tokens.filter(x => x.k === 'amount').pop(); return t ? sval(t.num) : null; };
    const regLines = regs.flatMap(r => r.lines);
    for (const l of regLines) {
      const k = kinds.get(l);
      if (k === 'opening' && opening == null) { opening = amountOn(l); openingFrom = 'table'; }
      if (k === 'closing') closing = amountOn(l);
    }
    // a balance with no amount before the first row / after the last row
    const anchorsAt = regLines.map((l, i) => (kinds.get(l) === 'anchor' ? i : -1)).filter(i => i >= 0);
    if (anchorsAt.length) {
      const firstA = anchorsAt[0], lastA = anchorsAt[anchorsAt.length - 1];
      const pre = regLines.slice(0, firstA).filter(l => kinds.get(l) === 'balanceOnly' || kinds.get(l) === 'datedBalance');
      const post = regLines.slice(lastA + 1).filter(l => kinds.get(l) === 'balanceOnly');
      const rev = ctx.order === 'reverse';
      if (pre.length) { const v = sval(numIn(pre[pre.length - 1], R.balance)); if (rev) { if (closing == null) closing = v; } else if (opening == null) { opening = v; openingFrom = 'table'; } }
      if (post.length) { const v = sval(numIn(post[0], R.balance)); if (rev) { if (opening == null) { opening = v; openingFrom = 'table'; } } else if (closing == null) closing = v; }
    }
    // the statement summary outside the table: "Opening Balance : 1,234.00", or a label line with the numbers below
    const inReg = new Set(regLines);
    const outside = M.lines.filter(l => !inReg.has(l));
    for (let i = 0; i < outside.length; i++) {
      const l = outside[i];
      const amts = l.tokens.filter(t => t.k === 'amount');
      // several labelled amounts on one line ("Opening Balance : 1,000.00   Closing Balance : 2,000.00"): each
      // label takes the first amount to its right
      // amounts written inside a label token ("Opening Balance : 2,601.74")
      // (a dash right before the digits, or before the currency, is a minus: "Opening Balance -632.63" and
      // "Opening Balance -Rs. 632.63" are overdrafts)
      const inText = re => { const m = l.text.match(new RegExp(re.source + '\\s*(?::|-(?!\\d|INR|Rs|₹))?\\s*(-?(?:(?:INR|Rs\\.?|₹)\\s*)?-?\\(?[\\d,]+\\.\\d{1,2}\\)?(?:\\s*(?:Cr|Dr)\\b)?)', 'i')); const n = m && K.amountOf(m[1]); return n ? sval(n) : null; };
      if (opening == null && OPENING.test(l.text)) { const v = inText(OPENING); if (v != null) { opening = v; openingFrom = 'summary'; } }
      if (closing == null && CLOSING.test(l.text)) { const v = inText(CLOSING); if (v != null) closing = v; }
      const after = re => { const lab = l.tokens.find(t => re.test(' ' + t.text + ' ')); if (!lab) return null; const a = amts.filter(t => t.x0 >= lab.x0).sort((x, y) => x.x0 - y.x0)[0]; return a && !re.test(' ' + a.text + ' ') ? a : (lab.k === 'amount' ? null : a); };
      if (opening == null && OPENING.test(l.text)) {
        if (amts.length === 1) { opening = sval(amts[0].num); openingFrom = 'summary'; }
        else if (amts.length > 1) {
          const ta = after(OPENING), tb = CLOSING.test(l.text) ? after(CLOSING) : null;
          if (ta && ta !== tb) { opening = sval(ta.num); openingFrom = 'summary'; }
          if (tb && ta !== tb && closing == null) closing = sval(tb.num);
        }
        else if (!amts.length && outside[i + 1]) {
          const nx = outside[i + 1].tokens.filter(t => t.k === 'amount');
          if (nx.length >= 2) { opening = sval(nx[0].num); openingFrom = 'summary'; if (CLOSING.test(l.text) && closing == null) closing = sval(nx[nx.length - 1].num); }
        }
      }
      if (closing == null && CLOSING.test(l.text) && !OPENING.test(l.text) && amts.length === 1) closing = sval(amts[0].num);
    }
    return { opening, closing, openingFrom };
  }

  // ---------- one reading ----------
  // opts: { roles: {colId: role}, strategy, joiner: 'none'|'space', dateOrder, headerLine, swap, tokens }
  function read(pages, opts = {}) {
    const toks = opts.tokens ? pages : pages.map((items, i) => (opts.ocr ? K.fromOcrItems(items, i + 1) : K.fromItems(items, i + 1)));
    const M = analyseOf(toks, opts);
    return readModel(M, opts);
  }
  function readModel(M, opts = {}) {
    // (a reading before this one may have taken the balances' Dr/Cr words as the transactions': undone)
    for (const l of M.lines) for (const t of l.tokens) if (t.txnSign != null) { t.num = Object.assign({}, t.num, { sign: t.txnSign }); delete t.txnSign; }
    const S = T('F roles', () => solveRoles(M, opts.roles || {}));
    const R = {};
    for (const r of ROLES) R[r] = colOf(S.roles, r);
    // the balance's Dr/Cr words are the transactions': the balance itself is unsigned
    if (S.scheme && S.scheme.balTxn && R.balance != null) for (const l of M.lines) for (const t of cell(l, R.balance)) {
      if (t.k !== 'amount' || !(t.txnSign != null || SFX.test(t.text))) continue;
      if (t.txnSign == null) t.txnSign = t.num.sign;
      t.num = Object.assign({}, t.num, { sign: 0 });
    }
    const ctx = { R, mode: S.scheme && S.scheme.mode, balTxn: !!(S.scheme && S.scheme.balTxn), roles: S.roles, header: M.header, headerSig: M.header ? M.header.sig : null, dateOrder: M.dateOrder, order: S.fit && S.fit.order };
    const kinds = new Map();
    for (const l of M.lines) kinds.set(l, lineKind(l, ctx));
    ctx.kinds = kinds;
    const regs = regions(M, ctx);
    ctx.regs = regs;
    ctx.hug = new Map(); // a balance line half a line from its anchor: part of that anchor's row in every strategy
    // a balance-only line hugging an anchor that has no balance of its own is part of that anchor's row
    if (R.balance != null) for (const reg of regs) reg.lines.forEach((l, i) => {
      if (kinds.get(l) !== 'anchor' || numIn(l, R.balance)) return;
      let best = null, bd = Infinity;
      for (const o of [reg.lines[i - 1], reg.lines[i + 1]]) {
        if (!o || (kinds.get(o) !== 'balanceOnly' && kinds.get(o) !== 'datedBalance')) continue;
        const d = Math.abs(o.y - l.y);
        if (d <= 1.5 * Math.max(l.h, o.h) && d < bd) { best = o; bd = d; }
      }
      if (best) { kinds.set(best, 'free'); ctx.hug.set(best, l); }
    });
    const regLines = new Set(regs.flatMap(r => r.lines));
    // statement details from outside the table
    const metaText = M.lines.filter(l => !regLines.has(l)).map(l => l.text).join('\n');
    const meta = T('H meta', () => MT.detectMeta(metaText, { tableLines: [...regLines].map(l => l.text) }));
    // a foreign currency: most of the table's amounts carry the same code or symbol ("USD 1,234.00")
    if (!meta.currency) {
      const am = [...regLines].flatMap(l => l.tokens.filter(t => t.k === 'amount' && t.num));
      const by = new Map();
      for (const t of am) if (t.num.cur) by.set(t.num.cur, (by.get(t.num.cur) || 0) + 1);
      const top = [...by].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] >= am.length * 0.5) meta.currency = top[0];
    }
    const bal = balances(M, ctx, regs);
    // a spreadsheet carries a long narration on to the rows below its row (it has no page to centre a row on):
    // its rows start at the date ("top") unless Adjust reading says otherwise, and title cells above the first row
    // belong to no row
    const sheet = M.lines.length && M.lines.every(l => l.tokens.every(t => t.src === 'cell'));
    const strategies = opts.strategy && opts.strategy !== 'auto' ? [opts.strategy] : sheet ? ['top'] : STRATEGIES;
    let best = null;
    const seen = new Set();
    T('G rows', () => { for (const strategy of strategies) {
      // strategies that give every line the same owner read the same rows: score each distinct one once
      const owned = ownership(regs, ctx.kinds, strategy, ctx.hug);
      const lineNo = new Map(M.lines.map((l, i) => [l, i]));
      const key = [...owned.own].map(([l, a]) => lineNo.get(l) + ':' + lineNo.get(a)).sort().join() + '|' + owned.orphans.map(l => lineNo.get(l)).sort().join();
      if (seen.has(key)) continue;
      // splitting by gaps needs gaps: without a clear one between most rows it is a guess
      if (strategy === 'gap' && strategies.length > 1 && owned.unclear > owned.splits * 0.1) continue;
      seen.add(key);
      const b = buildRows(M, ctx, strategy, owned);
      const cand = { strategy, ...b };
      // joiner, once per document (the same decision for every strategy's pieces)
      cand.join = opts.joiner && opts.joiner !== 'auto' ? { joiner: opts.joiner, why: 'chosen' } : decideJoiner(b.rows.map(r => r._pieces));
      let joiner = cand.join.joiner;
      const conv = meta.bank && CONV[meta.bank];
      if (!(opts.joiner && opts.joiner !== 'auto') && conv && conv.joiner && conv.joiner !== joiner) { cand.join = { joiner: conv.joiner, why: 'bank convention (' + cand.join.why + ')' }; joiner = conv.joiner; }
      const glue = joiner === 'space' ? ' ' : '';
      const rows = b.rows.map(r => {
        // (a label line and the whole narration under it are two parts, not one cut text: a space between them)
        const ps = r._pieces.map(p => p.text).filter(Boolean);
        const out = { ...r, narration: norm(echoed(r._pieces) ? ps[0] + ' ' + ps.slice(1).join(glue) : ps.join(glue)) };
        delete out._pieces; delete out._anchor; delete out._valueDate; delete out._subtotal;
        // (a row between two totals whose figures do not add up)
        if (out._flag) { out.flag = out._flag; delete out._flag; }
        chqToRef(out);
        return out;
      });
      let opening = bal.opening;
      const res = finalize(rows, opening, bal.closing, meta, { swap: opts.swap });
      // a summary-box opening that does not fit the first row is not the opening of this table
      if (bal.openingFrom === 'summary' && res.rows.length && res.rows[0].ok === false) {
        const again = finalize(rows.map(r => ({ ...r })), null, bal.closing, meta, { swap: opts.swap });
        if (again.score.ok > res.score.ok) Object.assign(res, again);
      }
      // a row whose date could not be read is a row that does not match
      let unread = 0;
      for (const r of res.rows) if (r._noDate) { r.ok = false; delete r._noDate; unread++; }
      if (unread) { const sc = res.score; sc.ok = res.rows.filter(r => r.ok).length; sc.unread = unread; sc.value = Math.round((sc.ok / sc.total) * 1000 + sc.total - sc.penalties); }
      cand.res = res;
      const oldest = b.rows.length && b.rows[0].date > b.rows[b.rows.length - 1].date ? b.rows[b.rows.length - 1] : b.rows[0];
      cand.unsignedFirst = opening == null && !!oldest && !!oldest.unsigned;
      const lost = b.issues.filter(x => x.kind === 'lostDates').reduce((s, x) => s + x.n, 0) + b.issues.filter(x => x.kind === 'noDate').length;
      cand.value = res.score.value - lost * 20 - b.orphanText - rows.filter(r => !r.narration).length;
      cand.echo = echoes(b.rows); cand.nrows = b.rows.length;
      if (!best || cand.value > best.value || (cand.value === best.value && moreEchoes(cand, best))) best = cand;
      else if (cand.value === best.value && !moreEchoes(best, cand) && (best.quality == null ? (best.quality = narrationQuality(best.res.rows)) : best.quality) < (cand.quality = narrationQuality(res.rows))) best = cand;
    } });
    const res = best.res;
    res.strategy = opts.strategy && opts.strategy !== 'auto' ? 'manual' : 'auto';
    res.layout = best.strategy;
    res.join = best.join.joiner;
    res.joinWhy = best.join.why;
    res.roles = S.roles;
    res.checks = best.checks;
    // too few rows for the equation between rows: a printed opening balance that every row agrees with verifies it
    res.verified = S.verified || (bal.opening != null && res.rows.length > 0 && res.rows.every(r => r.balance != null && r.ok));
    // no balance column: printed opening and closing balances check the totals and say which column is which
    // (each row is still unchecked, so the reading stays unverified)
    if (!res.verified && S.scheme && bal.opening != null && bal.closing != null && res.rows.length) {
      const fits = sign => Math.abs(bal.opening + sign * res.rows.reduce((t, r) => t + (r.credit || 0) - (r.debit || 0), 0) - bal.closing) < 0.005;
      if (fits(1)) { res.totalsMatch = true; S.scheme.guessed = false; }
      else if (S.scheme.mode === 'dc' && S.scheme.guessed && !opts._swapped && fits(-1)) {
        const roles = Object.assign({}, opts.roles, { [S.scheme.D]: 'credit', [S.scheme.C]: 'debit' });
        return readModel(M, { ...opts, roles, _swapped: true });
      }
    }
    res.issues = validate(res, best, R);
    if (!res.verified && S.scheme && S.scheme.guessed) res.issues.push({ kind: 'moneyGuess', n: 0 });
    if (S.dateGuess) res.issues.push({ kind: 'dateColumn', n: 0 });
    res.dateOrder = M.dateOrder;
    res.dateOrderAmbiguous = M.dateOrderAmbiguous;
    res.manualDateOrder = !!(opts.manualDateOrder || opts.dateOrder);
    res.model = M;
    // the lost rows count against the reading
    const lost = res.issues.reduce((s, x) => s + (x.n || 0), 0);
    if (lost) { res.score.total += lost; res.score.lost = lost; res.score.value = Math.round((res.score.ok / res.score.total) * 1000 + res.rows.length - res.score.penalties); }
    if (S.roles && Object.keys(M.cols).length && M.cols.some(c => c.hint && MONEY.has(c.hint) && S.roles[c.id] && MONEY.has(S.roles[c.id]) && c.hint !== S.roles[c.id] && !(S.roles[c.id] === 'amount'))) {
      if (!res.warnings.some(w => /swapped/.test(w))) res.warnings.push('Debit and credit columns were swapped to match the balances.');
    }
    accept(res);
    res.options = { roles: S.roles, strategy: best.strategy, joiner: res.join, dateOrder: M.dateOrder, headerLine: M.header ? M.header.sig : undefined };
    return res;
  }

  // Validation (Stage G.6): serials consecutive, dates in order, every anchor a row, no lost dates.
  function validate(res, best, R) {
    const out = best.issues.map(x => ({ ...x, n: x.kind === 'noDate' ? 0 : x.n }));
    if (best.join && best.join.unsure) out.push({ kind: 'joiner', n: 0 });
    // one unsigned amount column and no printed opening balance: the first row's sign cannot be known
    if (best.unsignedFirst) out.push({ kind: 'firstSign', n: 0 });
    if (R.serial != null) {
      const s = res.rows.map(r => parseInt(r.serial, 10));
      let bad = 0;
      // consecutive, either way round, within a page (numbering may restart on each page; continuing across pages
      // must still be consecutive unless it restarts at 1 or ends at 1 in a newest-first statement)
      for (let i = 1; i < s.length; i++) {
        if (Math.abs(s[i] - s[i - 1]) === 1) continue;
        if (res.rows[i].page !== res.rows[i - 1].page && (s[i] === 1 || s[i - 1] === 1)) continue;
        bad++;
      }
      if (bad) out.push({ kind: 'serials', n: 0, bad });
    }
    let down = 0;
    for (let i = 1; i < res.rows.length; i++) if (res.rows[i].date < res.rows[i - 1].date) down++;
    if (down) out.push({ kind: 'dateOrder', n: 0, bad: down });
    return out;
  }

  // Acceptance (Stage I): 100% and no validation problem → silent; 90%+ → review; else Adjust reading.
  function accept(res) {
    const sc = res.score;
    const clean = !res.issues.length;
    if (!res.rows.length) { res.accept = 'mapping'; res.confidence = 0; res.reason = res.reason || 'No transactions were found'; return res; }
    res.confidence = sc.total ? sc.ok / sc.total : 0;
    if (!res.verified) { res.accept = clean ? 'review' : 'mapping'; res.confidenceLabel = 'unverified'; res.reason = res.reason || 'No balance column to check the amounts against'; return res; }
    res.accept = sc.ok === sc.total && clean ? 'silent' : sc.ok >= sc.total * 0.9 ? 'review' : 'mapping';
    // day and month could be either way round: the user says which
    if (res.dateOrderAmbiguous && !res.manualDateOrder) { res.accept = 'mapping'; res.reason = res.reason || 'Day and month order is ambiguous'; }
    if (sc.ok < sc.total) res.reason = res.reason || "Balances don't add up";
    else if (!clean) res.reason = res.reason || describe(res.issues[0]);
    return res;
  }
  const describe = x => x.kind === 'lostDates' ? `${x.n} row(s) could not be told apart` : x.kind === 'noDate' ? 'A row has no date' : x.kind === 'serials' ? 'Serial numbers skip' : x.kind === 'dateOrder' ? 'Dates are out of order' : x.kind === 'firstSign' ? 'No opening balance: is the first amount a withdrawal or a deposit?' : x.kind === 'joiner' ? 'Too few wrapped narrations to tell how to join them' : x.kind === 'dateColumn' ? 'Two date columns and nothing says which is the transaction date' : x.kind === 'moneyGuess' ? 'No balance or header says which column is withdrawals and which deposits' : x.kind === 'subtotal' ? 'A printed total does not match the rows above it' : 'Check the reading';

  // ---------- the interface the page uses (profiles and the mapping screen) ----------
  // Reader options in the mapping screen's terms: { headerLine, columnTypes: { label | '#colId': type }, layout,
  // join, dateOrder, swap }. Types are the role names, with 'vdate' for the value date and 'other' for nothing.
  const TYPE_ROLE = { vdate: 'valueDate', other: 'ignore' };
  const ROLE_TYPE = { valueDate: 'vdate' };
  function toOpts(M, o = {}) {
    const out = {};
    if (o.layout && o.layout !== 'auto') out.strategy = o.layout;
    if (o.join && o.join !== 'auto') out.joiner = o.join;
    if (o.dateOrder && o.dateOrder !== 'auto') out.dateOrder = o.dateOrder;
    if (o.headerLine) out.headerLine = o.headerLine;
    if (o.swap) out.swap = true;
    if (o.columnTypes) {
      out.roles = {};
      for (const [k, v] of Object.entries(o.columnTypes)) {
        const c = /^#\d+$/.test(k) ? M.cols[+k.slice(1)] : M.cols.find(x => (x.label || '') === k);
        if (c) out.roles[c.id] = TYPE_ROLE[v] || v;
      }
    }
    if (o.roles) out.roles = Object.assign(out.roles || {}, o.roles);
    return out;
  }
  const colKey = c => c.label || '#' + c.id;
  // pages: pdf.js/OCR items per page, or (tokens: true) tokens per page already, as K.fromGrid makes for a sheet.
  // (cached per pages array: Adjust reading reads the same pages again for every change)
  const TOKENS = { plain: new WeakMap(), ocr: new WeakMap() };
  function tokensOf(pages, ocr, tokens) {
    if (tokens) return pages;
    const cache = ocr ? TOKENS.ocr : TOKENS.plain;
    if (cache.has(pages)) return cache.get(pages);
    const out = tokensFrom(pages, ocr);
    cache.set(pages, out);
    return out;
  }
  // The layout model (stages C–E) depends on the tokens and three options only: kept for the last few option sets
  // of each document, so Adjust reading's changes of join, layout, types or swap do not analyse it again.
  // (the later stages only read the model)
  const MODELS = new WeakMap();
  function analyseOf(toks, o = {}) {
    const key = JSON.stringify([o.headerLine || null, o.dateOrder || null, o.bounds || null]);
    let m = MODELS.get(toks);
    if (!m) { m = new Map(); MODELS.set(toks, m); }
    if (m.has(key)) return m.get(key);
    const M = Y.analyse(toks, { headerLine: o.headerLine, dateOrder: o.dateOrder, bounds: o.bounds });
    m.set(key, M);
    if (m.size > 6) m.delete(m.keys().next().value);
    return M;
  }
  const primeTokens = (pages, toks, ocr) => { (ocr ? TOKENS.ocr : TOKENS.plain).set(pages, toks); };
  function tokensFrom(pages, ocr) {
    return pages.map((p, i) => {
      const items = Array.isArray(p) ? p : p.items || (p.lines || []).flatMap(l => l.items);
      return ocr ? K.fromOcrItems(items, i + 1) : K.fromItems(items, i + 1);
    });
  }
  const RANK = { silent: 3, review: 2, mapping: 1 };
  // pages: items per page. profile: saved options (tried first, kept unless auto reads strictly better).
  // extra.options: the mapping screen's choices (always win). extra.ocr: the items are OCR words.
  function readStatement(pages, profile, extra = {}) {
    const toks = T('A tokens', () => tokensOf(pages, extra.ocr, extra.tokens));
    const one = (name, o) => {
      const M = analyseOf(toks, o);
      const opts = toOpts(M, o);
      opts.manualDateOrder = !!o.dateOrder;
      const res = readModel(M, opts);
      res.strategy = name;
      res.options = Object.assign({}, o, { layout: res.layout, join: o.join || 'auto' });
      return res;
    };
    if (extra.options) {
      const res = one('manual', extra.options);
      // the layout's fingerprint is the automatic reading's, so a saved profile is found again next time
      res.fingerprint = fingerprintOf(Object.keys(extra.options).some(k => k === 'headerLine' || k === 'bounds') ? analyseOf(toks, {}) : res.model, res.meta && res.meta.bank);
      return res;
    }
    const auto = one('auto', {});
    auto.fingerprint = fingerprintOf(auto.model, auto.meta && auto.meta.bank);
    // a list of saved profiles: the one saved for this layout, if any
    let used = profile, matched = null;
    if (Array.isArray(profile)) { matched = PR ? PR.match(profile, auto.fingerprint) : null; used = matched ? Object.assign({}, matched.options, { _name: matched.name, _builtin: !!matched.builtin }) : null; }
    let best = null;
    if (used) {
      const o = Object.assign({}, used); delete o._name; delete o._builtin;
      best = one('profile', o);
      best.fingerprint = auto.fingerprint;
      best.profile = { name: used._name || 'Saved reading', builtin: !!used._builtin };
    }
    // auto replaces the profile only when strictly better: accepted more readily, a higher score, or (equal
    // scores) narrations that look more whole
    const q = r => (r.quality != null ? r.quality : (r.quality = narrationQuality(r.rows)));
    // (a reading the balances check always beats one they cannot)
    const autoBetter = () => !!auto.verified !== !!best.verified ? !!auto.verified
      : RANK[auto.accept] !== RANK[best.accept] ? RANK[auto.accept] > RANK[best.accept]
        : auto.score.value !== best.score.value ? auto.score.value > best.score.value : q(auto) > q(best);
    if (!best || autoBetter()) {
      if (best) auto.profileBeaten = best.profile;
      best = auto;
    }
    // Stage H: a statement that names no bank (no IFSC, no name) takes the bank of the profile saved for its layout
    const pbank = matched && (matched.bank || (matched.fingerprint && matched.fingerprint.bank));
    if (pbank && best.meta && !best.meta.bank) { best.meta.bank = pbank; best.meta.bankFrom = 'profile'; }
    return best;
  }
  // The layout fingerprint of a model (Stage I): header text, column positions and the bank the reading found
  // (Stage H, from outside the table's rows).
  function fingerprintOf(M, bank) {
    return PR ? PR.fingerprint(M, bank || '') : null;
  }
  // About n lines as the reader sees them, for the mapping screen (see js/app/mapping.js).
  // The lines and columns of a reading, for the mapping screen (about n lines from just above the table).
  function previewOf(M, res, n = 40) {
    const all = M.lines.slice(0, 400);
    const hdr = M.header ? all.indexOf(M.header.lines.find(l => l.sig === M.header.sig) || M.header.lines[0]) : -1;
    const firstTable = all.indexOf(M.table[0]);
    // the same window whether or not a header was found (clicking a header line must not move the lines)
    const start = Math.max(0, (firstTable >= 0 ? firstTable : hdr >= 0 ? hdr : 0) - 8);
    const lines = all.slice(start, start + n).map(l => ({ page: l.page, y: l.y, h: l.h, sig: l.sig, text: l.text, header: M.header ? M.header.lines.includes(l) : false, items: l.tokens.map(t => ({ x0: t.x0, x1: t.x1, str: String(t.text) })) }));
    const width = Math.max(1, ...lines.flatMap(l => l.items.map(it => it.x1)));
    const cols = M.cols.map(c => ({ str: colKey(c), label: c.label || '', type: ROLE_TYPE[res.roles[c.id]] || res.roles[c.id] || 'ignore', x0: c.x0, x1: c.x1 }));
    // a monospace document (its tokens carry a character column) is drawn in a monospace font
    const toks = all.flatMap(l => l.tokens);
    const mono = toks.length > 0 && toks.filter(t => t.cc != null).length >= 0.8 * toks.length;
    return { lines, cols, headerIndex: hdr >= 0 && hdr >= start ? hdr - start : -1, width, mono };
  }
  function previewLines(pages, n = 40, opts = {}, extra = {}) {
    const M = analyseOf(tokensOf(pages, extra.ocr, extra.tokens), opts);
    return previewOf(M, readModel(M, toOpts(M, opts)), n);
  }
  // Adjust reading: one analysis and one reading give both the preview and the result.
  function adjust(pages, options, extra = {}, n = 40) {
    const res = readStatement(pages, null, Object.assign({}, extra, { options }));
    return { model: previewOf(res.model, res, n), res };
  }


  return { primeTokens, analyseOf, adjust, previewOf, readStatement, previewLines, fingerprintOf, toOpts, read, readModel, solveRoles, evaluate, passes, points, categorise, ownership, gapSplit, centredSplit, decideJoiner, chqToRef, narrationQuality, lineKind, regions, balances, accept, ROLES, STRATEGIES };
});
