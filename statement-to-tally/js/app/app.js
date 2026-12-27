/* Statement → Tally: the page. Uses the core modules in js/core (window.STT). */
(() => {
const STT = window.STT;
const C = Object.assign({}, STT.normalise, STT.pdfLines, STT.solve, STT.sheets, STT.party, STT.tallyImport, STT.tallyXml);
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
const $ = id => document.getElementById(id);
// ?perf=1: stage timings (js/core/perf.js) shown in a panel after each read
const PF = STT.perf || { time: (n, f) => f(), timeAsync: (n, f) => f(), summary: () => [], reset() { }, now: () => Date.now() };
const PERF = /[?&]perf=1\b/.test(location.search);
function showPerf(total) {
  if (!PERF) return;
  let el = $('perfPanel');
  if (!el) { el = document.createElement('pre'); el.id = 'perfPanel'; el.className = 'perf-panel'; el.setAttribute('aria-label', 'Timings'); document.body.appendChild(el); }
  el.textContent = PF.summary().map(x => `${x.name.padEnd(16)} ${String(x.ms).padStart(8)} ms${x.n > 1 ? ' ×' + x.n : ''}`).join('\n') + (total != null ? `\n${'upload→review'.padEnd(16)} ${String(Math.round(total)).padStart(8)} ms` : '');
  window.__sttPerf = { stages: PF.summary(), total };
}
const GROUPS = ['Suspense A/c', 'Sundry Creditors', 'Sundry Debtors', 'Indirect Expenses', 'Direct Expenses', 'Indirect Incomes', 'Direct Incomes', 'Purchase Accounts', 'Sales Accounts', 'Cash-in-hand', 'Bank Accounts', 'Bank OD A/c', 'Loans (Liability)', 'Secured Loans', 'Unsecured Loans', 'Loans & Advances (Asset)', 'Current Liabilities', 'Current Assets', 'Duties & Taxes', 'Capital Account', 'Fixed Assets', 'Investments', 'Deposits (Asset)', 'Provisions'];
const DEFAULT_RULES = [
  { m: 'ATM', l: 'Cash', g: 'Cash-in-hand' },
  { m: 'CASH WDL', l: 'Cash', g: 'Cash-in-hand' },
  { m: 'ATL/', l: 'Cash', g: 'Cash-in-hand' },
  { m: 'ATW/', l: 'Cash', g: 'Cash-in-hand' },
  { m: 'INT.PD', l: 'Bank Interest', g: 'Indirect Incomes' },
  { m: 'INTEREST', l: 'Bank Interest', g: 'Indirect Incomes' },
  { m: 'CASHBACK', l: 'Cashback Received', g: 'Indirect Incomes' },
  { m: 'CHRG', l: 'Bank Charges', g: 'Indirect Expenses' },
  { m: 'CHARGES', l: 'Bank Charges', g: 'Indirect Expenses' }
];
const NF = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = n => n == null || n === '' ? '' : NF.format(Number(n));
const dmy = d => d ? d.split('-').reverse().join('/') : '';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let S = { rows: [], opening: null, closing: null, meta: {}, fileName: '', ledgers: {}, rules: null, bank: '', company: '', from: '', to: '', mkBank: false };
let undoStack = [], pendingFile = null, downloads = null;

// ---------- storage of preferences ----------
function loadPrefs() {
  try { const p = JSON.parse(localStorage.getItem('stt.v1') || '{}'); return p; } catch (e) { return {}; }
}
// Settings only (rules, groups, toggles), never the statement: written after a pause, and when the page is hidden.
let prefsTimer = null;
function savePrefs() { clearTimeout(prefsTimer); prefsTimer = setTimeout(writePrefs, 300); }
addEventListener('pagehide', () => { if (prefsTimer) { clearTimeout(prefsTimer); writePrefs(); } });
function writePrefs() {
  prefsTimer = null;
  try {
    const groups = {}; for (const [k, v] of Object.entries(S.ledgers)) groups[k] = v.group;
    const prev = loadPrefs();
    localStorage.setItem('stt.v1', JSON.stringify({ rules: S.rules, autoParty: S.autoParty, titleCase: S.titleCase, removed: prev.removed, groups: Object.assign(prev.groups || {}, groups), banks: Object.assign(prev.banks || {}, S.meta.account && S.bank ? { [S.meta.account]: S.bank } : {}) }));
  } catch (e) { }
}
const prefs = loadPrefs();
S.rules = prefs.rules || DEFAULT_RULES.slice();
if (prefs.rules) for (const d of DEFAULT_RULES) if (!prefs.rules.some(r => r.m.toLowerCase() === d.m.toLowerCase()) && !(prefs.removed || []).includes(d.m)) S.rules.push(d);
S.autoParty = prefs.autoParty !== false;
// Title Case for ALL-CAPS party names: on unless turned off, so new exports keep the ledger names made before.
S.titleCase = prefs.titleCase !== false;

// ---------- the reading worker (js/app/read-worker.js) ----------
// pdf.js and the reader run in a worker so the page stays responsive; where a worker cannot start (file://) the
// same code runs here instead. The worker is started when the page loads, so it is warm when a file is chosen.
let RW = null, rwSeq = 0;
const rwWait = new Map();
function readWorker() {
  if (RW !== null) return RW || null;
  try { RW = new Worker('js/app/read-worker.js'); } catch (e) { RW = false; return null; }
  RW.onmessage = e => {
    const d = e.data, w = rwWait.get(d.id);
    if (!w) return;
    if (d.progress) { if (w.progress) w.progress(d.progress); return; }
    rwWait.delete(d.id); w.resolve(d);
  };
  RW.onerror = e => {
    if (e.preventDefault) e.preventDefault();
    const err = Object.assign(new Error('worker failed'), { worker: true });
    for (const w of rwWait.values()) w.reject(err);
    rwWait.clear(); try { RW.terminate(); } catch (x) { } RW = false;
  };
  return RW;
}
// null when there is no worker: the caller reads on the main thread
function rwCall(m, transfer, progress) {
  const w = readWorker();
  if (!w) return null;
  const id = ++rwSeq;
  return new Promise((resolve, reject) => { rwWait.set(id, { resolve, reject, progress }); w.postMessage(Object.assign({}, m, { id }), transfer || []); });
}
// Cancel: stop the worker (a fresh one starts with the next file)
function rwCancel() {
  if (!RW) return;
  try { RW.terminate(); } catch (e) { }
  RW = null;
  for (const w of rwWait.values()) w.resolve({ cancelled: true });
  rwWait.clear();
}
const rwWarm = () => { const p = rwCall({ op: 'warm' }); if (p) p.then(d => { window.__sttWorkerReady = { realPdfWorker: !!(d && d.realPdfWorker) }; }, () => { }); };
if ('requestIdleCallback' in window) requestIdleCallback(rwWarm, { timeout: 500 }); else setTimeout(rwWarm, 0);
// Adjust reading's re-readings go to the worker that holds the statement (null: read here)
function remoteMap() { const w = RW; return o => (RW && RW === w ? rwCall({ op: 'map', options: o }) : null); }
function mergePerf(list) { for (const x of list || []) PF.add(x.name, x.ms, PF.now()); }

// ---------- reading files ----------
// The pdf.js worker is bundled inline above (window.pdfjsWorker), so no worker file is needed.

function msg(t, err) { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; $('msg').style.whiteSpace = ''; progress(t); }
// A file that cannot be read: one plain sentence with one thing to do (no general tip under it)
function plainErr(t) { msg(t, true); $('msg').classList.add('plain'); }
// UI only: fill the bar from "Reading page X of Y"; hidden for any other message.
function progress(t) { const m = /page (\d+) of (\d+)/i.exec(t || ''), p = $('prog'); p.hidden = !m; $('cancelRead').hidden = !m; if (m) p.firstElementChild.style.width = (100 * m[1] / m[2]) + '%'; }
// Cancel a long read or OCR: the worker (or the OCR engine) is stopped; nothing half-read is shown
let CANCEL = false, OCRW = null, OCRRUN = 0;
// (OCR stops after the page it is on: tesseract cannot be stopped inside a page)
$('cancelRead').onclick = () => { CANCEL = true; OCRRUN++; rwCancel(); msg('Stopped. Choose a file to read it again.'); };
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2600); }

// What a file is, by its first bytes (js/core/inputs.js): a ".xls" may be a web page or text, a ".pdf" a picture.
// Files that are no statement are named in one sentence with one thing to do.
const NOT_STATEMENT = {
  empty: 'This file is empty: download the statement again from net banking.',
  image: 'This is a picture, not a statement file: download the statement from net banking as PDF or Excel and choose that file.',
  tally: 'This is a Tally export, not a bank statement: open the statement here first, then load this file under "Tally".',
  binary: 'This file is not a PDF, Excel or CSV statement: download the statement from net banking as PDF, Excel or CSV.'
};
async function kindOf(file) { return STT.inputs.sniff(new Uint8Array(await file.slice(0, 4096).arrayBuffer()), file.name).kind; }
let QUEUE = []; // the other accounts of a file, for "Next account"
// One file, or several (one account's statements, joined in date order: js/core/inputs.js mergeReadings).
async function readFiles(files) {
  files = [...files].filter(Boolean);
  if (files.length === 1) return readFile(files[0]);
  if (!files.length) return;
  CANCEL = false; QUEUE = [];
  const parts = [];
  try {
    for (const [i, f] of files.entries()) {
      msg(`Reading file ${i + 1} of ${files.length}: ${f.name}…`);
      const kind = await kindOf(f);
      if (NOT_STATEMENT[kind]) { plainErr(`${f.name}: ${NOT_STATEMENT[kind]}`); return; }
      const res = kind === 'pdf' ? await readPdf(f, null, true) : await readSheet(f);
      if (CANCEL) return;
      if (res && res.password) { plainErr(`${f.name} is locked with a password: open it on its own first, then the others together.`); return; }
      if (res && res.noText) { plainErr(`${f.name} is a scanned PDF: read it on its own with OCR, then the others together.`); return; }
      if (res && res.accounts) { plainErr(`${f.name} holds more than one account: open it on its own to choose one.`); return; }
      parts.push({ name: f.name, res });
    }
  } catch (e) { if (e && e.plain) { plainErr(e.message); return; } console.error(e); msg(e.message || String(e), true); return; }
  const merged = STT.inputs.mergeReadings(parts);
  if (merged.error) { plainErr(merged.error); return; }
  SRC = null; // (Adjust reading works on one file at a time)
  accept(merged, files.map(f => f.name).join(' + '));
  activity('Statements joined', `${parts.length} files · ${merged.rows.length} rows` + (merged.dropped ? ` · ${merged.dropped} overlapping kept once` : ''), null, 'file');
}
// A file with several accounts: one of them, or all one after another ("Next account").
function chooseAccount(res, fileName) {
  const list = res.accounts;
  const label = a => `Account ending ${STT.inputs.last4(a.account) || '?'} · ${a.res.rows.length} rows · ${dmy(a.res.rows[0].date)} – ${dmy(a.res.rows[a.res.rows.length - 1].date)}`;
  progress(''); // the file is read: no bar and no Cancel next to the question
  const m = $('msg');
  m.className = 'choose'; m.style.whiteSpace = '';
  m.innerHTML = `This file holds ${list.length} accounts. Choose one, or all of them one after another:<span class="acct-list">${list.map((a, i) => `<button type="button" class="dashed" data-acct="${i}">${esc(label(a))}<\/button>`).join('')}<button type="button" class="pri" data-acct="all">All ${list.length}, one after another<\/button><\/span>`;
  m.onclick = e => {
    const b = e.target.closest('[data-acct]'); if (!b) return;
    m.onclick = null;
    const pick = b.dataset.acct === 'all' ? list.slice() : [list[+b.dataset.acct]];
    QUEUE = pick.slice(1).map(a => ({ a, fileName }));
    openAccount(pick[0], fileName);
  };
  m.querySelector('[data-acct]').focus();
}
function openAccount(a, fileName) {
  SRC = null; // (Adjust reading works on a whole file; an account's part of one is read as it is)
  if (a.parties) seedParties(a.res.rows, a.parties);
  msg('');
  start(a.res, `${fileName} (account ending ${STT.inputs.last4(a.account)})`);
  nextAccountButton();
}
function nextAccountButton() {
  const b = $('nextAcct');
  b.hidden = !QUEUE.length;
  if (QUEUE.length) b.textContent = `Next account (ending ${STT.inputs.last4(QUEUE[0].a.account)}) ›`;
}
$('nextAcct').onclick = () => { const n = QUEUE.shift(); if (n) openAccount(n.a, n.fileName); };

async function readFile(file, password) {
  pendingFile = file; CANCEL = false; QUEUE = []; $('nextAcct').hidden = true;
  PF.reset(); const t0 = PF.now();
  msg('Reading ' + file.name + '…');
  try {
    const kind = await kindOf(file);
    if (NOT_STATEMENT[kind]) { plainErr(NOT_STATEMENT[kind]); return; }
    let res;
    if (kind === 'pdf') res = await readPdf(file, password);
    else res = await readSheet(file);
    if (!res || CANCEL) return;
    $('pw').classList.remove('show');
    if (res.accounts) { chooseAccount(res, file.name); return; }
    accept(res, file.name);
    const tr = PF.now(); requestAnimationFrame(() => setTimeout(() => { PF.add('paint', PF.now() - tr, tr); showPerf(PF.now() - t0); }));
  } catch (e) {
    // a file that is not what it says, or damaged: one plain sentence
    if (e && e.plain) { plainErr(e.message); return; }
    // a file the reader understood but could not read (no header) goes to the mapping screen; anything else is a bug
    if (e && e.reason) { if (!openMapping({ reason: e.reason }, file.name, true)) noRows({ reason: e.reason, debug: { header: '', after: [] } }); return; }
    console.error(e);
    msg(e.message || String(e), true);
  }
}
// 1.5: 100% → review silently; 90% or more → review with a note; below 90% or no rows → the mapping screen.
function accept(res, fileName) {
  if (!res.rows.length || res.accept === 'mapping') { if (openMapping(res, fileName, true)) return; if (!res.rows.length) { noRows(res); return; } }
  start(res, fileName);
  msg('');
  if (res.profile && !res.profile.builtin) toast(`Read the way you saved for this layout (${res.profile.name})`);
}

// ---------- saved readings (js/core/profiles.js) ----------
// Built-in profiles and the ones saved with "Use this reading", kept in this browser (localStorage).
function savedProfiles() { try { return STT.profiles ? STT.profiles.list(localStorage) : null; } catch (e) { return STT.profiles ? STT.profiles.builtins() : null; } }
function saveProfile(r, options, fileName) {
  if (!STT.profiles || !r.fingerprint || !SRC) return null;
  // (a sheet's header row is saved as the line the reader used, like a PDF's)
  const o = Object.assign({}, SRC.kind === 'sheet' ? r.options : options); delete o.manual; delete o.sheet; delete o.headerRow;
  try { return STT.profiles.save(localStorage, { fingerprint: r.fingerprint, options: o, name: (r.meta && r.meta.bank) || fileName.replace(/\.[^.]+$/, '').replace(/\d{4,}/g, '…') }); }
  catch (e) { toast('This browser could not save the reading.'); return null; }
}
function profileNote() {
  const n = (() => { try { return STT.profiles ? STT.profiles.list(localStorage).filter(p => !p.builtin).length : 0; } catch (e) { return 0; } })();
  $('profNote').textContent = '"Use this reading" also saves it for statements laid out like this one.' + (n ? ` Saved in this browser: ${n}.` : '');
}
$('profExport').onclick = () => {
  try {
    const text = STT.profiles.exportJSON(localStorage);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'statement-readings.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { toast('Could not export: ' + (e.message || e)); }
};
$('profImport').onchange = async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const n = STT.profiles.importJSON(localStorage, await f.text()); toast(n ? `Imported ${n} saved reading${n > 1 ? 's' : ''}` : 'No readings in that file'); profileNote(); }
  catch (x) { toast(x.message || String(x)); }
};

// ---------- "Adjust reading" (js/app/mapping.js) ----------
let SRC = null; // what was last read: { kind: 'pdf', pages } or { kind: 'sheet', sheets }, kept for the mapping screen
function openMapping(res, fileName, auto) {
  if (!SRC || !STT.mapping) return false;
  const reviewing = !auto && S.rows.length;
  msg('');
  profileNote();
  STT.mapping.open(SRC, {
    options: S.read && S.read.manual && reviewing ? S.read.manual : null,
    reason: res && res.reason,
    onUse: (r, options) => {
      r.ocr = SRC.ocr; r.manual = options;
      const saved = saveProfile(r, options, fileName);
      start(r, fileName);
      toast(`Reading applied: ${r.score.ok} of ${r.score.total} rows match the balance` + (saved ? '. Saved for statements laid out like this.' : ''));
      activity('Reading adjusted', `${r.rows.length} rows · ${r.score.ok} of ${r.score.total} match`, null, 'file');
    },
    onCancel: () => {
      if (reviewing) return;
      // nothing to go back to: the reading as found, or the upload screen with the reason
      if (res && res.rows && res.rows.length) { start(res, fileName); msg(''); }
      else noRows(res || {});
    }
  });
  return true;
}
// Never fail silently: say why nothing was read.
function noRows(res) {
  const d = res.debug || { header: '', after: [] };
  const why = res.reason || 'No dated rows';
  msg(`${why}. Is this a statement with a Date, Debit/Credit and Balance table?\n`
    + 'Header found: ' + (d.header || 'none') + '\n'
    + (d.after && d.after.length ? 'Next lines:\n' + d.after.map(l => '  ' + l).join('\n') : ''), true);
  $('msg').style.whiteSpace = 'pre-line';
}

let pdfDoc = null; // the open PDF, kept for OCR
function passwordAsk(wrong) {
  $('pw').classList.add('show'); $('pwd').focus();
  if (wrong) plainErr('That password did not open the PDF: check it and try again.');
  else msg('This PDF is locked. Enter its password (often your customer ID or date of birth).');
}
// quiet: one of several files; a locked or scanned PDF is reported back ({password} / {noText}), not asked about
async function readPdf(file, password, quiet) {
  const call = rwCall({ op: 'pdf', buf: await file.arrayBuffer(), password, profiles: savedProfiles(), party: partyOpts() }, null, p => msg(`Reading page ${p.page} of ${p.n}…` + (quiet ? ` (${file.name})` : '')));
  if (call) {
    let d = null;
    try { d = await call; } catch (e) { if (!e.worker) throw e; d = null; }
    if (d) {
      if (d.cancelled) return null;
      if (d.password) { if (quiet) return { password: true }; passwordAsk(d.wrong); return null; }
      if (d.error) throw Object.assign(new Error(d.error), { plain: d.plain });
      if (d.noText) { if (quiet) return { noText: true }; await readPdfHere(file, password, true); return null; }
      mergePerf(d.perf);
      SRC = { kind: 'pdf', pages: d.pages || null, remote: remoteMap() };
      seedParties(d.res.rows, d.parties);
      return d.res;
    }
  }
  return readPdfHere(file, password, false, quiet);
}
// The same on the main thread (no worker), and for OCR, which renders the pages here.
async function readPdfHere(file, password, scanned, quiet) {
  if (!window.pdfjsLib) throw new Error('The PDF reader did not load. Reload the page, or use the Excel/CSV download of the statement.');
  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try {
    doc = await PF.timeAsync('pdf open', () => pdfjsLib.getDocument({ data, password: password || undefined, isEvalSupported: false }).promise);
  } catch (e) {
    if (e && e.name === 'PasswordException') { if (quiet) return { password: true }; passwordAsk(!!password); return null; }
    throw Object.assign(new Error('This PDF is damaged or incomplete: download it again from net banking.'), { plain: true });
  }
  if (scanned) { pdfDoc = doc; SRC = null; offerOcr(doc.numPages); return null; }
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    msg(`Reading page ${p} of ${doc.numPages}…`);
    const page = await doc.getPage(p);
    pages.push(await PF.timeAsync('pdf.js text', async () => C.itemsFromTextContent((await page.getTextContent()).items)));
    page.cleanup();
  }
  if (!C.textCount(pages)) { if (quiet) return { noText: true }; pdfDoc = doc; SRC = null; offerOcr(doc.numPages); return null; }
  SRC = { kind: 'pdf', pages };
  return PF.time('reader A–I', () => STT.inputs.readPages(SRC.pages, p => C.readStatement(p, savedProfiles()), C.toLines));
}

async function readSheet(file) {
  const call = rwCall({ op: 'sheet', buf: await file.arrayBuffer(), name: file.name, profiles: savedProfiles(), party: partyOpts() });
  if (call) {
    let d = null;
    try { d = await call; } catch (e) { if (!e.worker) throw e; d = null; }
    if (d) {
      if (d.cancelled) return null;
      if (d.sheets) SRC = { kind: 'sheet', sheets: d.sheets, remote: remoteMap() };
      if (d.error) throw Object.assign(new Error(d.error), { reason: d.reason, plain: d.plain });
      mergePerf(d.perf);
      seedParties(d.res.rows, d.parties);
      return d.res;
    }
  }
  const sheets = C.workbookSheets(XLSX, new Uint8Array(await file.arrayBuffer()), file.name);
  SRC = { kind: 'sheet', sheets };
  const res = PF.time('reader A–I', () => C.readSheets(sheets, savedProfiles()));
  const acc = C.accountsOf(sheets, savedProfiles(), res);
  if (acc) res.accounts = acc;
  return res;
}

// ---------- scanned PDFs: OCR with tesseract.js (lib/tesseract, loaded only when asked) ----------
function offerOcr(n) {
  progress(''); // the file is read: no bar and no Cancel next to the question
  const m = $('msg');
  m.className = 'err ocr'; m.style.whiteSpace = '';
  m.innerHTML = `This looks like a scanned PDF: it has no text to read. <button type="button" class="linkbtn" id="ocrGo">Read with OCR<\/button> (about ${Math.max(1, Math.round(n * 4))} seconds; check every row afterwards). Or download the statement again from net banking as a text PDF or Excel file.`;
  $('ocrGo').onclick = () => runOcr().catch(e => { console.error(e); msg('OCR failed: ' + (e.message || e) + '. OCR needs the page served over http (for example Live Server), not opened as a file.', true); });
}
function loadScript(src) {
  return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('could not load ' + src)); document.head.appendChild(s); });
}
async function runOcr() {
  const doc = pdfDoc; if (!doc) return;
  msg('Loading the OCR engine…');
  if (!window.Tesseract) await loadScript('lib/tesseract/tesseract.min.js');
  CANCEL = false;
  const run = ++OCRRUN, stopped = () => run !== OCRRUN;
  const worker = OCRW = await Tesseract.createWorker('eng', 1, { workerPath: 'lib/tesseract/worker.min.js', corePath: 'lib/tesseract/', langPath: 'lib/tesseract/', workerBlobURL: false, gzip: true });
  const pages = [];
  try {
    for (let p = 1; p <= doc.numPages && !stopped(); p++) {
      msg(`OCR: reading page ${p} of ${doc.numPages}…`);
      const page = await doc.getPage(p);
      const scale = 2.5, vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas'); canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      const { data } = await worker.recognize(canvas);
      pages.push(C.itemsFromOcrWords(data.words, 1 / scale, page.getViewport({ scale: 1 }).height));
      page.cleanup();
    }
  } catch (e) { if (!stopped()) throw e; } finally { if (OCRW === worker) OCRW = null; await worker.terminate().catch(() => { }); }
  if (stopped()) return;
  SRC = { kind: 'pdf', pages, ocr: true };
  const res = C.readStatement(SRC.pages, savedProfiles(), { ocr: true });
  res.ocr = true;
  accept(res, (pendingFile && pendingFile.name) || 'scanned.pdf');
}

// ---------- state ----------
function start(res, fileName) {
  const groups = prefs.groups || {};
  // (a row with no amount is shown, and skipped unless the user picks a voucher type for it)
  S.rows = res.rows.map(r => ({ ...r, ledger: 'Suspense', vtype: r.debit || r.credit ? '' : 'Skip' }));
  S.opening = res.opening; S.closing = res.closing; S.meta = res.meta || {}; S.fileName = fileName; S.warnings = res.warnings || [];
  S.read = { score: res.score, strategy: res.strategy, accept: res.accept, reason: res.reason, options: res.options, layout: res.layout, join: res.join, sheet: res.sheet, ocr: !!res.ocr, manual: res.manual || null, scannedPages: res.scannedPages || null };
  S.ledgers = { Suspense: { group: 'Suspense A/c', create: true } };
  S.from = S.rows[0].date; S.to = S.rows[S.rows.length - 1].date;
  S.bank = (prefs.banks || {})[S.meta.account] || (S.meta.bank ? S.meta.bank + (S.meta.account ? ' - ' + S.meta.account.slice(-4) : '') : '');
  for (const r of S.rules) if (groups[r.l] == null && r.g) groups[r.l] = r.g;
  S._groups = groups;
  undoStack = [];
  const byRule = PF.time('rules', mapByRules), byParty = S.autoParty ? PF.time('J party', mapParties) : 0;
  S.autoNote = S.autoParty || byRule ? `Ledgers set automatically: ${byParty} by party name, ${byRule} by rules, ${S.rows.filter(r => r.ledger === 'Suspense').length} left in Suspense.` : '';
  $('autoParty').checked = S.autoParty; $('titleCase').checked = S.titleCase;
  S.tallyNote = ''; DONE = {};
  if (S.tally) setTimeout(() => { applyTally(false); undoStack = []; $('undo').disabled = true; });
  PF.time('render', show);
  snapshot();
  activity('Statement loaded', `${fileName} · ${S.rows.length} rows`, null, 'file');
}

// ---------- ledger list from Tally, saved in this browser per company ----------
// Names match ignoring case, spaces, dots, hyphens and other punctuation (C.nameKey): RAMESHKUMAR = "Ramesh Kumar".
const TL_KEY = 'stt.tallyLedgers.v1';
let TL = { names: [], files: [], map: {} };
function tlCompanyKey() { return C.nameKey($('company').value) || '_'; }
function tlAll() { try { return JSON.parse(localStorage.getItem(TL_KEY) || '{}'); } catch (e) { return {}; } }
function tlSet(names, files) {
  TL = { names, files, map: {} };
  for (const n of names) { const k = C.nameKey(n); if (k && !TL.map[k]) TL.map[k] = { name: n, parent: '' }; }
}
function loadTL() { const e = tlAll()[tlCompanyKey()] || {}; tlSet(e.names || [], e.files || []); }
function saveTL(names, files) {
  const all = tlAll(), key = tlCompanyKey();
  if (names.length) all[key] = { names, files, at: Date.now() }; else delete all[key];
  try { localStorage.setItem(TL_KEY, JSON.stringify(all)); } catch (e) { toast('This browser could not save the list; it lasts until the page is reloaded.'); }
  tlSet(names, files);
}
async function readLedgerList(files) {
  const found = [];
  for (const f of files) {
    if (f.name.toLowerCase().endsWith('.xml')) {
      const buf = new Uint8Array(await f.arrayBuffer());
      const utf16 = (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff);
      found.push(...C.ledgerNamesFromXml(new TextDecoder(utf16 ? 'utf-16' : 'utf-8').decode(buf)));
    } else {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      for (const sn of wb.SheetNames) found.push(...C.ledgerNamesFromGrid(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' })));
    }
  }
  if (!found.length) throw new Error('no ledger names found. Export List of Accounts from Tally as XML or Excel.');
  // Add to what is already saved for this company (Tally's spelling of a name, first seen, is kept).
  const names = TL.names.slice(), seen = new Set(names.map(C.nameKey));
  for (const n of found) { const k = C.nameKey(n); if (k && !seen.has(k)) { seen.add(k); names.push(n); } }
  saveTL(names, [...new Set(TL.files.concat(files.map(f => f.name)))]);
  pushUndo(); markExisting(); renderAll(); snapshot();
  toast(`${TL.names.length} ledgers loaded from Tally`);
}
// Ledgers found in Tally take Tally's spelling and are never written as masters; ledgers no longer found become new again.
function markExisting() {
  let n = 0;
  for (const name of Object.keys(S.ledgers)) {
    const was = S.ledgers[name], t = tallyName(name);
    if (!t) { if (was.exists) S.ledgers[name] = { group: was.newGroup || 'Sundry Creditors', create: true }; continue; }
    n++;
    if (t.name !== name) { for (const r of S.rows) if (r.ledger === name) r.ledger = t.name; delete S.ledgers[name]; }
    S.ledgers[t.name] = { group: t.parent || (was.exists ? was.group : 'As in Tally'), create: false, exists: true, newGroup: was.exists ? was.newGroup : was.group };
  }
  return n;
}
function renderTL() {
  const el = $('tlStatus');
  if (TL.names.length) {
    const co = $('company').value.trim();
    el.className = 'hint ok';
    el.innerHTML = `${TL.names.length} ledgers loaded from Tally${co ? ' for ' + esc(co) : ''} · <button type="button" class="linkbtn" id="tlClear">Clear<\/button>`;
  } else {
    el.className = 'hint';
    el.textContent = 'Nothing loaded: every ledger gets a master in the XML. Load the list so ledgers already in Tally keep their group.';
  }
}
loadTL();

function tallyName(name) { const k = C.nameKey(name); return (S.tally && S.tally.ledgers[k]) || TL.map[k] || null; }
function ensureLedger(name, sample) {
  if (!name || S.ledgers[name]) return;
  const t = tallyName(name);
  if (t && t.name === name) { S.ledgers[name] = { group: t.parent || 'As in Tally', create: false, exists: true }; return; }
  const g = (S._groups || {})[name] || (prefs.groups || {})[name] || (sample && sample.credit ? 'Sundry Debtors' : 'Sundry Creditors');
  S.ledgers[name] = { group: g, create: true };
}
function pruneLedgers() {
  const used = new Set(S.rows.map(r => r.ledger || 'Suspense'));
  for (const k of Object.keys(S.ledgers)) if (!used.has(k) && k !== 'Suspense') delete S.ledgers[k];
}
function pushUndo() { undoStack.push({ rows: S.rows.map(r => [r.ledger, r.vtype, r.narration]), ledgers: JSON.stringify(S.ledgers) }); if (undoStack.length > 30) undoStack.shift(); $('undo').disabled = false; }
function undo() {
  const o = undoStack.pop(); if (!o) return;
  S.rows.forEach((r, i) => { [r.ledger, r.vtype, r.narration] = o.rows[i]; }); S.ledgers = JSON.parse(o.ledgers);
  $('undo').disabled = !undoStack.length; renderAll(); snapshot();
}

// ---------- rendering ----------
// Upload → Review → Export: the step shown is "on", the ones before it "done".
function step(n) {
  [1, 2, 3].forEach(i => { const e = $('s' + i); e.classList.toggle('on', i === n); e.classList.toggle('done', i < n); if (i === n) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current'); });
}
function show() {
  $('drop').style.display = 'none'; $('banks').style.display = 'none'; $('review').classList.add('show');
  document.body.classList.add('reviewing');
  step(2);
  VIEW.top = 0; requestAnimationFrame(() => { $('tablebox').scrollTop = 0; });
  $('bank').value = S.bank; $('bankGroup').value = S.bankGroup || 'Bank Accounts'; $('company').value = S.company || ''; $('from').value = S.from; $('to').value = S.to; $('mkBank').checked = !!S.mkBank;
  $('fname').textContent = S.fileName;
  loadTL(); markExisting();
  renderAll();
}
function renderAll() { renderFigs(); renderRows(); renderLedgers(); renderRules(); renderList(); renderTL(); renderOffer(); }
// Ledgers offered for rows whose narrations share a known purpose (data/shapes.json "offers"): one line, one button.
const OFFERS = (((window.STT.data || {}).shapes || {}).offers || []).map(o => { try { return Object.assign({}, o, { rx: new RegExp(o.re, o.flags || '') }); } catch (e) { return null; } }).filter(Boolean);
function offerRows() {
  for (const o of OFFERS) { const rows = S.rows.filter(r => r.ledger !== o.ledger && o.rx.test(r.narration)); if (rows.length >= 2) return { o, rows }; }
  return null;
}
function renderOffer() {
  const el = $('offer'), f = offerRows();
  el.hidden = !f;
  $('tab-rules').classList.toggle('dot', !!f); $('tab-rules').title = f ? 'A mapping is offered here' : '';
  if (!f) { el.innerHTML = ''; return; }
  el.innerHTML = `${f.rows.length} rows ${esc(f.o.what)}. <button type="button" class="link" id="offerGo">Map them to ${esc(f.o.ledger)}<\/button>`;
}
document.addEventListener('click', e => {
  if (!e.target || e.target.id !== 'offerGo') return;
  const f = offerRows();
  if (!f) return;
  pushUndo();
  if (!S.ledgers[f.o.ledger]) S.ledgers[f.o.ledger] = { group: f.o.group, create: true };
  setLedger(f.rows, f.o.ledger);
  renderAll(); snapshot();
  toast(`${f.rows.length} row(s) mapped to ${f.o.ledger}`);
  activity('Ledger set', `${f.rows.length} rows → ${f.o.ledger}`, null, 'check');
});

function renderTallyNote() { $('tallyNote').textContent = S.tallyNote || 'Nothing loaded yet.'; $('tallyNote').classList.toggle('info', !!S.tallyNote); }
function renderFigs() {
  renderTallyNote();
  const dr = S.rows.reduce((a, r) => a + r.debit, 0), cr = S.rows.reduce((a, r) => a + r.credit, 0);
  const m = S.meta;
  const bad = S.rows.filter(r => !r.ok).length;
  const calcClose = S.opening == null ? null : Math.round((S.opening - dr + cr) * 100) / 100;
  const passed = !bad && (calcClose == null || Math.abs(calcClose - S.closing) < 0.01);
  // (no balance column: nothing to check the rows against)
  const unverified = S.rows.every(r => r.balance == null);
  const first = S.rows[0].date, last = S.rows[S.rows.length - 1].date;
  const nSus = S.rows.filter(r => (r.ledger || 'Suspense') === 'Suspense').length;
  $('rvTitle').textContent = [m.bank || 'Bank statement', m.account].filter(Boolean).join(' · ');
  $('rvSub').textContent = [m.holder, dmy(first) + ' – ' + dmy(last)].filter(Boolean).join(' · ');
  // (a foreign-currency account: its code, the amounts as printed, never converted)
  const cur = m.currency ? m.currency + ' ' : '₹';
  const rupee = v => v == null ? '—' : cur + fmt(v);
  const items = [
    ['Opening', rupee(S.opening), dmy(first)],
    ['Withdrawals', cur + fmt(dr), `${S.rows.filter(r => r.debit).length} debits`],
    ['Deposits', cur + fmt(cr), `${S.rows.filter(r => r.credit).length} credits`],
    ['Closing', rupee(S.closing), dmy(last)]
  ];
  const bb = $('balBadge');
  bb.className = 'score ' + (unverified ? 'amber' : passed ? 'green' : 'red');
  bb.textContent = unverified ? 'Unverified: no balance column' : passed ? `✓ Balanced: ${S.rows.length} of ${S.rows.length} rows match` : bad ? `${bad} of ${S.rows.length} rows do not match` : 'Closing balance differs';
  $('figs').innerHTML = items.map(([k, v, cap]) => `<div class="stat"><small>${k}<\/small><span class="cap">${esc(cap)}<\/span><strong>${esc(v)}<\/strong><\/div>`).join('')
    + `<div class="stat rows"><small>Transactions<\/small><strong>${S.rows.length}<\/strong><span class="cap">${nSus ? `${S.rows.length - nSus} mapped · <button type="button" class="linkbtn" data-show="sus">${nSus} in Suspense<\/button>` : 'all mapped'}<\/span><\/div>`;
  const ch = $('check');
  // OCR can misread a name or a narration even when every balance adds up.
  const ocr = S.read && S.read.ocr ? ' Read with OCR: check every row against the statement before export.' : '';
  // what else the reading needs said: a foreign currency, rows with no amount, scanned pages
  const notes = (m.currency ? ` Amounts are in ${m.currency} as printed; nothing is converted.` : '')
    + (S.rows.some(r => !r.debit && !r.credit) ? ` ${S.rows.filter(r => !r.debit && !r.credit).length} row(s) with no amount are shown and set to Skip.` : '')
    + (S.read && S.read.scannedPages ? ' ' + (S.warnings.find(w => /scanned images/.test(w)) || '') : '');
  if (unverified) {
    ch.className = 'warn'; ch.textContent = `No balance column: the ${S.rows.length} rows could not be checked against a running balance, so check the amounts against the statement before export.` + ocr + notes + (S.autoNote ? ' ' + S.autoNote : '');
  } else if (passed) {
    // (a passed check is one quiet line; with something to look at it is shown like a warning)
    ch.className = 'good' + (ocr || notes ? ' look' : ''); ch.textContent = `Balance check passed: opening − withdrawals + deposits = closing, and all ${S.rows.length} rows match the statement.` + ocr + notes + (S.autoNote ? ' ' + S.autoNote : '');
  } else if (ocr) {
    ch.className = 'bad'; ch.textContent = `${bad} row(s) do not match the statement balance (highlighted).` + ocr + notes;
  } else {
    ch.className = 'bad'; ch.textContent = `${bad} row(s) do not match the statement balance (highlighted). Pick "Balance mismatches" to see them and fix the amounts before exporting.` + (S.warnings || []).filter(w => !/running balance|scanned images/.test(w)).map(w => ' ' + w).join('') + notes;
  }
  // pages of a text PDF that are scans: OCR every page
  if (S.read && S.read.scannedPages && pendingFile) ch.insertAdjacentHTML('beforeend', ' <button type="button" class="linkbtn" id="ocrAll">Read every page with OCR<\/button>');
  // a reading below 100% may be the reader's fault, not the statement's
  if (!passed && SRC) ch.insertAdjacentHTML('beforeend', ' <button type="button" class="linkbtn" id="adjust2">Adjust reading<\/button>');
  $('adjust').hidden = !SRC;
  const opt = (v, t) => { $('filter').querySelector(`[value=${v}]`).textContent = t; };
  opt('map', `Mapped (${S.rows.length - nSus})`);
  opt('sus', `Unmapped, in Suspense (${nSus})`);
  opt('mis', `Balance mismatches (${bad})`);
  opt('skip', `Skipped / already in Tally (${S.rows.filter(r => r.vtype === 'Skip').length})`);
  CHECK = { bad, passed, unverified };
  renderReady();
}

// ---------- the export panel: what is ready, and how far the five steps are ----------
let CHECK = {}, DONE = {};
function renderReady() {
  if (!S.rows.length) return;
  const from = $('from').value, to = $('to').value, bank = $('bank').value.trim();
  const out = S.rows.filter(r => r.vtype !== 'Skip' && (!from || r.date >= from) && (!to || r.date <= to));
  const sus = out.filter(r => (r.ledger || 'Suspense') === 'Suspense').length, skipped = S.rows.length - out.length;
  const show = (v, t) => ` <button type="button" class="linkbtn" data-show="${v}">${t}<\/button>`;
  const line = (cls, t) => `<li${cls ? ` class="${cls}"` : ''}>${t}<\/li>`;
  $('ready').innerHTML = [
    CHECK.unverified ? line('todo', 'No balance column: check the amounts yourself') : CHECK.passed ? line('', 'The balance check passed')
      : CHECK.bad ? line('no', `${CHECK.bad} row${CHECK.bad === 1 ? ' does' : 's do'} not match the balance.` + show('mis', 'Show')) : line('no', 'The closing balance differs'),
    out.length ? line('', `${out.length} voucher${out.length === 1 ? '' : 's'} to export${skipped ? `, ${skipped} left out` : ''}`) : line('no', 'No rows in this date range'),
    sus ? line('todo', `${sus} go${sus === 1 ? 'es' : ''} to Suspense A/c.` + show('sus', 'Show')) : out.length ? line('', 'Every voucher has a ledger') : '',
    bank ? '' : line('todo', 'Enter the bank ledger name')
  ].join('');
  $('x1').classList.toggle('done', !!bank);
  $('x2').classList.toggle('done', !!DONE.ledgers);
  $('x4').classList.toggle('done', !!DONE.vouchers);
  $('fn1').textContent = baseName() + '_step1_ledgers.xml';
  $('fn2').textContent = baseName() + '_step2_vouchers.xml';
}
// "Show" next to a count: the rows it counts
$('review').addEventListener('click', e => {
  const b = e.target.closest('[data-show]'); if (!b) return;
  if (!DOCK.matches) side(false);
  $('q').value = ''; $('filter').value = b.dataset.show;
  $('tablebox').scrollTop = VIEW.top = 0; renderRows();
  $('filter').focus();
});

// ---------- the side panel: beside the rows on a wide window (it stays as it was left), over them on a narrow one ----------
const DOCK = matchMedia('(min-width:1040px)'), SIDE_KEY = 'stt-side';
const TABS = [...document.querySelectorAll('[role=tab]')];
let sideFrom = null;
function side(open, focus) {
  document.body.classList.toggle('side-open', open);
  $('sideOpen').setAttribute('aria-expanded', open);
  const over = open && !DOCK.matches;
  // (over the rows it is the only thing to use, so the keyboard stays in it)
  for (const el of [document.querySelector('.top'), document.querySelector('.main'), document.querySelector('.summary'), $('check')]) el.inert = over;
  if (over) $('side').setAttribute('role', 'dialog'); else $('side').removeAttribute('role');
  if (focus && open) { sideFrom = document.activeElement; TABS.find(t => t.ariaSelected === 'true' || t.getAttribute('aria-selected') === 'true').focus(); }
  else if (focus) (sideFrom && sideFrom.isConnected && sideFrom.offsetParent ? sideFrom : $('sideOpen')).focus();
}
function sideByUser(open) {
  if (DOCK.matches) try { localStorage.setItem(SIDE_KEY, open ? '1' : '0'); } catch (e) { }
  if (open) pickTab($('tab-export'));
  side(open, true);
  if (S.rows.length) step(open ? 3 : 2);
}
const dockSide = () => { let was = null; try { was = localStorage.getItem(SIDE_KEY); } catch (e) { } side(DOCK.matches && was !== '0'); };
function pickTab(t) {
  for (const x of TABS) { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !on; }
  document.querySelector('.side-body').scrollTop = 0;
}
for (const t of TABS) t.onclick = () => pickTab(t);
document.querySelector('.tabs').addEventListener('keydown', e => {
  const i = TABS.indexOf(e.target), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
  if (i < 0 || n == null) return;
  e.preventDefault(); const t = TABS[(n + TABS.length) % TABS.length]; pickTab(t); t.focus();
});
$('sideOpen').onclick = () => sideByUser(true);
$('sideClose').onclick = () => sideByUser(false);
$('shade').onclick = () => sideByUser(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !DOCK.matches && document.body.classList.contains('side-open') && !$('dlg').open) { e.preventDefault(); sideByUser(false); } });
DOCK.addEventListener('change', dockSide);
dockSide();

function visible() {
  const q = $('q').value.trim().toLowerCase(), f = $('filter').value;
  return S.rows.filter(r => {
    if (f === 'dr' && !r.debit) return false;
    if (f === 'cr' && !r.credit) return false;
    if (f === 'sus' && (r.ledger || 'Suspense') !== 'Suspense') return false;
    if (f === 'map' && (r.ledger || 'Suspense') === 'Suspense') return false;
    if (f === 'mis' && r.ok) return false;
    if (f === 'skip' && r.vtype !== 'Skip') return false;
    if (q && !(r.narration + ' ' + r.ref + ' ' + r.ledger).toLowerCase().includes(q)) return false;
    return true;
  });
}

// The grid is virtual: up to VIRTUAL rows are all drawn; beyond that only the rows in view and a margin, with
// spacers above and below (the rows' height is fixed), redrawn as the grid scrolls.
const VIRTUAL = 60, MARGIN = 20;
// (the window comes from the cached scroll position and box height: reading them right after a DOM change would
// lay the whole page out again, once per render)
let VIEW = { rows: [], start: 0, end: 0, rh: 46, top: 0, boxH: 0, measured: false };
if (window.ResizeObserver) new ResizeObserver(es => { VIEW.boxH = es[0].contentRect.height; }).observe($('tablebox'));
function rowHtml(r, i) {
  return `<tr data-id="${r.id}" aria-rowindex="${i + 2}" class="${r.ok ? '' : 'mis'}${r._sel ? ' sel' : ''}${r.vtype === 'Skip' ? ' skip' : ''}${(r.ledger || 'Suspense') === 'Suspense' ? ' sus' : ''}">
<td><input type="checkbox" class="pick" ${r._sel ? 'checked' : ''} aria-label="Tick row"><\/td>
<td class="d">${dmy(r.date)}<span class="ref-sub" title="${esc(r.ref)}">${esc(r.ref)}<\/span><\/td>
<td class="nar"><span class="nar-in" title="${esc(r.narration)}" contenteditable="plaintext-only" spellcheck="false" role="textbox" aria-label="Narration">${esc(r.narration)}<\/span><\/td>
<td class="ref"><span class="ref-in" title="${esc(r.ref)}">${esc(r.ref)}<\/span><\/td>
<td class="n dr">${r.debit ? fmt(r.debit) : ''}<\/td>
<td class="n cr">${r.credit ? fmt(r.credit) : ''}<\/td>
<td class="n">${fmt(r.balance)}${r.ok || r.calc == null ? '' : `<span class="calc">should be ${fmt(r.calc)}<\/span>`}<\/td>
<td><input class="led${(r.ledger || 'Suspense') === 'Suspense' ? ' is-sus' : ''}" list="ledgerList" value="${esc(r.ledger)}" title="${esc(r.ledger)}" aria-label="Ledger"><\/td>
<td><select class="vt" aria-label="Voucher type">${['', 'Payment', 'Receipt', 'Contra', 'Skip'].map(v => `<option value="${v}" ${r.vtype === v ? 'selected' : ''}>${v || 'Auto'}<\/option>`).join('')}<\/select><\/td>
<\/tr>`;
}
function windowOf(n) {
  if (n <= VIRTUAL) return [0, n];
  const rh = VIEW.rh;
  const first = Math.floor(Math.max(0, VIEW.top - 48) / rh);
  const start = Math.max(0, first - MARGIN);
  return [start, Math.min(n, first + Math.ceil((VIEW.boxH || 600) / rh) + MARGIN)];
}
function renderRows() {
  const rows = visible();
  const [start, end] = windowOf(rows.length);
  VIEW = Object.assign(VIEW, { rows, start, end });
  $('tb').innerHTML = rows.slice(start, end).map((r, k) => rowHtml(r, start + k)).join('');
  // the row height is fixed by the CSS: measured once, in the next frame (no extra layout)
  if (!VIEW.measured) requestAnimationFrame(() => {
    const tr = $('tb').firstElementChild;
    if (!tr || !tr.offsetHeight) return;
    VIEW.measured = true;
    if (tr.offsetHeight !== VIEW.rh) { VIEW.rh = tr.offsetHeight; pads(); }
  });
  pads();
  $('grid').setAttribute('aria-rowcount', rows.length + 1);
  $('more').textContent = rows.length === S.rows.length ? `${rows.length} rows` : `${rows.length} of ${S.rows.length} rows`;
  renderBulk();
}
// The bar for the ticked rows takes the place of the key hints under the table, so the rows do not move.
function renderBulk() {
  const n = S.rows.filter(r => r._sel).length, all = $('all'), rows = VIEW.rows, on = rows.filter(r => r._sel).length;
  all.checked = on > 0 && on === rows.length; all.indeterminate = on > 0 && on < rows.length;
  $('bulk').hidden = !n;
  $('bulkN').textContent = `${n} row${n === 1 ? '' : 's'} ticked`;
}
$('bulkClear').onclick = () => { for (const r of S.rows) r._sel = false; renderRows(); $('all').focus(); };
$('showAll').onclick = () => { $('q').value = ''; $('filter').value = 'all'; $('tablebox').scrollTop = VIEW.top = 0; renderRows(); $('q').focus(); };
// A phone shows the rows as cards of another height, so it is measured again.
matchMedia('(max-width:699px)').addEventListener('change', () => { VIEW.measured = false; if (S.rows.length) renderRows(); });
function pads() {
  const { rows, start, end } = VIEW;
  $('padTop').firstElementChild.style.height = (start * VIEW.rh) + 'px';
  $('padBot').firstElementChild.style.height = ((rows.length - end) * VIEW.rh) + 'px';
}
// Moves the window to where the view is now. Rows that stay in it are not touched, so a cell keeps its focus and an
// edit goes on while the grid scrolls. A cell that scrolls out of the window is left first, which saves its edit.
function moveWindow() {
  let [s, e] = windowOf(VIEW.rows.length);
  if (s === VIEW.start && e === VIEW.end) return;
  const tb = $('tb'), cell = tb.contains(document.activeElement) ? document.activeElement : null;
  if (cell) {
    const i = +cell.closest('tr').getAttribute('aria-rowindex') - 2;
    if (i < s || i >= e) { cell.blur(); [s, e] = windowOf(VIEW.rows.length); }
  }
  const { rows, start, end } = VIEW, html = (a, b) => rows.slice(a, b).map((r, k) => rowHtml(r, a + k)).join('');
  if (s >= end || e <= start) tb.innerHTML = html(s, e);
  else {
    for (let i = start; i < s; i++) tb.firstElementChild.remove();
    for (let i = end; i > e; i--) tb.lastElementChild.remove();
    if (s < start) tb.insertAdjacentHTML('afterbegin', html(s, start));
    if (e > end) tb.insertAdjacentHTML('beforeend', html(end, e));
  }
  VIEW.start = s; VIEW.end = e;
  pads();
}
let scrollQueued = false;
$('tablebox').addEventListener('scroll', () => {
  if (scrollQueued || VIEW.rows.length <= VIRTUAL) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    VIEW.top = $('tablebox').scrollTop;
    moveWindow();
  });
});
// Focus a cell of a row (drawing the row first when it is outside the window).
const CELLS = ['pick', 'nar-in', 'led', 'vt'];
function focusCell(id, cls) {
  let el = $('tb').querySelector(`tr[data-id="${id}"] .${cls}`);
  if (!el) {
    const i = VIEW.rows.findIndex(r => r.id === id); if (i < 0) return;
    $('tablebox').scrollTop = VIEW.top = Math.max(0, i * VIEW.rh - (VIEW.boxH || $('tablebox').clientHeight) / 2);
    renderRows();
    el = $('tb').querySelector(`tr[data-id="${id}"] .${cls}`);
  }
  if (!el) return;
  el.focus();
  el.closest('tr').scrollIntoView({ block: 'nearest' });
  if (cls === 'nar-in') { const s = getSelection(), rg = document.createRange(); rg.selectNodeContents(el); rg.collapse(false); s.removeAllRanges(); s.addRange(rg); }
  else if (cls === 'led') el.select();
}

function renderLedgers() {
  pruneLedgers();
  const counts = {}; for (const r of S.rows) counts[r.ledger || 'Suspense'] = (counts[r.ledger || 'Suspense'] || 0) + 1;
  $('ledgers').innerHTML = Object.entries(S.ledgers).sort((a, b) => (counts[b[0]] || 0) - (counts[a[0]] || 0)).map(([name, v]) => `<div data-l="${esc(name)}">
<label class="chk" style="margin:0"><input type="checkbox" class="mk" ${v.create ? 'checked' : ''} ${v.exists ? 'disabled title="Already in Tally"' : ''}> <span>${esc(name)}<\/span> <small class="hint" style="margin:0" title="Rows using this ledger">${counts[name] || 0}<\/small><\/label>
${v.exists
  ? `<span class="ltag old" title="Exists in Tally – unchanged">In Tally, used as it is<\/span>`
  : `<select class="grp" aria-label="Group for ${esc(name)}"><option selected>${esc(v.group)}<\/option><\/select>` +
    (v.create ? `<span class="ltag new">New – will be created under ${esc(v.group)}<\/span>` : `<span class="ltag off">Not created (unticked) – must already exist in Tally<\/span>`)}<\/div>`).join('');
  filterLedgers();
}
// UI only: a search box over the rendered ledger rows, shown when there are more than 12.
function filterLedgers() {
  const box = $('ledSearch'), items = [...$('ledgers').children];
  box.hidden = items.length <= 12;
  const q = box.hidden ? '' : box.value.trim().toLowerCase();
  for (const d of items) d.hidden = !!q && !d.dataset.l.toLowerCase().includes(q);
}
// A ledger's group list is filled when it is first used (focus, click or touch): hundreds of ledgers would
// otherwise build thousands of options nobody opens.
function fillGroup(sel) {
  if (sel.dataset.full) return;
  const cur = sel.value;
  sel.innerHTML = GROUPS.map(g => `<option ${g === cur ? 'selected' : ''}>${esc(g)}<\/option>`).join('') + (GROUPS.includes(cur) ? '' : `<option selected>${esc(cur)}<\/option>`);
  sel.dataset.full = '1';
}
['focusin', 'pointerdown', 'mousedown', 'touchstart'].forEach(ev => $('ledgers').addEventListener(ev, e => { if (e.target.classList && e.target.classList.contains('grp')) fillGroup(e.target); }, { passive: true }));
function fillGroupAll() { $('groupAll').innerHTML = '<option value="">Move all party ledgers to…<\/option>' + GROUPS.map(g => `<option>${esc(g)}<\/option>`).join(''); }
fillGroupAll();
function renderRules() {
  $('rules').innerHTML = S.rules.map((r, i) => `<div class="rule" data-i="${i}"><input class="rm" value="${esc(r.m)}" placeholder="Narration contains" aria-label="Narration contains"><span class="arr" aria-hidden="true">→<\/span><input class="rl" value="${esc(r.l)}" list="ledgerList" placeholder="Ledger" aria-label="Ledger"><button type="button" class="rx" aria-label="Remove rule">×<\/button><\/div>`).join('');
}
function renderList() {
  const names = new Set(['Suspense', 'Cash', 'Bank Charges', 'Bank Interest', ...Object.keys(S.ledgers), ...S.rules.map(r => r.l), ...Object.keys(prefs.groups || {})]);
  $('ledgerList').innerHTML = [...names].filter(Boolean).sort().map(n => `<option value="${esc(n)}">`).join('');
}

// ---------- actions ----------
function setLedger(rows, name) {
  name = (name || '').trim() || 'Suspense';
  const t = tallyName(name); if (t) name = t.name; // use Tally's own spelling
  for (const r of rows) { r.ledger = name; ensureLedger(name, r); }
}
function applyRules() {
  pushUndo();
  const n = mapByRules();
  renderAll(); savePrefs(); snapshot();
  toast(n ? `${n} row(s) mapped by rules` : 'No Suspense rows matched a rule');
  activity('Rules applied', `${n} row${n === 1 ? '' : 's'}`, null, 'check');
}
function mapByRules() {
  let n = 0;
  // each rule compiled once: "/regex/flags" or plain text (case ignored)
  const rules = S.rules.filter(r => r.m && r.l).map(r => {
    if (/^\/.+\/[a-z]*$/.test(r.m)) { try { const p = r.m.lastIndexOf('/'), rx = new RegExp(r.m.slice(1, p), r.m.slice(p + 1) || 'i'); return Object.assign({}, r, { test: (n) => rx.test(n) }); } catch (e) { return Object.assign({}, r, { test: () => false }); } }
    const m = r.m.toLowerCase();
    return Object.assign({}, r, { test: (n, lc) => lc.includes(m) });
  });
  if (!rules.length) return 0;
  for (const row of S.rows) {
    if ((row.ledger || 'Suspense') !== 'Suspense') continue;
    const t = row.narration.toLowerCase();
    const hit = rules.find(r => r.test(row.narration, t));
    if (hit) { if (hit.g && !S.ledgers[hit.l]) S.ledgers[hit.l] = { group: hit.g, create: true }; setLedger([row], hit.l); n++; }
  }
  return n;
}
// Special ledgers found in narrations (bank charges, interest, cash...). The first name in each list that
// already exists (a ledger here, a rule, a saved group or the Tally ledger list) is used; else the first.
const SPECIAL_LEDGERS = {
  'Bank Charges': [['Bank Charges'], 'Indirect Expenses'],
  'Interest Paid': [['Interest Paid', 'Bank Interest Paid'], 'Indirect Expenses'],
  'Interest Received': [['Bank Interest', 'Interest Received'], 'Indirect Incomes'],
  'TDS': [['TDS', 'TDS Receivable'], 'Current Assets'],
  'Cashback Received': [['Cashback Received'], 'Indirect Incomes'],
  'Insurance Premium': [['Insurance Premium'], 'Indirect Expenses'],
  'Fixed Deposit': [['Fixed Deposit'], 'Deposits (Asset)'],
  'Loan Account': [['Loan Account'], 'Loans (Liability)'],
  'Cash': [['Cash'], 'Cash-in-hand']
};
function specialLedgerName(kind) {
  const [names, group] = SPECIAL_LEDGERS[kind] || [[kind], 'Suspense A/c'];
  const known = {};
  for (const k of [...Object.keys(S.ledgers), ...S.rules.map(r => r.l), ...Object.keys(prefs.groups || {})]) known[C.nameKey(k)] = known[C.nameKey(k)] || k;
  for (const n of names) { const t = tallyName(n); if (t) return [t.name, group]; if (known[C.nameKey(n)]) return [known[C.nameKey(n)], group]; }
  return [names[0], group];
}
// Narration shapes learned from the party ledgers the user set by hand (Stage J), kept in this browser.
function learnedShapes() { try { return C.loadShapes(localStorage); } catch (e) { return {}; } }
const partyOpts = () => ({ learned: learnedShapes(), titleCase: S.titleCase });
// Party names per narration, cached for the options they were found with (the worker fills it for a new file).
let PARTY = { key: '', map: new Map() };
const partyKey = o => (o.titleCase === false ? '0' : '1') + JSON.stringify(o.learned || {});
function partyOf(narr, o) {
  const k = partyKey(o);
  if (PARTY.key !== k) PARTY = { key: k, map: new Map() };
  let x = PARTY.map.get(narr);
  if (!x) { x = C.extractParty(narr, o); PARTY.map.set(narr, x); }
  return x;
}
function seedParties(rows, list) {
  if (!list || list.length !== rows.length) return;
  PARTY = { key: partyKey(partyOpts()), map: new Map() };
  rows.forEach((r, i) => PARTY.map.set(r.narration, list[i]));
}
// When a row gets a party ledger by hand, learn where the name sits in its narration and use it for the other
// Suspense rows shaped the same. Returns how many other rows it filled.
function learnFrom(r, name) {
  if (!name || name === 'Suspense' || !r || !r.narration) return 0;
  const store = learnedShapes(), shape = C.shapeOf(r.narration), before = store[shape];
  if (!C.learn(store, r.narration, name) || store[shape] === before) return 0;
  try { C.saveShapes(localStorage, store); } catch (e) { }
  let n = 0;
  const o = { learned: store, titleCase: S.titleCase };
  for (const x of S.rows) {
    if (x === r || (x.ledger || 'Suspense') !== 'Suspense' || C.shapeOf(x.narration) !== shape) continue;
    const p = C.extractParty(x.narration, o).party;
    if (p) { setLedger([x], p); n++; }
  }
  return n;
}
function mapParties() {
  let n = 0;
  const seen = {}; for (const k of Object.keys(S.ledgers)) seen[k.toLowerCase()] = k;
  const o = partyOpts();
  for (const r of S.rows) {
    if ((r.ledger || 'Suspense') !== 'Suspense') continue;
    const x = partyOf(r.narration, o);
    if (x.ledger) {
      // the same path as a rule: create the ledger under its group if it is new, then set it
      const [name, group] = specialLedgerName(x.ledger);
      if (!S.ledgers[name]) S.ledgers[name] = { group: (S._groups || {})[name] || (prefs.groups || {})[name] || group, create: true };
      setLedger([r], name); n++;
      continue;
    }
    let p = x.party;
    if (!p) continue;
    p = seen[p.toLowerCase()] || (seen[p.toLowerCase()] = p); // same name in different case → one ledger
    setLedger([r], p); n++;
  }
  return n;
}
function useParties() {
  pushUndo();
  const n = mapParties();
  renderAll(); snapshot();
  toast(n ? `${n} row(s) now use the party name as ledger` : 'No party names found');
  activity('Party names applied', `${n} row${n === 1 ? '' : 's'}`, null, 'check');
}

// A ledger name as Tally spells it, when it is in Tally.
const inTally = name => { const t = name && tallyName(name); return t ? t.name : name; };
function exportOpts() {
  const typed = $('bank').value.trim(), bank = inTally(typed);
  return {
    bankLedger: bank, company: $('company').value.trim(), from: $('from').value, to: $('to').value,
    createBankLedger: $('mkBank').checked, bankGroup: $('bankGroup').value, holder: S.meta.holder, account: S.meta.account || '',
    ledgers: Object.fromEntries(Object.entries(S.ledgers).map(([k, v]) => [k, v.group])),
    // No master is ever written for a ledger that is in Tally (the bank ledger included), nor for an unticked one.
    skipMasters: Object.entries(S.ledgers).filter(([k, v]) => !v.create || v.exists || tallyName(k)).map(([k]) => inTally(k)).concat(tallyName(bank) ? [bank] : [])
  };
}
// part: 'all' (one file), 'masters' (Step 1) or 'vouchers' (Step 2). Returns {xml, n, masters, vouchers}.
function buildXml(part) {
  const o = Object.assign(exportOpts(), { part: part || 'all' });
  if (!o.bankLedger) { $('bank').focus(); toast('Enter the bank ledger name exactly as it is in Tally'); return null; }
  // Vouchers name ledgers that are in Tally with Tally's own spelling.
  const rows = S.rows.map(r => ({ ...r, ledger: inTally(r.ledger), vtype: r.vtype || '' }));
  const n = rows.filter(r => r.vtype !== 'Skip' && (!o.from || r.date >= o.from) && (!o.to || r.date <= o.to)).length;
  if (!n) { toast('No rows in that date range'); return null; }
  savePrefs();
  const p = PF.time('XML build', () => C.buildParts(rows, o));
  showPerf();
  return { xml: p.xml, n, masters: p.masters, vouchers: p.vouchers };
}
function baseName() { return (S.fileName || 'statement').replace(/\.[^.]+$/, ''); }

async function save(filename, data, mime) {
  if (downloads) {
    try { await downloads.save({ filename, data: new Blob([data], { type: mime }) }); toast('Saved ' + filename); return; }
    catch (e) { if (e && /declin|cancel|abort/i.test(e.code || e.name || e.message || '')) { toast('Download cancelled'); return; } }
  }
  try {
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Downloading ' + filename);
  } catch (e) { toast('This viewer blocks downloads. Use "View and copy XML".'); }
}

// ---------- what is already in Tally ----------
async function readTally(files) {
  const parts = Object.assign({}, S.tally && S.tally.parts); // files loaded earlier stay; reloading one replaces it
  for (const f of files) {
    const n = f.name.toLowerCase();
    let part;
    if (n.endsWith('.xml')) {
      const buf = new Uint8Array(await f.arrayBuffer());
      const utf16 = (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff);
      part = C.tallyFromXml(new TextDecoder(utf16 ? 'utf-16' : 'utf-8').decode(buf));
    } else {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      part = { ledgers: [], txns: [] };
      for (const sn of wb.SheetNames) {
        const r = C.tallyFromGrid(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' }));
        part.ledgers.push(...r.ledgers); part.txns.push(...r.txns);
      }
    }
    parts[f.name] = part;
  }
  const led = {}, txns = [];
  for (const part of Object.values(parts)) {
    for (const l of part.ledgers) { const k = C.nameKey(l.name); if (k && (!led[k] || (!led[k].parent && l.parent))) led[k] = l; }
    txns.push(...part.txns);
  }
  S.tally = { ledgers: led, txns, parts, files: Object.keys(parts) };
  applyTally(true);
}
function applyTally(announce) {
  if (!S.tally || !S.rows.length) return;
  pushUndo();
  // 1. Ledgers that exist in Tally: use Tally's spelling, never create or regroup them.
  const nLed = markExisting();
  // 2. Transactions already in Tally: mark them Skip.
  for (const r of S.rows) if (r.vtype === 'Skip' && r._dup) { r.vtype = ''; }
  for (const r of S.rows) r._dup = false;
  const hits = C.matchExisting(S.rows, S.tally.txns);
  for (const r of hits) { r._dup = true; r.vtype = 'Skip'; }
  S.tallyNote = `Checked against ${S.tally.files.join(', ')}: ${hits.length} transaction(s) already in Tally are set to Skip, and ${nLed} ledger(s) already in Tally will be used as they are.`;
  renderAll(); snapshot();
  if (announce) toast(`${hits.length} already in Tally · ${nLed} existing ledger(s)`);
  if (announce) activity('Tally export loaded', `${hits.length} already in Tally`, null, 'db');
}

// ---------- events ----------
$('tallyFile').onchange = () => { const f = [...$('tallyFile').files]; if (f.length) readTally(f).catch(e => toast('Could not read that file: ' + (e.message || e))); $('tallyFile').value = ''; };
$('tallyPick').onclick = () => $('tallyFile').click();
$('pick').onclick = e => { e.stopPropagation(); $('file').click(); };
$('zone').onclick = e => { if (!e.target.closest('button,input,form')) $('file').click(); };
$('zone').onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === $('zone')) { e.preventDefault(); $('file').click(); } };
$('file').onchange = () => { const f = [...$('file').files]; if (f.length) readFiles(f); $('file').value = ''; };
['dragenter', 'dragover'].forEach(t => $('zone').addEventListener(t, e => { e.preventDefault(); $('zone').classList.add('over'); }));
['dragleave', 'drop'].forEach(t => $('zone').addEventListener(t, e => { e.preventDefault(); $('zone').classList.remove('over'); }));
$('zone').addEventListener('drop', e => { const f = [...e.dataTransfer.files]; if (f.length) readFiles(f); });
$('pw').onsubmit = e => { e.preventDefault(); if (pendingFile) readFile(pendingFile, $('pwd').value); };
$('back').onclick = () => { $('review').classList.remove('show'); document.body.classList.remove('reviewing'); if (!DOCK.matches) side(false); $('drop').style.display = ''; $('banks').style.display = ''; step(1); S.rows = []; snapshot(); };
// working in the export panel is the Export step
['focusin', 'click'].forEach(ev => $('exportPanel').addEventListener(ev, () => { if (S.rows.length) step(3); }));
$('grid').addEventListener('focusin', () => { if (S.rows.length) step(2); });

$('q').oninput = () => { $('tablebox').scrollTop = VIEW.top = 0; renderRows(); };
$('filter').onchange = () => { $('tablebox').scrollTop = VIEW.top = 0; renderRows(); };
// Adjust reading needs the statement's text items: the worker keeps them until asked
async function adjust() {
  if (SRC && SRC.kind === 'pdf' && !SRC.pages) {
    const call = rwCall({ op: 'pages' });
    const d = call ? await call.catch(() => null) : null;
    if (!d || !d.pages) { toast('Read the file again to adjust the reading'); return; }
    SRC.pages = d.pages;
  }
  openMapping(null, S.fileName, false);
}
$('adjust').onclick = adjust;
$('check').addEventListener('click', e => { if (e.target.id === 'adjust2') adjust(); if (e.target.id === 'ocrAll') ocrAll(); });
// a text PDF with scanned pages: every page through OCR (the reading starts again from the upload screen)
async function ocrAll() {
  const f = pendingFile; if (!f) return;
  $('back').click();
  try { await readPdfHere(f, $('pwd').value || null, true); await runOcr(); }
  catch (e) { console.error(e); msg('OCR failed: ' + (e.message || e) + '. OCR needs the page served over http (for example Live Server), not opened as a file.', true); }
}
$('all').onchange = () => { const v = $('all').checked; visible().forEach(r => r._sel = v); renderRows(); };

const rowOf = el => S.rows[+el.closest('tr').dataset.id - 1];
$('tb').addEventListener('change', e => {
  const t = e.target, r = rowOf(t);
  if (t.classList.contains('pick')) { r._sel = t.checked; t.closest('tr').classList.toggle('sel', t.checked); renderBulk(); return; }
  pushUndo();
  if (t.classList.contains('led')) {
    const name = t.value.trim() || 'Suspense';
    // Apply to the ticked rows too when this row is ticked.
    const targets = r._sel ? S.rows.filter(x => x._sel) : [r];
    setLedger(targets, name);
    const more = targets.length === 1 ? learnFrom(r, name) : 0;
    if (more) toast(`Learned where the name sits in narrations like this: ${more} more row${more > 1 ? 's' : ''} set`);
    renderFigs(); renderLedgers(); renderList(); if (targets.length > 1 || more) renderRows();
  } else if (t.classList.contains('vt')) { r.vtype = t.value; t.closest('tr').classList.toggle('skip', t.value === 'Skip'); renderFigs(); }
  snapshot();
});
$('tb').addEventListener('focusout', e => {
  const t = e.target; if (!t.classList.contains('nar-in')) return;
  const r = rowOf(t), v = t.textContent.replace(/\s+/g, ' ').trim();
  if (v !== r.narration) { pushUndo(); r.narration = v; snapshot(); }
});
// Keyboard: ↑ ↓ between rows (in the ledger box ↓ opens the suggestions), ← → between cells (from the start or
// the end of the text), Enter saves and goes down, Esc puts a narration back as it was.
$('tb').addEventListener('keydown', e => {
  const t = e.target, cls = CELLS.find(c => t.classList.contains(c));
  if (!cls || e.altKey || e.ctrlKey || e.metaKey) return;
  const r = rowOf(t), i = VIEW.rows.indexOf(r), c = CELLS.indexOf(cls);
  const go = (di, dc) => {
    const ni = i + di, nc = c + dc;
    if (ni < 0 || ni >= VIEW.rows.length || nc < 0 || nc >= CELLS.length) return false;
    e.preventDefault();
    const id = VIEW.rows[ni].id;
    t.blur(); // saves the edit first (it may redraw the rows)
    focusCell(id, CELLS[nc]);
    return true;
  };
  const text = cls === 'nar-in' ? t.textContent : cls === 'led' ? t.value : '';
  const caret = cls === 'nar-in' ? (() => { const s = getSelection(); return s.rangeCount && s.isCollapsed ? (s.anchorOffset === 0 && (s.anchorNode === t || s.anchorNode === t.firstChild) ? 'start' : s.anchorOffset === (s.anchorNode.textContent || '').length && (s.anchorNode === t.lastChild || s.anchorNode === t) ? 'end' : '') : ''; })()
    : cls === 'led' ? (t.selectionStart === 0 && t.selectionEnd === 0 ? 'start' : t.selectionStart === text.length ? 'end' : '') : 'both';
  if (e.key === 'Escape' && cls === 'nar-in') { e.preventDefault(); t.textContent = r.narration; t.blur(); return; }
  if (e.key === 'Enter') { if (cls === 'nar-in' || cls === 'led') { e.preventDefault(); if (!go(1, 0)) t.blur(); } return; }
  if (e.key === 'ArrowDown' && cls !== 'led') { go(1, 0); return; }
  if (e.key === 'ArrowUp' && cls !== 'led') { go(-1, 0); return; }
  if (e.key === 'ArrowLeft' && (caret === 'start' || caret === 'both' || (cls === 'led' && !text))) { go(0, -1); return; }
  if (e.key === 'ArrowRight' && (caret === 'end' || caret === 'both')) { go(0, 1); }
});
// Ctrl+Z: the app's undo, except inside a box with an edit not saved yet (that is the box's own undo)
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z' || !$('review').classList.contains('show') || STT.mapping.isOpen()) return;
  const t = e.target;
  const unsaved = t.classList && (t.classList.contains('nar-in') ? t.textContent.replace(/\s+/g, ' ').trim() !== rowOf(t).narration
    : t.classList.contains('led') ? t.value !== t.defaultValue : (t.tagName === 'INPUT' && t.type !== 'checkbox') || t.tagName === 'TEXTAREA');
  if (unsaved) return;
  e.preventDefault();
  if (undoStack.length) { undo(); toast('Undone'); } else toast('Nothing to undo');
});
$('bulkApply').onclick = () => {
  const sel = S.rows.filter(r => r._sel);
  if (!sel.length) { toast('Tick some rows first'); return; }
  pushUndo(); setLedger(sel, $('bulkLedger').value); renderAll(); snapshot(); toast(`${sel.length} row(s) set to ${$('bulkLedger').value.trim() || 'Suspense'}`);
};
$('party').onclick = useParties;
$('undo').onclick = undo;
$('runRules').onclick = applyRules;
$('addRule').onclick = () => { S.rules.push({ m: '', l: '' }); renderRules(); $('rules').lastElementChild.querySelector('input').focus(); };
$('rules').addEventListener('input', e => {
  const i = +e.target.closest('.rule').dataset.i;
  if (e.target.classList.contains('rm')) S.rules[i].m = e.target.value; else S.rules[i].l = e.target.value;
  savePrefs(); snapshot();
});
$('rules').addEventListener('click', e => { if (e.target.classList.contains('rx')) { const gone = S.rules[+e.target.closest('.rule').dataset.i]; try { const p = loadPrefs(); p.removed = [...(p.removed || []), gone.m]; localStorage.setItem('stt.v1', JSON.stringify(p)); prefs.removed = p.removed; } catch (x) { } S.rules.splice(+e.target.closest('.rule').dataset.i, 1); renderRules(); savePrefs(); snapshot(); } });
$('titleCase').onchange = () => { S.titleCase = $('titleCase').checked; savePrefs(); toast(S.titleCase ? 'ALL-CAPS party names will be written in Title Case' : 'Party names will be kept as printed'); };
$('shapesExport').onclick = () => {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([C.exportShapes(localStorage)], { type: 'application/json' }));
    a.download = 'party-name-shapes.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { toast('Could not export: ' + (e.message || e)); }
};
$('shapesImport').onchange = async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const n = C.importShapes(localStorage, await f.text()); toast(n ? `Imported ${n} name shape${n > 1 ? 's' : ''}` : 'Nothing new in that file'); }
  catch (x) { toast(x.message || String(x)); }
};
$('autoParty').onchange = () => { S.autoParty = $('autoParty').checked; savePrefs(); toast(S.autoParty ? 'New statements will use party names as ledgers' : 'New statements will start in Suspense'); };
$('groupAll').onchange = () => {
  const g = $('groupAll').value; if (!g) return;
  pushUndo();
  const ruleLedgers = new Set(S.rules.map(r => r.l));
  let n = 0;
  for (const [k, v] of Object.entries(S.ledgers)) if (k !== 'Suspense' && !ruleLedgers.has(k) && !v.exists) { v.group = g; (S._groups = S._groups || {})[k] = g; n++; }
  $('groupAll').value = ''; renderLedgers(); savePrefs(); snapshot(); toast(`${n} party ledger(s) moved to ${g}`);
};
$('ledgers').addEventListener('change', e => {
  const name = e.target.closest('[data-l]').dataset.l;
  if (e.target.classList.contains('grp')) { S.ledgers[name].group = e.target.value; (S._groups = S._groups || {})[name] = e.target.value; savePrefs(); }
  else S.ledgers[name].create = e.target.checked;
  renderLedgers(); snapshot();
});
['bank', 'company', 'from', 'to'].forEach(id => $(id).addEventListener('input', () => { S[id] = $(id).value; renderReady(); snapshot(); }));
// The ledger list is saved per company: switching the company switches the list.
$('company').addEventListener('change', () => { loadTL(); if (S.rows.length) { markExisting(); renderAll(); snapshot(); } });
$('mkBank').onchange = () => { S.mkBank = $('mkBank').checked; snapshot(); };
$('bankGroup').onchange = () => { S.bankGroup = $('bankGroup').value; snapshot(); };

$('tlPick').onclick = () => $('tlFile').click();
$('tlFile').onchange = () => { const f = [...$('tlFile').files]; if (f.length) readLedgerList(f).catch(e => toast('Could not read that file: ' + (e.message || e))); $('tlFile').value = ''; };
function downloadXml() { const r = buildXml(); if (r) save(baseName() + '_tally.xml', r.xml, 'application/xml'); }
$('dlXml').onclick = downloadXml;
$('dlXml').addEventListener('click', () => { if ($('bank').value.trim()) activity('Tally XML downloaded', 'Ledgers and vouchers in one file', null, 'dl'); });
// Two-step export: Step 1 holds only ledger masters (All Masters), Step 2 only vouchers (Vouchers).
$('dlLedgers').onclick = () => {
  const r = buildXml('masters'); if (!r) return;
  if (!r.masters) { DONE.ledgers = true; renderReady(); toast('No new ledgers to create: go on to the vouchers'); return; }
  save(baseName() + '_step1_ledgers.xml', r.xml, 'application/xml');
  DONE.ledgers = true; renderReady();
  activity('Ledgers XML downloaded', `${r.masters} ledger${r.masters === 1 ? '' : 's'}`, null, 'dl');
};
$('dlVouchers').onclick = () => {
  const r = buildXml('vouchers'); if (!r) return;
  const p = { xml: r.xml, n: r.vouchers }, o = exportOpts();
  const total = S.rows.filter(x => x.vtype !== 'Skip' && (!o.from || x.date >= o.from) && (!o.to || x.date <= o.to)).reduce((a, x) => a + (x.debit || x.credit), 0);
  save(baseName() + '_step2_vouchers.xml', p.xml, 'application/xml');
  DONE.vouchers = true; renderReady();
  activity('Vouchers XML downloaded', `${p.n} voucher${p.n === 1 ? '' : 's'}`, total, 'dl');
};
$('tlStatus').onclick = e => {
  if (e.target.id === 'tlClear') { saveTL([], []); pushUndo(); markExisting(); renderAll(); snapshot(); toast('Tally ledger list cleared'); }
};
$('viewXml').onclick = () => { const r = buildXml(); if (!r) return; $('dlgT').textContent = `Tally XML · ${r.n} vouchers`; $('out').value = r.xml; $('dlg').showModal(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('out').value); toast('XML copied'); } catch (e) { $('out').select(); toast('Press Ctrl+C to copy'); } };
$('close').onclick = () => $('dlg').close();
// The import steps as a text file: which file goes where in Tally, and what to check afterwards.
function instructions() {
  const o = exportOpts(), b = baseName();
  const rows = S.rows.filter(x => x.vtype !== 'Skip' && (!o.from || x.date >= o.from) && (!o.to || x.date <= o.to));
  const sus = rows.filter(x => (x.ledger || 'Suspense') === 'Suspense').length;
  const make = Object.entries(S.ledgers).filter(([k, v]) => v.create && !v.exists && !tallyName(k));
  const L = [
    `Importing ${S.fileName || 'the statement'} into Tally`, '',
    `Bank ledger: ${o.bankLedger || '(enter it on the page before downloading)'}${o.createBankLedger ? ` (created under ${o.bankGroup})` : ' (must already exist in Tally)'}`,
    `Company: ${o.company || 'the company open in Tally'}`,
    `Period: ${dmy(o.from)} to ${dmy(o.to)} · ${rows.length} vouchers`, '',
    `1. In Tally open the company, then Gateway of Tally → Import (Alt+O) → Masters.`,
    `   Choose ${b}_step1_ledgers.xml and "Ignore duplicates" when asked. It creates ${make.length + (o.createBankLedger ? 1 : 0)} ledger(s).`,
    `2. Import (Alt+O) → Transactions. Choose ${b}_step2_vouchers.xml.`,
    `   Keep "Overwrite voucher when a voucher with same GUID exists" set to Yes: importing again replaces the vouchers instead of adding copies.`,
    `3. Check: the bank ledger's closing balance on ${dmy(o.to)} should be ₹${fmt(S.closing)} (the statement's).`,
    sus ? `4. ${sus} voucher(s) go to Suspense A/c: move them to the right ledgers in Tally, or set them on the page and export again.` : '4. No voucher goes to Suspense A/c.',
    '', 'Ledgers created in step 1:', ...(make.length ? make.map(([k, v]) => `  ${k} → ${v.group}`) : ['  (none)'])
  ];
  return L.join('\r\n') + '\r\n';
}
$('dlHow').onclick = () => { save(baseName() + '_import_instructions.txt', instructions(), 'text/plain'); activity('Instructions downloaded', 'Import steps for Tally', null, 'dl'); };
$('dlCsv').onclick = () => save(baseName() + '.csv', C.toCsv(S.rows), 'text/csv');
$('dlCsv').addEventListener('click', () => activity('CSV downloaded', `${S.rows.length} rows`, null, 'dl'));
$('dlXlsx').onclick = () => {
  const aoa = [['Date', 'Narration', 'Chq/Ref No', 'Withdrawal', 'Deposit', 'Balance', 'Ledger', 'Voucher type']].concat(S.rows.map(r => [dmy(r.date), r.narration, r.ref, r.debit || '', r.credit || '', r.balance, r.ledger, r.vtype || (r.debit ? 'Payment' : 'Receipt')]));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Statement');
  save(baseName() + '.xlsx', XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
};
$('dlXlsx').addEventListener('click', () => activity('Excel downloaded', `${S.rows.length} rows`, null, 'dl'));

// ---------- UI only: recent activity (in memory, never saved), ledger pill colour, toast tone ----------
const ACT = [];
const ACT_ICONS = {
  file: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  dl: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M4 17v3h16v-3"/>'
};
function activity(title, detail, amount, icon) {
  ACT.unshift({ title, detail, amount, icon, at: new Date() });
  if (ACT.length > 30) ACT.length = 30;
  renderActivity();
}
function renderActivity() {
  const t = d => 'Today · ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toUpperCase();
  $('actList').innerHTML = ACT.length ? ACT.slice(0, 6).map(a => `<li><span class="tile" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24">${ACT_ICONS[a.icon] || ACT_ICONS.file}<\/svg><\/span><div><b>${esc(a.title)}<\/b><small>${esc(a.detail)} · ${t(a.at)}<\/small><\/div>${a.amount != null ? `<span class="amt">₹${fmt(a.amount)}<\/span>` : '<span><\/span>'}<\/li>`).join('')
    : '<li class="act-empty">Nothing yet. Loads, mappings and downloads will show here.<\/li>';
  $('actClear').hidden = !ACT.length;
}
renderActivity();
$('actClear').onclick = () => { ACT.length = 0; renderActivity(); };
$('ledSearch').oninput = filterLedgers;
$('tb').addEventListener('input', e => { const t = e.target; if (t.classList.contains('led')) t.classList.toggle('is-sus', (t.value.trim() || 'Suspense') === 'Suspense'); });
new MutationObserver(() => { const e = $('toast'); e.classList.toggle('warn', /cancel|block|could not|enter the|tick some|no rows|no suspense|no party|no new|did not/i.test(e.textContent)); }).observe($('toast'), { childList: true, characterData: true, subtree: true });

addEventListener('claude:export', e => e.detail.setRows('#grid', S.rows.map(r => ({ Date: dmy(r.date), Narration: r.narration, 'Chq/Ref': r.ref, Withdrawal: r.debit || '', Deposit: r.credit || '', Balance: r.balance, Ledger: r.ledger }))));

// ---------- keep work across page reloads ----------
function snapshot() {
  const h = window.claude && window.claude.hot;
  if (h) h.snapshot(() => ({ S: { ...S, rows: S.rows.map(({ _sel, ...r }) => r) } }));
}
function boot(d) {
  if (d && d.S && d.S.rows && d.S.rows.length) { S = Object.assign(S, d.S); show(); }
}
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);

if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { downloads = d; }).catch(() => { });
})();
