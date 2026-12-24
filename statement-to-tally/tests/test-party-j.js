// Stage J unit tests: the general segment reader, data shapes, learned shapes and the Title Case setting
// (js/core/party.js). Made-up names and references only.
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const P = require('../js/core/party.js');

// a localStorage stand-in
const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

module.exports = async function run() {
  t.section('Stage J: segment kinds');
  t.eq('reference', P.kindOf('IN11122233344455'), 'R');
  t.eq('spaced account digits', P.kindOf('7820 3390 '), 'R');
  t.eq('date', P.kindOf('31-10-2026'), 'R');
  t.eq('IFSC', P.kindOf('SBIN0001234'), 'I');
  t.eq('VPA', P.kindOf('meera.n@okaxis'), 'V');
  t.eq('masked', P.kindOf('XXXXXX1234'), 'M');
  t.eq('bank name', P.kindOf('HDFC BANK LTD.'), 'B');
  t.eq('bank name cut off', P.kindOf('STATE BANK OF I'), 'B');
  t.eq('bank name cut off mid-word', P.kindOf('Kotak Mahi'), 'B');
  t.eq('channel words', P.kindOf('TRFR TO'), 'C');
  t.eq('remark words', P.kindOf('SERVICE REMUNERATION'), 'K');
  t.eq('a name', P.kindOf('ORBIT TRAVELS'), 'T');
  t.ok('a name that starts like a bank is not a bank', P.kindOf('BANK OF BARODA STAFF CLUB') === 'T');

  t.section('Stage J: general reader');
  const party = n => P.partyFrom(n);
  t.eq('TRFR TO:NAME', party('TRFR TO:MEERA NAIK'), 'Meera Naik');
  t.eq('repeated channel words come off', party('TRFR FROM:TRFR FROM KAVYA RAO'), 'Kavya Rao');
  t.eq('NEFT: the bank segment is dropped', party('NEFT:IN11122233344455/STATE BANK OF I/VIKRAM SOOD'), 'Vikram Sood');
  t.eq('INF: the last segment, the remark dropped', party('INF/NEFT/IN11122233344488/SBIN0001234/1234 5678 /SERVICE REMUNERATION /ROHITVERMA'), 'Rohitverma');
  t.eq('INF: name before the remark', party('INF/INFT/011122233344/12345678 /PRIYANAIDU /SERVICE REMUNERATION'), 'Priyanaidu');
  t.eq('UPI: the first name', party('UPI/ASHA RAO/asha@okicici/Payment/HDFC BANK/111122223333/ICIabc'), 'ASHA RAO');
  t.eq('UPI: a VPA before any name is Suspense', P.extractParty('UPI/zz99@ptyes/111122223333/QzXyWv'), { party: '' });
  t.eq('references around one name', party('1111222233334444:004201:SANJAY MEHRA'), 'Sanjay Mehra');
  t.eq('two unknown words are not guessed', P.extractParty('FN/SHP/31415926535897/C932384626433832- GST/,795028'), { party: '' });
  t.eq('a charge on an IMPS stays a charge', P.extractParty('CHRG/IMPS/201000/01-04-2026'), { ledger: 'Bank Charges' });

  t.section('Stage J: Title Case setting');
  t.eq('on by default', party('TRFR TO:MEERA NAIK'), 'Meera Naik');
  t.eq('off keeps the name as printed', P.partyFrom('TRFR TO:MEERA NAIK', { titleCase: false }), 'MEERA NAIK');
  t.eq('mixed case is never changed', party('TRFR TO:Meera NAIK'), 'Meera NAIK');

  t.section('Stage J: learned shapes');
  {
    const n1 = 'PAYOUT/111122223333/WEEKLY BONUS/RAVI KHANNA';
    const n2 = 'PAYOUT/444455556666/WEEKLY BONUS/NISHA GILL';
    t.eq('before learning: two text segments, no guess (Suspense)', P.partyFrom(n1), '');
    t.eq('the shape', P.shapeOf(n1), 'T/R/T/T');
    const s = {};
    t.ok('learns from the party the user chose', P.learn(s, n1, 'Ravi Khanna'));
    t.ok('does not learn a name that is not in the narration', !P.learn({}, n1, 'Someone Else'));
    t.eq('the same shape now gives the learned segment', P.partyFrom(n2, { learned: s }), 'Nisha Gill');
    t.eq('other shapes are untouched', P.partyFrom('TRFR TO:MEERA NAIK', { learned: s }), 'Meera Naik');
    t.eq('special ledgers still win', P.extractParty('PAYOUT/111122223333/CHARGES/GST', { learned: s }).ledger, 'Bank Charges');
    const st = store();
    P.saveShapes(st, s);
    t.eq('kept in storage', P.loadShapes(st), s);
    const st2 = store();
    t.eq('exported and imported', P.importShapes(st2, P.exportShapes(st)), 1);
    t.eq('imported shapes are used', P.partyFrom(n2, { learned: P.loadShapes(st2) }), 'Nisha Gill');
    let err = '';
    try { P.importShapes(st2, '{"format":"other"}'); } catch (e) { err = e.message; }
    t.ok('a wrong file is refused', /not a file of learned name shapes/.test(err), err);
  }

  t.section('Stage J: no bank in the code');
  {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'core', 'party.js'), 'utf8');
    // bank-specific layouts live in data/shapes.json; the code may only name banks in its BANK_NAME stop list
    const code = src.split('\n').filter(l => !/const BANK_NAME =/.test(l) && !/^\s*\/\//.test(l)).join('\n');
    t.ok('no bank names or bank checks in party.js', !/\b(?:kotak|canara|federal|icici|hdfc|sbi)\b|bank\s*===/i.test(code.replace(/'[^']*'|"[^"]*"/g, '')));
    const shapes = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'shapes.json'), 'utf8'));
    t.ok('every data shape compiles and has group 1', [...shapes.first, ...shapes.last].every(x => new RegExp(x.re, x.flags).source && (x.take === 'none' || /\((?!\?)/.test(x.re))));
  }
};
if (require.main === module) module.exports().then(() => t.done());
