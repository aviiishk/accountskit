/* The reading worker: pdf.js text extraction, the reader (stages A–I) and party names (stage J) off the page's
   main thread, so the page never freezes while a statement is read. Started by js/app/app.js when the page loads
   (so it is warm when a file is chosen); the page falls back to reading on the main thread where workers cannot
   start (a page opened from disk, file://).

   Messages in:  { id, op: 'warm' }
                 { id, op: 'pdf', buf, password, profiles, party }      buf: the file's ArrayBuffer (transferred)
                 { id, op: 'sheet', buf, name, profiles, party }
                 { id, op: 'pages' }                                    the last PDF's text items, for Adjust reading
   Messages out: { id, progress: { page, n } } while reading pages, then one of
                 { id, ok: true, res, parties, perf, pages? }           res without its internal model; pages when
                                                                        the reading goes to Adjust reading
                 { id, password: true, wrong }                          the PDF is locked (wrong: a password was given)
                 { id, noText: true, numPages }                         no text at all: a scan, for OCR
                 { id, error, reason? }
   pdf.js parses the file in its own nested worker (started once, at 'warm'), so while it extracts page n+1 this
   worker already turns page n into typed tokens (stages A–B). pdf.js asks window.location whether its worker
   script is same-origin: a worker has no window, so it is given one that holds only the location. */
importScripts('../../lib/pdf.min.js', '../core/perf.js', '../core/normalise.js', '../core/pdf-lines.js', '../core/data.js',
  '../core/tokens.js', '../core/layout.js', '../core/meta.js', '../core/profiles.js', '../core/solve.js', '../core/inputs.js', '../core/sheets.js', '../core/party.js');
// (pdf.js names a file that is not a PDF, or is cut short, in its own words: the page says it plainly)
const DAMAGED = 'This PDF is damaged or incomplete: download it again from net banking.';

const STT = self.STT, PF = STT.perf;
let lastPages = null, lastSheets = null;
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../../lib/pdf.worker.min.js', self.location).href;
self.window = { location: self.location };
let PW = null;
const pdfWorker = () => PW || (PW = new pdfjsLib.PDFWorker());

function parties(rows, o) {
  // one extraction per distinct narration
  const seen = new Map();
  return rows.map(r => { let x = seen.get(r.narration); if (!x) { x = STT.party.extractParty(r.narration, o || {}); seen.set(r.narration, x); } return x; });
}
function done(id, res, party, withPages) {
  const p = PF.time('J party', () => parties(res.rows, party));
  const mapping = !res.rows.length || res.accept === 'mapping';
  delete res.model;
  postMessage({ id, ok: true, res, parties: p, perf: PF.summary(), pages: withPages && mapping ? lastPages : undefined });
}

async function readPdf(m) {
  let doc;
  try {
    doc = await PF.timeAsync('pdf open', () => pdfjsLib.getDocument({ data: new Uint8Array(m.buf), password: m.password || undefined, isEvalSupported: false, worker: pdfWorker() }).promise);
  } catch (e) {
    if (e && e.name === 'PasswordException') return postMessage({ id: m.id, password: true, wrong: !!m.password });
    return postMessage({ id: m.id, error: DAMAGED, plain: true });
  }
  const numPages = doc.numPages;
  const text = p => doc.getPage(p).then(async page => { const tc = await page.getTextContent(); page.cleanup(); return tc.items; });
  const pages = [], toks = [], typed = [];
  const t0 = PF.now();
  let next = text(1);
  for (let p = 1; p <= numPages; p++) {
    postMessage({ id: m.id, progress: { page: p, n: numPages } });
    const items = await next;
    if (p < numPages) next = text(p + 1); // pdf.js works on the next page while this one is typed here
    const it = STT.pdfLines.itemsFromTextContent(items);
    pages.push(it);
    const tk = PF.time('A tokens', () => STT.tokens.fromItems(it, p));
    toks.push(tk);
    typed.push(PF.time('B typing', () => STT.layout.typePage(tk, p - 1)));
  }
  PF.add('pdf.js + A–B', PF.now() - t0, t0);
  doc.destroy();
  if (!STT.pdfLines.textCount(pages)) { lastPages = null; return postMessage({ id: m.id, noText: true, numPages }); }
  lastPages = pages; lastSheets = null;
  STT.solve.primeTokens(pages, toks);
  STT.layout.primeTyped(toks, typed);
  const res = PF.time('reader A–I', () => STT.inputs.readPages(pages, p => STT.solve.readStatement(p, m.profiles || null), STT.pdfLines.toLines));
  // (each account's own reading, with its party names; the page shows a choice)
  if (res.accounts) for (const a of res.accounts) { a.parties = parties(a.res.rows, m.party); delete a.res.model; }
  done(m.id, res, m.party, true);
}

function readSheet(m) {
  if (!self.XLSX) PF.time('xlsx load', () => importScripts('../../lib/xlsx.full.min.js'));
  let sheets;
  try { sheets = PF.time('sheet parse', () => STT.sheets.workbookSheets(self.XLSX, new Uint8Array(m.buf), m.name)); }
  catch (e) { return postMessage({ id: m.id, error: e.message || String(e), reason: e.reason, plain: !!e.plain }); }
  lastSheets = sheets; lastPages = null;
  let res;
  try { res = PF.time('reader A–I', () => STT.sheets.readSheets(sheets, m.profiles || null)); }
  catch (e) { return postMessage({ id: m.id, error: e.message || String(e), reason: e.reason, sheets }); }
  // (a workbook with one account per sheet)
  const acc = STT.sheets.accountsOf(sheets, m.profiles || null, res);
  if (acc) { res.accounts = acc; for (const a of acc) { a.parties = parties(a.res.rows, m.party); delete a.res.model; } }
  const p = PF.time('J party', () => parties(res.rows, m.party));
  delete res.model;
  postMessage({ id: m.id, ok: true, res, parties: p, perf: PF.summary(), sheets });
}

// Adjust reading: the statement this worker last read, with the screen's options
function preview(m) {
  const o = m.options || {};
  let model = null;
  try {
    if (lastPages) {
      const a = STT.solve.adjust(lastPages, o);
      delete a.res.model;
      return postMessage({ id: m.id, ok: true, model: a.model, res: a.res });
    }
    if (lastSheets) {
      model = STT.sheets.previewSheet(lastSheets, o, 30);
      const res = STT.sheets.readSheets(lastSheets, null, { options: Object.assign({ sheet: model.sheet }, o) });
      delete res.model;
      return postMessage({ id: m.id, ok: true, model, res });
    }
    postMessage({ id: m.id, error: 'Read the file again to adjust the reading' });
  } catch (e) { postMessage({ id: m.id, model, error: e.message || String(e), reason: e.reason }); }
}

onmessage = async e => {
  const m = e.data;
  PF.reset();
  try {
    if (m.op === 'warm') { await pdfWorker().promise; postMessage({ id: m.id, ok: true, realPdfWorker: !!PW._webWorker }); }
    else if (m.op === 'pdf') await readPdf(m);
    else if (m.op === 'sheet') readSheet(m);
    else if (m.op === 'map') preview(m);
    else if (m.op === 'pages') postMessage({ id: m.id, ok: true, pages: lastPages });
  } catch (x) {
    postMessage({ id: m.id, error: (x && x.message) || String(x), reason: x && x.reason, plain: !!(x && x.plain) });
  }
};
