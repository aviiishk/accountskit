// The real statements used for acceptance tests. The PDFs and their expected values are git-ignored
// (they hold real names and account numbers); every test that needs them skips itself when absent.
const fs = require('fs');
const path = require('path');

// The statements' file names live in tests/real/files.json (git-ignored too: names can hold account digits):
// { "<key>": "<file name in tests/real>" }.
const KEYS = ['federal', 'kotak', 'canara', 'kotakYear', 'icici', 'bob'];
const TESTS = path.join(__dirname, '..');
const REAL_DIR = path.join(TESTS, 'real');
const FILES = (() => { try { return JSON.parse(fs.readFileSync(path.join(REAL_DIR, 'files.json'), 'utf8')); } catch (e) { return {}; } })();
const REAL = Object.fromEntries(KEYS.map(k => [k, FILES[k] || '']));
const realPath = key => path.join(REAL_DIR, REAL[key]);
const haveReal = key => !!REAL[key] && fs.existsSync(realPath(key));

// tests/real/expectations.json (git-ignored): { "<key>": { rows, opening, closing, ... } }
function expectations() {
  const f = path.join(REAL_DIR, 'expectations.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}

let pdfjs = null;
function loadPdfjs() {
  if (pdfjs) return pdfjs;
  // pdf.js warns that it cannot polyfill canvas classes; text extraction does not need them.
  const warn = console.warn, log = console.log;
  console.warn = console.log = (...a) => { if (!/polyfill|canvas/i.test(String(a[0]))) log(...a); };
  try { pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); } finally { console.warn = warn; console.log = log; }
  return pdfjs;
}

// Same item extraction as the page (js/core/pdf-lines.js itemsFromTextContent).
async function pagesOf(file, password) {
  const lib = loadPdfjs();
  const data = new Uint8Array(fs.readFileSync(file));
  const doc = await lib.getDocument({ data, password, verbosity: 0, isEvalSupported: false }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    // (the page's own conversion: turned text is turned back there)
    pages.push(require('../../js/core/pdf-lines.js').itemsFromTextContent(tc.items));
  }
  await doc.destroy();
  return pages;
}

module.exports = { REAL, realPath, haveReal, expectations, pagesOf, loadPdfjs };
