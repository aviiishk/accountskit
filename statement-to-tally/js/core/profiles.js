/* Stage I: reading profiles. A profile is what the user chose in Adjust reading ("Use this reading"), saved under
   a fingerprint of the statement's layout, so the next statement with the same layout is read the same way.
   A profile is only a hint: the reader tries it first, scores it like any other reading, and the automatic
   reading replaces it when it reads strictly better (see solve.readStatement). See docs/READER-ALGORITHM.md §I.

   fingerprint(M, bank) → { header, ratios, cols, bank }: the normalised header text, each column's middle as a
     share of the table's width (3 decimals), the number of columns and the bank (from meta, may be '').
   match(list, fp) → the closest profile with the same header text and column count (and bank, when both have
     one) whose column positions are within 4% on average; null when none.
   Store (storage: window.localStorage or any { getItem, setItem }), key stt.profiles.v1:
     list(storage) → built-in profiles (data/profiles/*.json) then the user's; save(storage, p); remove(storage, id);
     exportJSON(storage) → text; importJSON(storage, text) → number of profiles added or replaced.
   Browser (window.STT.profiles) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'));
  else (root.STT = root.STT || {}).profiles = factory(root.STT.data);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (DATA) {
  'use strict';
  const KEY = 'stt.profiles.v1';
  const FORMAT = 'stt-profiles';
  // the options a profile may carry (the mapping screen's terms; see solve.toOpts)
  const OPTION_KEYS = ['headerLine', 'columnTypes', 'layout', 'join', 'dateOrder', 'swap', 'bounds'];

  const normHeader = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function fingerprint(M, bank) {
    const cols = (M && M.cols) || [];
    const lo = cols.length ? Math.min(...cols.map(c => c.x0)) : 0, hi = cols.length ? Math.max(...cols.map(c => c.x1)) : 1;
    const w = Math.max(1, hi - lo);
    return {
      header: M && M.header ? M.header.labels.map(normHeader).join('|') : '',
      ratios: cols.map(c => Math.round(((c.x0 + c.x1) / 2 - lo) / w * 1000) / 1000),
      cols: cols.length,
      bank: bank || ''
    };
  }
  const keyOf = fp => [fp.bank || '', fp.header || '', fp.cols].join('#');
  function distance(a, b) {
    if (!a || !b || a.cols !== b.cols || (a.header || '') !== (b.header || '')) return Infinity;
    if (a.bank && b.bank && a.bank !== b.bank) return Infinity;
    // no header on either side: the column positions and the bank must carry the match
    if (!a.header && !(a.bank && b.bank)) return Infinity;
    const n = Math.min(a.ratios.length, b.ratios.length);
    if (!n) return 0;
    let d = 0;
    for (let i = 0; i < n; i++) d += Math.abs(a.ratios[i] - b.ratios[i]);
    return d / n;
  }
  function match(list, fp) {
    let best = null, bd = 0.04;
    for (const p of list || []) {
      const d = distance(p.fingerprint, fp);
      // a profile the user saved beats a built-in one at the same distance
      if (d < bd || (d === bd && best && best.builtin && !p.builtin)) { best = p; bd = d; }
    }
    return best;
  }

  function cleanOptions(o) {
    const out = {};
    for (const k of OPTION_KEYS) if (o && o[k] != null && o[k] !== 'auto' && !(k === 'columnTypes' && !Object.keys(o[k]).length)) out[k] = o[k];
    return out;
  }
  function valid(p) {
    return p && typeof p === 'object' && p.fingerprint && Array.isArray(p.fingerprint.ratios) && typeof p.fingerprint.cols === 'number' && p.options && typeof p.options === 'object';
  }

  function builtins() {
    return ((DATA && DATA.profiles) || []).filter(valid).map(p => Object.assign({}, p, { builtin: true, id: 'builtin:' + (p.id || keyOf(p.fingerprint)) }));
  }
  function own(storage) {
    try { const j = JSON.parse((storage && storage.getItem(KEY)) || '{}'); return Array.isArray(j.profiles) ? j.profiles.filter(valid) : []; } catch (e) { return []; }
  }
  function write(storage, profiles) {
    storage.setItem(KEY, JSON.stringify({ version: 1, profiles }));
  }
  function list(storage) { return builtins().concat(own(storage)); }
  // p: { fingerprint, options, name? } → the saved profile (one per layout: the same fingerprint key replaces it)
  function save(storage, p) {
    const prof = { id: keyOf(p.fingerprint), name: p.name || p.fingerprint.bank || 'Saved reading', fingerprint: p.fingerprint, options: cleanOptions(p.options), saved: p.saved || new Date().toISOString() };
    const rest = own(storage).filter(x => x.id !== prof.id);
    write(storage, rest.concat(prof));
    return prof;
  }
  function remove(storage, id) { write(storage, own(storage).filter(x => x.id !== id)); }
  function exportJSON(storage) {
    return JSON.stringify({ format: FORMAT, version: 1, profiles: own(storage) }, null, 1);
  }
  function importJSON(storage, text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error('This is not a profiles file (it is not JSON).'); }
    const incoming = Array.isArray(j) ? j : j && j.format === FORMAT && Array.isArray(j.profiles) ? j.profiles : null;
    if (!incoming) throw new Error('This is not a profiles file.');
    const good = incoming.filter(valid);
    if (!good.length) return 0;
    let mine = own(storage);
    for (const p of good) {
      const prof = { id: keyOf(p.fingerprint), name: String(p.name || 'Imported reading').slice(0, 80), fingerprint: { header: String(p.fingerprint.header || ''), ratios: p.fingerprint.ratios.map(Number), cols: p.fingerprint.cols, bank: String(p.fingerprint.bank || '') }, options: cleanOptions(p.options), saved: p.saved || new Date().toISOString() };
      mine = mine.filter(x => x.id !== prof.id).concat(prof);
    }
    write(storage, mine);
    return good.length;
  }

  return { KEY, fingerprint, match, distance, keyOf, cleanOptions, list, save, remove, exportJSON, importJSON, builtins };
});
