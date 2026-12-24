/* Party names and special ledgers from the narration. Browser (window.STT.party) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./normalise.js'), require('./data.js'));
  else (root.STT = root.STT || {}).party = factory(root.STT.normalise, root.STT.data);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (N, DATA) {
  'use strict';
  const { norm } = N;

  // ---------- party name from the narration ----------
  // extractParty(narration, opts) → { ledger: 'Bank Charges' } for a special ledger, { party: 'Name' }, or { party: '' } (Suspense).
  // No bank is named in this file: layouts are data (data/shapes.json, channels.json, banks.json) or general rules.

  // Special ledgers, checked first and in this order (charges win over cash: "CASH DEP HOME BRN CHGS").
  // Keywords are whole tokens: the text is split on spaces and / - _ : . etc.
  const SPECIAL = [
    ['Bank Charges', ['CHGS', 'CHRGS', 'CHG', 'CHRG', 'CHARGE', 'CHARGES', 'SMS CHARGE', 'SMS CHG', 'ALERT CHG', 'ANNUAL FEE', 'ANNUAL CARDFEE', 'CARDFEE', 'CARD FEE', 'AMC', 'INCL GST', 'GST ON', 'CONSOLIDATED CHARGES', 'MIN BAL', 'CHRGS REV']],
    ['Interest Paid', ['INT COLL', 'INT DR']],
    ['Interest Received', ['INT PD', 'CREDIT INTEREST', 'INTEREST CREDIT', 'INTEREST CAPITALISED', 'INTEREST CAPITALIZED', 'INT CR', 'REFUND OF INTEREST']],
    ['TDS', ['TDS', 'TAX DEDUCTION']],
    ['Cashback Received', ['CASHBACK']],
    ['Insurance Premium', ['PMSBY', 'PMJJBY']],
    ['Fixed Deposit', ['SWEEP TRF', 'SWEEP TFR', 'SWEEP TRANSFER', 'REPAYMENT CREDIT', 'CLOSURE PROCEEDS', 'TERM OF FD', 'TDR', 'E TDR', 'E STDR', 'STDR', 'FD BOOKING', 'FD CLOSURE']],
    ['Loan Account', ['LOAN RECOVERY', 'LOAN COLL', 'LOAN DISBURSEMENT']],
    ['Cash', ['ATM', 'NFS', 'NWD', 'CASH WDL', 'CCWD', 'ATW', 'CASH DEP', 'CASH DEPOSIT', 'BY CASH', 'SELF']]
  ];
  function specialLedger(text) {
    const toks = ' ' + text.toUpperCase().split(/[^A-Z0-9%&]+/).filter(Boolean).join(' ') + ' ';
    if (/GST\s*@/i.test(text)) return 'Bank Charges';
    for (const [ledger, keys] of SPECIAL) if (keys.some(k => toks.includes(' ' + k + ' '))) return ledger;
    return '';
  }

  const B = (DATA && DATA.banks) || {};
  const CH = (DATA && DATA.channels) || {};
  const SH = (DATA && DATA.shapes) || { first: [], last: [] };
  const BANK_CODES = new Set(B.codes || []);
  // a whole candidate that is a bank's name (data/banks.json nameShapes)
  const BANK_NAME = (B.nameShapes || []).length ? new RegExp('^(?:' + B.nameShapes.join('|') + ')$', 'i') : /(?!)/;
  // wrappers some statements put around the real narration (data/channels.json wrappers)
  const WRAPPERS = (CH.wrappers || []).map(x => new RegExp(x, 'i'));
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

  // ---------- the general segment reader ----------
  // A narration is a list of segments ("NEFT:ref/BANK/NAME", "TRFR TO:NAME", "INF/INFT/ref/remark/NAME"). Segments
  // that are channel codes, references, IFSCs, VPAs, bank names (also cut off: "STATE BANK OF I"), dates, amounts or
  // remark words are dropped; the party is the last remaining segment for NEFT/RTGS/INF and the first otherwise (UPI).
  const up = s => String(s || '').toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').trim();
  const CHANNEL = new Set((CH.channels || []).map(up).filter(Boolean));
  const REMARKS = new Set((CH.remarks || []).map(up).filter(Boolean));
  const BANKS = [...new Set([...(B.partyStop || []), ...(B.names || []).map(n => n[1])].map(up))];
  // Internal-transfer narrations put the remark first and the party last ("INF/INFT/ref/remark/NAME"); payment rails
  // (UPI, NEFT, RTGS, IMPS) name the party first once banks and codes are dropped ("NEFT CR-IFSC-PAYER-PAYEE-UTR").
  const LAST_CHANNELS = new Set(['INF', 'INFT']);
  const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/i;
  // a bank name, whole or cut off at the end: "HDFC BANK LTD.", "PUNJAB NATIONAL", "Kotak Mahi"
  function isBank(seg) {
    const u = up(seg).replace(/\s+(?:LTD|LIMITED)$/, '');
    if (u.length < 3) return false;
    return BANKS.some(b => b === u || (u.length >= 8 && b.startsWith(u) && u.includes(' ') && b.split(' ')[0] === u.split(' ')[0]));
  }
  // What a segment is: 'C' channel words only, 'R' reference / number / date / amount, 'I' IFSC, 'V' VPA, 'B' bank,
  // 'M' masked, 'K' remark words only, 'T' text (a candidate name), '' nothing.
  function kindOf(seg) {
    const t = norm(seg).replace(/[\-.,]+$/, '').trim();
    if (!t || t.replace(/[^A-Za-z0-9]/g, '').length <= 2) return '';
    if (/@/.test(t)) return 'V';
    if (IFSC.test(t)) return 'I';
    if (MASKED(t)) return 'M';
    if (/^[\d\s,.\-]+$/.test(t) || (/\d/.test(t) && /^[A-Za-z0-9]+$/.test(t))) return 'R';
    const words = up(t).split(' ').filter(Boolean);
    if (words.every(w => CHANNEL.has(w))) return 'C';
    if (isBank(t)) return 'B';
    if (words.every(w => REMARKS.has(w) || CHANNEL.has(w))) return 'K';
    return 'T';
  }
  // Leading channel words come off a segment: "TRFR FROM TULIKA" → "TULIKA".
  function stripLead(seg) {
    let w = norm(seg).split(' ');
    while (w.length > 1 && CHANNEL.has(up(w[0]))) w.shift();
    return w.join(' ');
  }
  // Split into segments: always on / : |, and also on '-' or '*' when the narration uses it after its first words.
  function segmentsOf(narr) {
    const s = norm(narr);
    const m = s.match(/^[A-Za-z ]+?([\/:\-*|])/);
    const re = m && m[1] === '-' ? /[\/:|]|-+/ : m && m[1] === '*' ? /[\/:|*]/ : /[\/:|]/;
    return s.split(re).map(x => stripLead(x).replace(/[\-.,]+$/, '').trim());
  }
  // The leading channel ('NEFT', 'UPI', 'TRFR', …): the first channel word of the first segments.
  function channelOf(segs) {
    for (const seg of segs.slice(0, 3)) {
      const w = up(seg).split(' ')[0];
      if (CHANNEL.has(w)) { if (LAST_CHANNELS.has(w) || /^(UPI|NEFT|RTGS|IMPS)$/.test(w)) return w; continue; }
      if (w) return '';
    }
    return '';
  }
  // A narration's shape: the kinds of its segments, with channel words as they are ("TRFR TO/T"). Learned shapes are
  // keyed by it.
  function shapeOf(narr) {
    const raw = norm(narr).split(/[\/:|]/);
    const segs = segmentsOf(narr);
    return segs.map((seg, i) => { const k = kindOf(seg); return k === 'C' || (k === '' && raw[i] && /^[A-Za-z ]+$/.test(raw[i].trim())) ? up(raw[i] || seg) : k; }).join('/');
  }
  // { seg, name, alone } from the general reader, or null when the narration has no usable segments. alone: the
  // party is the only text segment. For UPI a VPA before any name means the payee has no name (Suspense).
  function segmentParty(narr) {
    const segs = segmentsOf(narr);
    const kinds = segs.map(kindOf);
    const all = segs.map((seg, i) => ({ seg, k: kinds[i] }));
    const cands = all.filter(x => x.k === 'T' || x.k === 'M');
    if (!cands.length) return segs.length > 1 && kinds.some(k => k === 'R' || k === 'V') ? { seg: '', name: '' } : null;
    const ch = channelOf(segs);
    if (ch === 'UPI') { const v = all.find(x => x.k === 'T' || x.k === 'M' || x.k === 'V'); if (v.k === 'V') return { seg: '', name: '' }; }
    const pick = LAST_CHANNELS.has(ch) ? cands[cands.length - 1] : cands[0];
    return { seg: pick.seg, name: pick.k === 'M' ? '' : cleanName(pick.seg), alone: cands.length === 1 || !!ch };
  }

  // Learned shapes: { [shape]: segment index }. learn() records which segment held the party the user chose.
  function learn(store, narr, party) {
    const k = String(party || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!store || !k) return false;
    const segs = segmentsOf(narr);
    const i = segs.findIndex(seg => cleanName(seg).toLowerCase().replace(/[^a-z0-9]/g, '') === k);
    if (i < 0) return false;
    store[shapeOf(narr)] = i;
    return true;
  }
  // The learned shapes kept in a Storage (localStorage in the page), exported and imported as JSON.
  const SHAPES_KEY = 'stt.shapes.v1', SHAPES_FORMAT = 'stt-shapes';
  function loadShapes(storage) { try { const o = JSON.parse(storage.getItem(SHAPES_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function saveShapes(storage, store) { storage.setItem(SHAPES_KEY, JSON.stringify(store || {})); }
  function exportShapes(storage) { return JSON.stringify({ format: SHAPES_FORMAT, version: 1, shapes: loadShapes(storage) }, null, 1); }
  function importShapes(storage, text) {
    let j; try { j = JSON.parse(text); } catch (e) { j = null; }
    if (!j || j.format !== SHAPES_FORMAT || !j.shapes || typeof j.shapes !== 'object') throw new Error('This is not a file of learned name shapes.');
    const store = loadShapes(storage); let n = 0;
    for (const [k, v] of Object.entries(j.shapes)) if (typeof k === 'string' && Number.isInteger(v) && v >= 0 && v < 40) { if (store[k] !== v) n++; store[k] = v; }
    saveShapes(storage, store);
    return n;
  }
  function learnedParty(store, narr) {
    if (!store) return null;
    const i = store[shapeOf(narr)];
    if (i == null) return null;
    const seg = segmentsOf(narr)[i];
    const name = seg ? cleanName(seg) : '';
    return name ? { seg, name } : null;
  }

  // ---------- party-name shapes from data/shapes.json ----------
  const compile = list => (list || []).map(x => Object.assign({}, x, { rx: new RegExp(x.re, x.flags || '') }));
  const FIRST = compile(SH.first), LAST = compile(SH.last);
  const OLD = FIRST.filter(x => x.take === 'clean');
  // A card merchant ends at the first long number: "AMAZONIN 9999999999 NPA" → "AMAZONIN".
  const cutAtNumber = s => s.split(/\s+\d{5,}\b/)[0];
  const vpaName = x => { const id = x.replace(/([-.])\s+/g, '$1').replace(/\s+/g, ''); return /^\d{10}$/.test(id) ? 'UPI ' + id : id; };

  // UPI / IMPS / NEFT / RTGS / ECS mark a payment narration; the general reader then names the party.
  const RAIL = /(?:^|[^A-Za-z])(UPIA[RB]|UPI|IMPS(?:-IN)?|NEFT(?:\s+(?:CR|DR))?|RTGS(?:\s+(?:CR|DR))?|MMT\/IMPS|ECS)\s*([\/\-*:])/i;

  // extractParty(narration, { learned, titleCase }) → { ledger } | { party } ({ party: '' } is Suspense).
  // titleCase (default on) writes ALL-CAPS names found by the general reader as "Name Name", as before.
  function extractParty(narr, opts) {
    const o = opts || {};
    const tc = o.titleCase === false ? (x => x) : titleCase;
    const raw = norm(narr);
    if (!raw) return { party: '' };
    // wrappers around the real narration (data), then trailing dashes
    const s = WRAPPERS.reduce((x, rx) => x.replace(rx, ''), raw).replace(/[\s\-]+$/, '');
    // the general reader starts at the payment channel: "CHRG/IMPS/ref/date" is a charge, "REV-UPI/NAME" names NAME
    const rm = s.match(RAIL);
    const rail = rm ? segmentParty(s.slice(rm.index + (rm[0].length - rm[0].replace(/^[^A-Za-z]/, '').length))) : null;
    const taught = learnedParty(o.learned, raw);
    // A: special ledgers. The name segment is left out, so "SELF HELP GROUP" stays a party.
    const old = raw.replace(/([A-Za-z])([A-Z]{4}0[A-Z0-9]{6})$/, '$1'); // a trailing IFSC glued onto the name
    const nameSeg = (taught && taught.seg) || (rail && rail.seg);
    let sp = specialLedger(nameSeg ? raw.replace(nameSeg, ' ') : raw);
    // Cash / SELF count only outside the name: "NEFT N0982... ABCD WXYZ0001000" is a transfer, not cash.
    if (sp === 'Cash' && /^(UPI|IMPS|NEFT|RTGS)\b/i.test(s)) {
      const m = OLD.map(x => old.match(x.rx)).find(Boolean);
      if (m && specialLedger(raw.replace(m[1], ' ')) !== 'Cash') sp = '';
    }
    if (sp) return { ledger: sp };
    // B: a shape the user taught, then the known shapes, the general reader, the later shapes, the general reader again.
    if (taught) return { party: tc(taught.name) };
    for (const x of FIRST) {
      const m = (x.take === 'clean' ? old : raw).match(x.rx);
      if (!m) continue;
      if (x.take === 'none') return { party: '' };
      if (x.take === 'exact') return { party: norm(m[1]) };
      if (x.take === 'vpa') return { party: vpaName(m[1]) };
      const c = cleanName(m[1]);
      if (c) return { party: c };
    }
    if (rail) return { party: rail.name ? tc(rail.name) : '' };
    for (const x of LAST) {
      const m = s.match(x.rx);
      if (!m) continue;
      const c = cleanName(cutAtNumber(m[1]));
      if (c) return { party: tc(c) };
    }
    // Last: a narration of codes and references around one text segment ("TRFR TO:NAME", "GIB/ref/EPFO /ref"), or
    // one led by a known payment channel ("INF/INFT/ref/remark/NAME").
    const gen = segmentParty(s);
    if (gen && gen.name && gen.alone && segmentsOf(s).length > 1 && !/[A-Za-z]\d|\d[A-Za-z]/.test(gen.name) && (gen.name.match(/[A-Za-z]/g) || []).length >= 4) return { party: tc(gen.name) };
    return { party: '' };
  }
  // The party name only ('' for special ledgers and Suspense).
  function partyFrom(narr, opts) { return extractParty(narr, opts).party || ''; }
  return { SPECIAL, specialLedger, cleanName, titleCase, isBank, kindOf, segmentsOf, shapeOf, segmentParty, learn, loadShapes, saveShapes, exportShapes, importShapes, extractParty, partyFrom };
});
