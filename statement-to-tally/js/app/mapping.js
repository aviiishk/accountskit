/* "Adjust reading": the mapping screen. Shows the statement as the reader sees it, lets the user pick the header
   row, each column's type and the reading options, and previews the result live (debounced 150 ms).
   Column boundaries can be dragged (or moved with the arrow keys), added by double-clicking the strip above the
   lines and removed by double-clicking a boundary (or Delete on it).
   STT.mapping.open(src, { options, reason, onUse(res, options), onCancel() }); options: what the user chose before
   (the reader's manual options), or nothing for all Auto.
   src: { kind: 'pdf', pages } (text items per page, also from OCR) or { kind: 'sheet', sheets: [{name, grid}] }. */
(() => {
const STT = window.STT;
const R = STT.solve, SH = STT.sheets;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n == null || n === '' ? '' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = d => d ? d.split('-').reverse().join('/') : '';

const TYPE_LABELS = [['date', 'Date'], ['vdate', 'Value date'], ['narration', 'Narration'], ['ref', 'Ref'], ['txnId', 'Transaction ID'], ['serial', 'Serial no.'], ['debit', 'Withdrawal'], ['credit', 'Deposit'], ['amount', 'Amount'], ['drcr', 'Dr/Cr'], ['balance', 'Balance'], ['ignore', 'Ignore']];
const typeName = t => (TYPE_LABELS.find(x => x[0] === t) || [0, 'Ignore'])[1];
const OPTION_SETS = {
  layout: { label: 'Rows', values: [['auto', 'Auto'], ['top', 'Date at the top'], ['centred', 'Date in the middle'], ['bottom', 'Date at the bottom'], ['gap', 'Split by gaps']] },
  join: { label: 'Wrapped narration', values: [['auto', 'Auto'], ['none', 'Join directly'], ['space', 'Add a space']] },
  dateOrder: { label: 'Date format', values: [['auto', 'Auto'], ['dmy', 'Day first'], ['mdy', 'Month first']] },
  swap: { label: 'Debit and credit', values: [['auto', 'Auto'], ['swap', 'Swap']] }
};
const SCALE = 1.3; // px per PDF point in the preview

let st = null; // { src, opts, cb, model, res, err, timer, prevFocus }

function open(src, cb = {}) {
  const o = cb.options || {};
  st = {
    src, cb, prevFocus: document.activeElement,
    // only what the user chose; everything else stays Auto
    opts: { headerLine: o.headerLine, headerRow: o.headerRow, sheet: o.sheet, columnTypes: Object.assign({}, o.columnTypes || {}), layout: o.layout || 'auto', join: o.join || 'auto', dateOrder: o.dateOrder || 'auto', swap: o.swap ? 'swap' : 'auto', bounds: o.bounds ? o.bounds.slice() : null }
  };
  $('mapWhy').textContent = cb.reason ? cb.reason + '. Pick the header row and what each column holds; the preview updates as you go.' : 'Pick the header row and what each column holds; the preview updates as you go.';
  $('mapping').hidden = false;
  document.body.classList.add('mapping-open');
  renderOptions();
  run(true);
  $('mapUse').focus();
}
function close() {
  $('mapping').hidden = true;
  document.body.classList.remove('mapping-open');
  clearTimeout(st && st.timer);
  const f = st && st.prevFocus; st = null;
  if (f && f.focus && document.contains(f)) f.focus();
}

// The options the reader takes (Auto values left out).
function readerOptions() {
  const o = st.opts, out = {};
  if (o.layout !== 'auto') out.layout = o.layout;
  if (st.src.kind === 'pdf') { if (o.headerLine) out.headerLine = o.headerLine; if (o.bounds && o.bounds.length) out.bounds = o.bounds.slice(); }
  else { if (o.headerRow != null) out.headerRow = o.headerRow; if (o.sheet) out.sheet = o.sheet; }
  if (Object.keys(o.columnTypes).length) out.columnTypes = Object.assign({}, o.columnTypes);
  if (o.join !== 'auto') out.join = o.join;
  if (o.dateOrder !== 'auto') out.dateOrder = o.dateOrder;
  if (o.swap === 'swap') out.swap = true;
  return out;
}

// the preview follows within 150 ms of a change: a short pause, then the reading (tens of ms for most statements)
function schedule() { clearTimeout(st.timer); st.timer = setTimeout(() => { st.timer = null; run(false); }, 60); }
// The reading runs in the reading worker when it holds this statement (src.remote), else here. Only the latest
// change is shown: a reading that comes back after a newer change was made is dropped.
function run(first) {
  if (!st) return;
  const o = readerOptions(), s = st, seq = s.seq = (s.seq || 0) + 1, t0 = performance.now();
  const show = (model, res, err) => {
    if (st !== s || seq !== s.seq) return;
    if (model) s.model = model;
    s.res = res; s.err = err;
    if (s.src.kind !== 'pdf' && s.opts.sheet == null && s.model) s.opts.sheet = s.model.sheet;
    // (while a boundary is dragged the statement is not redrawn: the handle under the pointer must stay)
    renderColumns(); if (!s.dragging) renderSource(); renderResult();
    if (first) renderOptions();
    s.ms = performance.now() - t0; window.__sttMapMs = s.ms;
  };
  const here = () => {
    let model = null;
    try {
      if (s.src.kind === 'pdf') {
        const a = R.adjust(s.src.pages, o, { ocr: s.src.ocr });
        show(a.model, a.res, null);
      } else {
        // a sheet goes through the same reader; only the view is a table of cells
        model = SH.previewSheet(s.src.sheets, o, 30);
        show(model, SH.readSheets(s.src.sheets, null, { options: Object.assign({ sheet: model.sheet }, o) }), null);
      }
    } catch (e) { show(model, null, e.reason || e.message || String(e)); }
  };
  const far = s.src.remote && s.src.remote(o);
  if (!far) { here(); return (s.pending = Promise.resolve()); }
  return (s.pending = far.then(d => { if (!d || d.cancelled) return; show(d.model, d.error ? null : d.res, d.error ? (d.reason || d.error) : null); }, here));
}
// a choice from a list applies at once; typing and dragging wait for a pause (schedule)
function now() { clearTimeout(st.timer); st.timer = null; run(false); }

// ---------- rendering ----------
function renderOptions() {
  const pdf = st.src.kind === 'pdf';
  let html = '';
  if (!pdf && st.model && st.model.sheets && st.model.sheets.length > 1) {
    html += `<label class="mo"><span>Sheet<\/span><select data-opt="sheet">${st.model.sheets.map(n => `<option ${n === st.opts.sheet ? 'selected' : ''}>${esc(n)}<\/option>`).join('')}<\/select><\/label>`;
  }
  for (const [k, def] of Object.entries(OPTION_SETS)) {
    if (def.pdf && !pdf) continue;
    const detected = k === 'layout' && st.res && st.opts.layout === 'auto' ? ` (${({ top: 'top', centred: 'middle', bottom: 'bottom', gap: 'gaps' })[st.res.layout] || 'top'})` : k === 'dateOrder' && st.res && st.opts.dateOrder === 'auto' && st.res.dateOrder ? ` (${st.res.dateOrder === 'mdy' ? 'month first' : 'day first'})` : k === 'join' && st.res && st.opts.join === 'auto' && st.res.join ? ` (${st.res.join === 'space' ? 'space' : 'direct'})` : '';
    html += `<label class="mo"><span>${def.label}<\/span><select data-opt="${k}">${def.values.map(([v, l]) => `<option value="${v}" ${st.opts[k] === v ? 'selected' : ''}>${esc(l)}${v === 'auto' ? detected : ''}<\/option>`).join('')}<\/select><\/label>`;
  }
  $('mapOpts').innerHTML = html;
}

function columns() {
  if (!st.model) return [];
  if (st.src.kind === 'pdf') return st.model.cols.map((c, k) => ({ key: c.str, label: c.str || 'Column ' + (k + 1), type: c.type, x0: c.x0, x1: c.x1 }));
  return st.model.cols.map(c => ({ key: c.key, label: c.label, type: c.type, index: c.index }));
}
function renderColumns() {
  const cols = columns();
  $('mapCols').innerHTML = cols.length
    ? cols.map((c, k) => `<label class="mc"><span title="${esc(c.label)}">${esc(c.label)}<\/span><select data-col="${k}" aria-label="Column ${esc(c.label)} holds">${TYPE_LABELS.map(([v, l]) => `<option value="${v}" ${(c.type === v || (v === 'ignore' && (c.type === 'other' || !c.type))) ? 'selected' : ''}>${l}<\/option>`).join('')}<\/select><\/label>`).join('')
    : `<p class="hint">No header row found. Click the line with the column names (Date, Narration, Balance…) in the statement below.<\/p>`;
}

// One token of a PDF line, squeezed (or stretched) to its width in the PDF, so that pieces of text drawn close
// together never run into each other the way a browser font of another width would draw them.
function tok(it) {
  const w = Math.max(2, (it.x1 - it.x0) * SCALE);
  return `<span style="left:${(it.x0 * SCALE).toFixed(1)}px;width:${w.toFixed(1)}px"><svg width="${w.toFixed(1)}" height="18"><text x="0" y="13" textLength="${w.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${esc(it.str)}<\/text><\/svg><\/span>`;
}
function renderSource() {
  const box = $('mapLines');
  if (st.src.kind === 'pdf') {
    const m = st.model, cols = columns();
    const w = Math.ceil(m.width * SCALE) + 16;
    const bands = cols.map(c => `<div class="band t-${c.type}" style="left:${(c.x0 * SCALE).toFixed(1)}px;width:${Math.max(4, (c.x1 - c.x0) * SCALE).toFixed(1)}px"><span class="chip">${esc(typeName(c.type))}<\/span><\/div>`).join('');
    // the boundaries between columns, draggable
    const handles = boundsOf(cols).map((x, i) => `<div class="bound" data-b="${i}" role="slider" tabindex="0" aria-orientation="horizontal" aria-label="Boundary between column ${i + 1} and ${i + 2}" aria-valuemin="0" aria-valuemax="${Math.round(m.width)}" aria-valuenow="${Math.round(x)}" title="Drag to move; double-click to remove" style="left:${(x * SCALE).toFixed(1)}px"><\/div>`).join('');
    const lines = m.lines.map((l, i) => `<div class="ml${i === m.headerIndex ? ' hdr' : ''}" data-i="${i}" role="button" tabindex="0" aria-pressed="${i === m.headerIndex}" aria-label="${esc((i === m.headerIndex ? 'Header row: ' : 'Mark as the header row: ') + l.text)}" title="${i === m.headerIndex ? 'Header row' : 'This is the header row'}">${l.items.map(tok).join('')}<\/div>`).join('');
    box.className = 'map-lines pdf' + (m.mono ? ' mono' : '');
    box.innerHTML = `<div class="canvas" style="width:${w}px">${bands}${handles}<div class="chips-pad"><\/div>${lines}<\/div>`;
  } else {
    const m = st.model;
    const width = Math.max(0, ...m.rows.map(r => r.length));
    const cols = columns();
    const typeAt = k => { const c = cols.find(x => x.index === k); return c ? c.type : ''; };
    box.className = 'map-lines sheet';
    box.innerHTML = `<table><thead><tr><th><\/th>${Array.from({ length: width }, (_, k) => `<th class="t-${typeAt(k)}"><span class="chip">${esc(typeAt(k) ? typeName(typeAt(k)) : '')}<\/span><\/th>`).join('')}<\/tr><\/thead><tbody>${m.rows.map((r, i) => `<tr class="ml${i === m.headerRow ? ' hdr' : ''}" data-i="${i}" role="button" tabindex="0" aria-pressed="${i === m.headerRow}" title="${i === m.headerRow ? 'Header row' : 'This is the header row'}"><th>${i + 1}<\/th>${Array.from({ length: width }, (_, k) => `<td>${esc(r[k] || '')}<\/td>`).join('')}<\/tr>`).join('')}<\/tbody><\/table>`;
  }
}

function renderResult() {
  const b = $('mapBadge'), res = st.res;
  const total = res ? res.score.total : 0, ok = res ? res.score.ok : 0;
  let cls, text;
  if (!res || !res.rows.length) { cls = 'red'; text = 'No rows read' + (st.err || (res && res.reason) ? ': ' + (st.err || res.reason) : ''); }
  else {
    const pct = total ? ok / total : 0;
    cls = pct === 1 ? 'green' : pct >= 0.9 ? 'amber' : 'red';
    text = `${ok} of ${total} rows match the balance`;
  }
  b.className = 'score ' + cls; b.textContent = text;
  $('mapUse').disabled = !res || !res.rows.length;
  const rows = res ? res.rows.slice(0, 15) : [];
  $('mapRows').innerHTML = rows.length
    ? `<thead><tr><th>Date<\/th><th>Narration<\/th><th class="n">Withdrawal<\/th><th class="n">Deposit<\/th><th class="n">Balance<\/th><th><span class="sr">Matches<\/span><\/th><\/tr><\/thead><tbody>${rows.map(r => `<tr class="${r.ok ? '' : 'mis'}"><td class="d">${dmy(r.date)}<\/td><td class="nar">${esc(r.narration)}<\/td><td class="n">${r.debit ? fmt(r.debit) : ''}<\/td><td class="n">${r.credit ? fmt(r.credit) : ''}<\/td><td class="n">${fmt(r.balance)}<\/td><td class="okc" title="${r.ok ? 'Matches the balance' : 'Calculated ' + fmt(r.calc)}">${r.ok ? '✓' : '✗'}<\/td><\/tr>`).join('')}<\/tbody>`
    : '';
  $('mapMore').textContent = res && res.rows.length > 15 ? `First 15 of ${res.rows.length} rows` : '';
}

// The x positions between neighbouring columns (the user's, or the middle of the gap between found columns).
function boundsOf(cols) {
  if (st.opts.bounds && st.opts.bounds.length) return st.opts.bounds.slice().sort((a, b) => a - b);
  const out = [];
  for (let i = 1; i < cols.length; i++) out.push((cols[i - 1].x1 + cols[i].x0) / 2);
  return out;
}
// A new set of boundaries: column types chosen by position no longer apply (those chosen by label still do).
function setBounds(b) {
  st.opts.bounds = b.slice().sort((x, y) => x - y);
  for (const k of Object.keys(st.opts.columnTypes)) if (/^#/.test(k)) delete st.opts.columnTypes[k];
}
function moveHandle(i, x) {
  const b = boundsOf(columns());
  const lo = i > 0 ? b[i - 1] + 4 : 0, hi = i < b.length - 1 ? b[i + 1] - 4 : (st.model ? st.model.width : x);
  b[i] = Math.max(lo, Math.min(hi, x));
  setBounds(b);
  const h = $('mapLines').querySelector(`.bound[data-b="${i}"]`);
  if (h) { h.style.left = (b[i] * SCALE).toFixed(1) + 'px'; h.setAttribute('aria-valuenow', Math.round(b[i])); }
  schedule();
}

// ---------- events ----------
function pickHeader(i) {
  if (st.src.kind === 'pdf') {
    const l = st.model.lines[i]; if (!l) return;
    st.opts.headerLine = l.sig;
  } else st.opts.headerRow = i;
  st.opts.columnTypes = {}; // the labels change with the header
  run(false);
}
function wire() {
  $('mapLines').addEventListener('click', e => { if (e.target.closest('.bound') || drag.moved) return; const l = e.target.closest('.ml'); if (l && st) pickHeader(+l.dataset.i); });
  // column boundaries: drag, arrow keys, double-click
  const xOf = e => { const c = $('mapLines').querySelector('.canvas'); return (e.clientX - c.getBoundingClientRect().left) / SCALE; };
  const drag = { i: -1, moved: false };
  $('mapLines').addEventListener('pointerdown', e => { const h = e.target.closest('.bound'); if (!h || !st) return; e.preventDefault(); drag.i = +h.dataset.b; drag.moved = false; h.setPointerCapture(e.pointerId); h.classList.add('on'); st.dragging = true; });
  $('mapLines').addEventListener('pointermove', e => { if (drag.i < 0 || !st) return; drag.moved = true; moveHandle(drag.i, xOf(e)); });
  // (a press without a move redraws nothing, so a double-click lands on the same handle)
  const end = e => { if (drag.i < 0) return; drag.i = -1; const moved = drag.moved; setTimeout(() => { drag.moved = false; }, 0); if (st) { st.dragging = false; if (moved) { clearTimeout(st.timer); run(false); } } };
  $('mapLines').addEventListener('pointerup', end);
  $('mapLines').addEventListener('pointercancel', end);
  $('mapLines').addEventListener('dblclick', e => {
    if (!st || st.src.kind !== 'pdf') return;
    const h = e.target.closest('.bound'), b = boundsOf(columns());
    if (h) { b.splice(+h.dataset.b, 1); setBounds(b); }
    // (a new boundary: double-click the strip of column names above the lines, so a line is not picked as header)
    else if (e.target.closest('.chips-pad')) { const x = xOf(e); if (b.some(v => Math.abs(v - x) < 4)) return; b.push(x); setBounds(b); }
    else return;
    e.preventDefault(); run(false);
  });
  $('mapLines').addEventListener('keydown', e => {
    const h = e.target.closest('.bound');
    if (h && st && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); const i = +h.dataset.b; moveHandle(i, boundsOf(columns())[i] + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 2)); }
    if (h && st && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); const b = boundsOf(columns()); b.splice(+h.dataset.b, 1); setBounds(b); run(false); }
  });
  $('mapLines').addEventListener('keydown', e => { const l = e.target.closest('.ml'); if (l && st && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickHeader(+l.dataset.i); const again = $('mapLines').querySelector(`.ml[data-i="${l.dataset.i}"]`); if (again) again.focus(); } });
  $('mapCols').addEventListener('change', e => {
    const s = e.target.closest('select[data-col]'); if (!s || !st) return;
    const c = columns()[+s.dataset.col]; if (!c) return;
    st.opts.columnTypes[c.key] = s.value;
    // the reader keeps one column of each kind: the old holder of this type is cleared
    for (const other of columns()) if (other.key !== c.key && other.type === s.value && s.value !== 'ignore') st.opts.columnTypes[other.key] = 'ignore';
    now();
  });
  $('mapOpts').addEventListener('change', e => {
    const s = e.target.closest('select[data-opt]'); if (!s || !st) return;
    st.opts[s.dataset.opt] = s.value;
    if (s.dataset.opt === 'sheet') { st.opts.headerRow = null; st.opts.columnTypes = {}; }
    now();
  });
  $('mapUse').onclick = async () => {
    if (!st) return;
    // the latest choices, even inside the debounce or while a reading is on its way
    const s = st;
    if (s.timer) { clearTimeout(s.timer); s.timer = null; await run(false); } else await s.pending;
    if (st !== s || !st.res || !st.res.rows.length) return;
    const res = st.res, options = Object.assign(readerOptions(), { manual: true }), cb = st.cb;
    close();
    if (cb.onUse) cb.onUse(res, options);
  };
  $('mapCancel').onclick = () => { const cb = st && st.cb; close(); if (cb && cb.onCancel) cb.onCancel(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && st && !$('mapping').hidden) { e.preventDefault(); $('mapCancel').click(); } });
}
wire();

STT.mapping = { open, close, isOpen: () => !!st };
})();
