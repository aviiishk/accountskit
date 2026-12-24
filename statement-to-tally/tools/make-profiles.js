// node tools/make-profiles.js — writes data/profiles/<bank>.json, the built-in reading profiles, from the real
// statements in tests/real/ (git-ignored). A profile holds only the layout's fingerprint (header words, column
// positions, bank name) and the reading options; never a name, an account number or a transaction.
// Run node tools/build-data.js afterwards. The reader must read every statement as well without these profiles
// (tests/test-real.js checks both).
const fs = require('fs');
const path = require('path');
const { pagesOf } = require('../tests/lib/real');
const R = require('../js/core/solve.js');

const ROOT = path.join(__dirname, '..');
const REAL = path.join(ROOT, 'tests', 'real');
const OUT = path.join(ROOT, 'data', 'profiles');
const SLUG = { 'Kotak Mahindra Bank': 'kotak', 'Canara Bank': 'canara', 'Federal Bank': 'federal', 'ICICI Bank': 'icici' };

(async () => {
  if (!fs.existsSync(REAL)) { console.log('no tests/real/: nothing to do'); return; }
  fs.mkdirSync(OUT, { recursive: true });
  const done = new Set();
  for (const f of fs.readdirSync(REAL).filter(f => /\.pdf$/i.test(f)).sort()) {
    let pages;
    try { pages = await pagesOf(path.join(REAL, f)); } catch (e) { console.log('skipped', f.replace(/\d{4,}/g, '…'), '(' + (e.message || e) + ')'); continue; }
    const res = R.readStatement(pages, null);
    // a statement that never names its bank (ICICI's only shows it in a logo): the file name says which
    const named = Object.keys(SLUG).find(b => new RegExp('\\b' + b.split(' ')[0] + '\\b', 'i').test(f));
    const bank = (res.fingerprint && res.fingerprint.bank) || named;
    const slug = SLUG[bank];
    if (!slug || done.has(slug) || res.accept !== 'silent') continue;
    done.add(slug);
    // the options as the mapping screen names them: every column's role by its header label
    const columnTypes = {};
    res.model.cols.forEach(c => { const r = res.roles[c.id]; if (c.label && r) columnTypes[c.label] = r === 'valueDate' ? 'vdate' : r; });
    const profile = {
      _readme: 'Built-in reading profile (tools/make-profiles.js). Only a hint: the reader scores it like any reading.',
      id: slug,
      name: bank,
      bank,
      fingerprint: res.fingerprint,
      options: { columnTypes, layout: res.layout, join: res.join, dateOrder: res.dateOrder }
    };
    fs.writeFileSync(path.join(OUT, slug + '.json'), JSON.stringify(profile, null, 1) + '\n');
    console.log('wrote', slug, res.fingerprint.header);
  }
})();
