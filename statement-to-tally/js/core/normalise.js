/* Dates, amounts and the balance check. Browser (window.STT.normalise) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.STT = root.STT || {}).normalise = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const pad = n => String(n).padStart(2, '0');
  const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const round = n => Math.round(n * 100) / 100;
  const money = n => (Math.round(n * 100) / 100).toFixed(2);
  const signed = b => (b.sign < 0 ? -b.value : b.value);
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

  // Day first unless order is 'mdy': 11/04/2026 is 11 April. A number is an Excel date serial; a Date is used as is.
  // Accepts dd/mm/yyyy, dd/mm/yy, dd-mm-yyyy, dd.mm.yyyy, d Mon yyyy, dd-Mon-yy(yy), yyyy-mm-dd, "Mon dd, yyyy",
  // with or without a trailing time. Two-digit years 00–79 are 20xx. Impossible dates give null.
  function parseDate(s, order) {
    if (s instanceof Date) return isNaN(s) ? null : `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`;
    if (typeof s === 'number') {
      if (!(s > 20000 && s < 80000)) return null;
      const d = new Date(Math.round((s - 25569) * 864e5));
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    s = norm(s).replace(/,/g, ' ').replace(/\s+/g, ' ');
    if (!s) return null;
    let m, d, mo, y;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2,4})\b/))) {
      if (order === 'mdy') { mo = +m[1]; d = +m[2]; } else { d = +m[1]; mo = +m[2]; }
      y = +m[3];
    }
    else if ((m = s.match(/^(\d{1,2})[-\/. ]?([A-Za-z]{3,9})[-\/. ,]*(\d{2,4})\b/))) { d = +m[1]; mo = MONTHS[m[2].slice(0, 4).toLowerCase()] || MONTHS[m[2].slice(0, 3).toLowerCase()]; y = +m[3]; }
    else if ((m = s.match(/^([A-Za-z]{3,9})[-\/. ](\d{1,2})[-\/. ,]+(\d{2,4})\b/))) { mo = MONTHS[m[1].slice(0, 3).toLowerCase()]; d = +m[2]; y = +m[3]; }
    else return null;
    if (y < 100) y += y < 80 ? 2000 : 1900;
    if (!mo || mo > 12 || !d || y < 1990 || y > 2100) return null;
    if (d > DAYS[mo - 1] || (mo === 2 && d === 29 && !leap(y))) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }

  // Returns {value, sign} or null ("-" and blank are null, which callers treat as 0).
  // sign: -1 for Dr / negative, +1 for Cr, 0 unknown. ₹/Rs/INR, Indian or Western grouping or none,
  // (x) and -x and x- negatives, Cr/Dr suffixes glued, spaced or in brackets.
  function parseAmount(s) {
    s = norm(s);
    if (!s || /^[-–—]+$/.test(s)) return null;
    let sign = 0;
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

  // Rows whose previous balance − debit + credit differs from their balance.
  function fails(list) {
    let prev = null, n = 0;
    for (const r of list) {
      if (r.balance == null) { if (prev != null) prev = round(prev - r.debit + r.credit); continue; }
      if (prev != null && !r.unsigned && Math.abs(round(prev - r.debit + r.credit) - r.balance) >= 0.01) n++;
      prev = r.balance;
    }
    return n;
  }
  const swapList = list => list.map(r => (r.unsigned ? r : { ...r, debit: r.credit, credit: r.debit }));

  // Put rows in statement order, fix signs, derive the opening balance and run the balance check.
  // Tries (when rows fail): swapped debit/credit, reversed order, both; keeps whichever matches most rows.
  // opts.swap forces swapped debit/credit (from a bank profile or the mapping screen).
  // Returns {rows, opening, closing, meta, warnings, score:{ok,total,value,penalties}}.
  function finalize(rows, opening, closingStmt, meta, opts = {}) {
    const warnings = [];
    if (!rows.length) return { rows, opening, closing: null, meta, warnings: ['No transactions were found.'], score: { ok: 0, total: 0, value: 0, penalties: 0 } };
    if (opts.swap) rows.splice(0, rows.length, ...swapList(rows));
    // Some banks list newest first: detect by dates going down.
    const first = rows[0].date, last = rows[rows.length - 1].date;
    if (first > last) { rows.reverse(); warnings.push('Statement was newest-first; rows were put in date order.'); }
    const base = fails(rows);
    if (base > 0) {
      const tries = [
        ['swap', swapList(rows)],
        ['reverse', rows.slice().reverse()],
        ['both', swapList(rows.slice().reverse())]
      ].map(([k, list]) => [k, list, fails(list)]).sort((a, b) => a[2] - b[2]);
      if (tries[0][2] < base) {
        const [k, list] = tries[0];
        rows.splice(0, rows.length, ...list);
        warnings.push(k === 'swap' ? 'Debit and credit columns were swapped to match the balances.'
          : k === 'reverse' ? 'Rows were in reverse order; they were put in statement order to match the balances.'
            : 'Rows were reversed and debit/credit swapped to match the balances.');
      }
    }
    let derived = false;
    if (opening == null && rows[0].balance != null) { opening = round(rows[0].balance + rows[0].debit - rows[0].credit); derived = true; }
    // Single-amount rows with no Dr/Cr anywhere: the balance direction decides.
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
    return { rows, opening, closing, meta, warnings, score: scoreOf(rows, { derived, closingStmt, closing }) };
  }

  // Score = matching rows ÷ rows × 1000 + rows − penalties (no opening balance printed, dates out of order,
  // closing balance on the statement that differs).
  function scoreOf(rows, info = {}) {
    const total = rows.length, ok = rows.filter(r => r.ok).length;
    let penalties = 0;
    if (info.derived) penalties += 2;
    for (let i = 1; i < rows.length; i++) if (rows[i].date < rows[i - 1].date) penalties += 5;
    if (info.closingStmt != null && info.closing != null && Math.abs(info.closingStmt - info.closing) > 0.01) penalties += 20;
    return { ok, total, penalties, value: total ? Math.round((ok / total) * 1000 + total - penalties) : 0 };
  }

  return { MONTHS, pad, norm, round, money, signed, parseDate, parseAmount, finalize, scoreOf, fails };
});
