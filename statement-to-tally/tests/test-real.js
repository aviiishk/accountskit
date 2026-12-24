// 7.1 Real statements (tests/real/*.pdf, git-ignored; skipped when absent). The expected values live in the
// git-ignored tests/real/expectations.json because they contain real names. Every statement is read by the
// universal reader with NO bank profile. Kotak, Canara and Federal are also compared row by row with the reader as
// it was before the universal reader (snapshots in tests/real/oracle/, git-ignored); every difference is printed.
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { REAL, realPath, haveReal, expectations, pagesOf } = require('./lib/real');
const R = require('../js/core/solve.js');
const P = require('../js/core/party.js');
const PR = require('../js/core/profiles.js');

// The app's default rules (narration contains → ledger), applied BEFORE party names, as the app does.
const RULES = ['ATM', 'CASH WDL', 'ATL/', 'ATW/', 'INT.PD', 'INTEREST', 'CASHBACK', 'CHRG', 'CHARGES'];
const ruleHit = narr => RULES.some(m => narr.toLowerCase().includes(m.toLowerCase()));
// The party, ignoring case (title-casing is a separate setting) but never split (a Kotak name joined without spaces must stay one word).
const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const inSuspense = narr => { const x = P.extractParty(narr); return !x.ledger && !x.party && !ruleHit(narr); };
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.005;
const ORACLE = path.join(__dirname, 'real', 'oracle');

module.exports = async function run(report = []) {
  const exp = expectations();
  for (const k of Object.keys(REAL)) {
    t.section('Real statement: ' + k);
    if (!haveReal(k)) { t.skip(k, 'PDF not present'); continue; }
    const e = exp[k];
    if (!e) { t.skip(k, 'no entry in tests/real/expectations.json'); continue; }
    const pages = await pagesOf(realPath(k));
    const t0 = Date.now();
    const res = R.readStatement(pages, null); // no profile
    const ms = Date.now() - t0;
    const rows = res.rows;
    const sus = rows.filter(r => inSuspense(r.narration)).length;
    t.eq('rows', rows.length, e.rows);
    t.eq('opening', res.opening, e.opening);
    t.eq('closing', res.closing, e.closing);
    t.eq('0 balance mismatches', rows.filter(r => !r.ok).length, 0);
    t.ok('balance score 100%, accepted silently', res.score.ok === res.score.total && res.accept === 'silent', `${res.score.ok}/${res.score.total} ${res.accept} ${res.layout}/${res.join} ${JSON.stringify(res.issues)}`);
    if (e.maxSuspense != null) t.ok(`at most ${e.maxSuspense} Suspense`, sus <= e.maxSuspense, `${sus}`);
    if (e.holder) t.eq('holder', res.meta.holder, e.holder);
    if (e.bank) t.eq('bank', res.meta.bank, e.bank);
    for (const n of e.narrations || []) t.ok(`narration kept: ${n.slice(0, 12)}…`, rows.some(r => r.narration === n));
    if (e.partyOnRows) {
      const re = new RegExp(e.partyOnRows.pattern);
      const hit = rows.filter(r => re.test(r.narration));
      t.ok(`party ${e.partyOnRows.party.slice(0, 4)}… on all ${e.partyOnRows.count} rows`, hit.length === e.partyOnRows.count && hit.every(r => key(P.partyFrom(r.narration)) === key(e.partyOnRows.party)), `${hit.length} rows`);
    }
    if (e.partyNames != null) t.eq('rows with a party name', rows.filter(r => P.extractParty(r.narration).party).length, e.partyNames);
    if (e.mapping) {
      const m = { party: 0, rules: 0, suspense: 0 };
      for (const r of rows) { if (ruleHit(r.narration)) m.rules++; else { const x = P.extractParty(r.narration); if (x.ledger || x.party) m.party++; else m.suspense++; } }
      t.eq('mapping: by party / by rules / Suspense', m, e.mapping);
    }
    if (e.rowPresent) t.ok('row present: ' + e.rowPresent.date, rows.some(r => r.date === e.rowPresent.date && r.debit === e.rowPresent.debit && r.balance === e.rowPresent.balance));
    if (e.first) t.ok('first row', rows[0] && rows[0].date === e.first.date && rows[0].debit === e.first.debit && rows[0].balance === e.first.balance && rows[0].narration === e.first.narration);
    if (e.parties) { const ps = new Set(rows.map(r => P.partyFrom(r.narration))); t.ok('parties found', e.parties.every(p => ps.has(p))); }
    if (e.serials) t.ok(`serial numbers 1..${e.rows}`, rows.every((r, i) => +r.serial === i + 1));
    if (e.drTotal != null) t.ok('debit total', near(rows.reduce((s, r) => s + r.debit, 0), e.drTotal), String(rows.reduce((s, r) => s + r.debit, 0)));
    if (e.crTotal != null) t.ok('credit total', near(rows.reduce((s, r) => s + r.credit, 0), e.crTotal), String(rows.reduce((s, r) => s + r.credit, 0)));
    for (const c of e.rowChecks || []) {
      const r = rows[c.i - 1] || {};
      for (const f of Object.keys(c).filter(f => f !== 'i' && f !== 'party')) t.eq(`row ${c.i}: ${f}`, r[f], c[f]);
      if (c.party != null) t.eq(`row ${c.i}: party`, key(P.partyFrom(r.narration || '')), key(c.party));
    }
    for (const c of e.rowNarrationStarts || []) t.ok(`row ${c.i}: narration starts "${c.text}"`, String((rows[c.i - 1] || {}).narration || '').startsWith(c.text));
    for (const s of e.narrationContains || []) t.ok(`a narration holds "${s}"`, rows.some(r => r.narration.includes(s)));
    if (e.checks) t.eq('printed page totals and grand total verified', res.checks, e.checks);
    if (e.period) t.eq('statement period', res.meta.period, e.period);
    if (e.holder) t.ok('holder has no leading colon', !/^[:\s]/.test(res.meta.holder || ''));
    if (e.accountEnds) t.ok('account number ends ' + e.accountEnds, String(res.meta.account || '').endsWith(e.accountEnds), String(res.meta.account || '').slice(-4));
    if (e.holderNot) t.ok('holder is not the cut-off label', !!res.meta.holder && res.meta.holder !== e.holderNot);
    // Row by row against the reader before the universal reader.
    const of = path.join(ORACLE, k + '.json');
    const old = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : null;
    if (old && old.rows.length) {
      let diffs = 0;
      for (let i = 0; i < Math.max(rows.length, old.rows.length); i++) {
        const a = rows[i], b = old.rows[i];
        const same = a && b && a.date === b.date && a.debit === b.debit && a.credit === b.credit && a.balance === b.balance && a.narration === b.narration && a.ref === b.ref;
        if (!same) { diffs++; if (diffs <= 10) t.log(`    DIFF row ${i + 1}: now [${a && [a.date, a.debit, a.credit, a.balance, a.narration].join(' | ')}]  before [${b && [b.date, b.debit, b.credit, b.balance, b.narration].join(' | ')}]`); }
      }
      t.eq('identical to the previous reader, row by row', diffs, 0);
      t.eq('statement details as before', { bank: res.meta.bank, account: res.meta.account, holder: res.meta.holder }, { bank: old.meta.bank, account: old.meta.account, holder: old.meta.holder });
    }
    // With the built-in profiles (data/profiles/): the same rows; a profile is only a hint
    const wp = R.readStatement(pages, PR.list(null));
    const same = wp.rows.length === rows.length && wp.rows.every((a, i) => { const b = rows[i]; return a.date === b.date && a.debit === b.debit && a.credit === b.credit && a.balance === b.balance && a.narration === b.narration && a.ref === b.ref; });
    t.ok('with the built-in profiles: the same rows' + (wp.profile ? ` (profile "${wp.profile.name}" used)` : wp.profileBeaten ? ' (automatic reading kept)' : ' (no profile matched)'), same && wp.accept === res.accept);
    if (e.profileBank) t.eq('bank, from the profile when the statement names none', wp.meta.bank, e.profileBank);
    report.push({ statement: k, rows: rows.length, score: `${res.score.ok}/${res.score.total}`, suspense: sus, layout: res.layout, joiner: res.join, ms });
  }
  return report;
};
if (require.main === module) module.exports().then(r => { console.table(r); t.done(); });
