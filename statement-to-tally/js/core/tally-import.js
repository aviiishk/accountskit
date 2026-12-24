/* Reading what is already in Tally: exports, ledger lists, duplicate matching. Browser (window.STT.tallyImport) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'));
  else (root.STT = root.STT || {}).tallyImport = factory(root.STT.normalise);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N) {
  'use strict';
  const { norm, pad, money, parseDate, parseAmount } = N;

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
  return { nameKey, tallyFromXml, tallyFromGrid, ledgerNamesFromXml, ledgerNamesFromGrid, matchExisting, kindOf };
});
