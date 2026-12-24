// Stage I unit tests: reading profiles (js/core/profiles.js) and how the reader uses them; the Adjust-reading
// preview time. Synthetic statements only (tests/synthetic, made by tests/make-statements.py).
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { pagesOf } = require('./lib/real');
const PR = require('../js/core/profiles.js');
const R = require('../js/core/solve.js');
const MT = require('../js/core/meta.js');

const SYN = path.join(__dirname, 'synthetic');
// a localStorage stand-in
const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

module.exports = async function run() {
  t.section('Stage H: statement details');
  {
    const m = MT.detectMeta('Sample Statement\nAccount Name : ASHA RAO\nAccount No : 99887766\nIFSC : HDFC0001234\nStatement period 01/04/2026 to 30/04/2026');
    t.eq('bank from the IFSC prefix', m.bank, 'HDFC Bank');
    t.eq('account from its label', m.account, '99887766');
    t.eq('holder from its label', m.holder, 'ASHA RAO');
    t.eq('period', m.period, { from: '2026-04-01', to: '2026-04-30' });
    t.eq('period: "From: 01-Apr-2026 To: 30-Apr-2026"', MT.detectMeta('From: 01-Apr-2026 To: 30-Apr-2026').period, { from: '2026-04-01', to: '2026-04-30' });
    t.eq('period: "for the period 1 April 2026 - 30 April 2026"', MT.detectMeta('Statement for the period 1 April 2026 - 30 April 2026').period, { from: '2026-04-01', to: '2026-04-30' });
    t.eq('a holder is never taken from the table', MT.detectMeta('RAVI KUMAR', { tableLines: ['RAVI KUMAR'] }).holder, undefined);
  }

  t.section('Profiles: fingerprint and match');
  {
    const M = { cols: [{ x0: 40, x1: 90 }, { x0: 100, x1: 300 }, { x0: 400, x1: 460 }], header: { labels: ['Date', 'Narration', 'Balance (INR)'] } };
    const fp = PR.fingerprint(M, 'Sample Bank');
    t.eq('header text normalised', fp.header, 'date|narration|balance inr');
    t.eq('column middles as shares of the table width', fp.ratios, [0.06, 0.381, 0.929]);
    const p = { fingerprint: fp, options: { join: 'none' } };
    t.ok('the same layout matches', PR.match([p], fp) === p);
    t.ok('a little shifted still matches', PR.match([p], { ...fp, ratios: fp.ratios.map(r => r + 0.02) }) === p);
    t.eq('shifted by more than 4% does not', PR.match([p], { ...fp, ratios: fp.ratios.map(r => r + 0.06) }), null);
    t.eq('another header does not', PR.match([p], { ...fp, header: 'date|details|balance' }), null);
    t.eq('another bank does not', PR.match([p], { ...fp, bank: 'Other Bank' }), null);
    t.ok('no bank on one side: header and positions decide', PR.match([p], { ...fp, bank: '' }) === p);
    t.eq('no header and no bank: never matched on positions alone', PR.match([{ fingerprint: { ...fp, header: '', bank: '' }, options: {} }], { ...fp, header: '', bank: '' }), null);
    const mine = { fingerprint: fp, options: {} }, built = { fingerprint: fp, options: {}, builtin: true };
    t.ok('a saved profile beats a built-in one for the same layout', PR.match([built, mine], fp) === mine);
  }

  t.section('Profiles: the store');
  {
    const s = store();
    const fp = { header: 'date|narration|balance', ratios: [0.1, 0.5, 0.9], cols: 3, bank: '' };
    t.eq('empty at first (built-ins aside)', PR.list(s).filter(p => !p.builtin).length, 0);
    t.ok('built-in profiles come from data/profiles', PR.list(s).filter(p => p.builtin).length >= 1 || !fs.existsSync(path.join(__dirname, '..', 'data', 'profiles')));
    PR.save(s, { fingerprint: fp, options: { layout: 'centred', join: 'auto', columnTypes: {}, manual: true } });
    const saved = PR.list(s).filter(p => !p.builtin);
    t.eq('saved: one profile', saved.length, 1);
    t.eq('only reading options are kept, Auto ones dropped', saved[0].options, { layout: 'centred' });
    PR.save(s, { fingerprint: fp, options: { layout: 'bottom' } });
    t.eq('saving the same layout again replaces it', PR.list(s).filter(p => !p.builtin).map(p => p.options.layout), ['bottom']);
    const text = PR.exportJSON(s);
    t.ok('export: a JSON file naming its format', JSON.parse(text).format === 'stt-profiles' && JSON.parse(text).profiles.length === 1);
    const s2 = store();
    t.eq('import into another browser', PR.importJSON(s2, text), 1);
    t.eq('imported profile reads the same', PR.list(s2).filter(p => !p.builtin)[0].options, { layout: 'bottom' });
    let err = '';
    try { PR.importJSON(s2, '{"hello":1}'); } catch (e) { err = e.message; }
    t.ok('a file that is not a profiles file is refused', /not a profiles file/.test(err), err);
    PR.remove(s2, PR.list(s2).filter(p => !p.builtin)[0].id);
    t.eq('remove', PR.list(s2).filter(p => !p.builtin).length, 0);
  }

  t.section('Profiles: in the reader');
  {
    const f = path.join(SYN, 'mapping-ambiguous.pdf');
    if (!fs.existsSync(f)) { t.skip('reader profiles', 'run tests/make-statements.py first'); }
    else {
      const pages = await pagesOf(f);
      const auto = R.readStatement(pages, []);
      t.eq('ambiguous day/month: no profile, Adjust reading', auto.accept, 'mapping');
      // what "Use this reading" saves: the manual reading's fingerprint (that of the automatic reading) and options
      const manual = R.readStatement(pages, null, { options: { dateOrder: 'dmy' } });
      t.ok('the manual reading carries the layout fingerprint', manual.fingerprint && manual.fingerprint.cols > 0 && JSON.stringify(manual.fingerprint) === JSON.stringify(auto.fingerprint));
      const s = store();
      PR.save(s, { fingerprint: manual.fingerprint, options: { dateOrder: 'dmy' } });
      const again = R.readStatement(pages, PR.list(s));
      t.ok('the next upload: read by the saved profile, silently', again.strategy === 'profile' && again.accept === 'silent', `${again.strategy} ${again.accept}`);
      // a profile that reads worse than the automatic reading is not kept
      // (the balance column ignored: nothing checks the reading)
      const bad = [{ fingerprint: auto.fingerprint, options: { columnTypes: { '#4': 'ignore' } }, name: 'wrong' }];
      const r = R.readStatement(pages, bad);
      t.ok('a profile is only a hint: a worse one loses to the automatic reading', r.strategy === 'auto' && r.profileBeaten && r.profileBeaten.name === 'wrong', r.strategy);
      // the preview in Adjust reading: a reading plus the preview lines, well within 150 ms
      const t0 = Date.now();
      for (let i = 0; i < 5; i++) { R.previewLines(pages, 40, { dateOrder: 'dmy' }); R.readStatement(pages, null, { options: { dateOrder: 'dmy' } }); }
      const ms = (Date.now() - t0) / 5;
      t.ok(`Adjust reading preview in ${ms.toFixed(0)} ms (under 150 ms with the 60 ms pause)`, ms + 60 < 150, `${ms.toFixed(0)} ms`);
    }
  }
};
if (require.main === module) module.exports().then(() => t.done());
