// The fuzz suite: random statements (tests/fuzz/gen.py) read by the universal reader and compared with their truth.
//   node tests/fuzz/run.js [--n 300] [--from 1] [--seed 123] [--verbose]      (npm run fuzz -- --n 5000)
// Every seed is read twice: as the PDF and as an XLSX/CSV file of the same statement (tests/fuzz/sheets.js).
// Pass: no silent wrong output (a statement accepted silently, or an unverified one, whose rows differ from the
// truth), and at least 99% read fully automatically. Statements nothing can decide must open Adjust reading.
// Failures are written to tests/fuzz/failures/ (git-ignored). Seeds in tests/fuzz/regressions.json always run.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { t } = require('../lib/check');
const { pagesOf } = require('../lib/real');
const R = require('../../js/core/solve.js');
const SF = require('./sheets.js');

const DIR = __dirname;
const OUT = path.join(DIR, 'out');
const FAIL = path.join(DIR, 'failures');
const GEN = path.join(DIR, 'gen.py');
const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const near = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);

function args() {
  const a = process.argv.slice(2), o = { n: 300, from: 1, seeds: null, verbose: false };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--n') o.n = +a[++i];
    else if (a[i] === '--from') o.from = +a[++i];
    else if (a[i] === '--seed') o.seeds = (o.seeds || []).concat(a[++i].split(',').map(Number));
    else if (a[i] === '--verbose') o.verbose = true;
  }
  return o;
}

// Generate the seeds not generated yet by the current generator (one Python process per batch of seeds).
function generate(seeds) {
  fs.mkdirSync(OUT, { recursive: true });
  const genTime = fs.statSync(GEN).mtimeMs;
  const missing = seeds.filter(s => { const f = path.join(OUT, `fz-${s}.json`); return !fs.existsSync(f) || fs.statSync(f).mtimeMs < genTime; });
  const py = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  // contiguous runs, so the generator is called a few times only
  const runs = [];
  for (const s of missing.sort((a, b) => a - b)) { const r = runs[runs.length - 1]; if (r && r[1] === s) r[1] = s + 1; else runs.push([s, s + 1]); }
  for (const [a, b] of runs) execFileSync(py, [GEN, OUT, String(a), String(b)], { stdio: 'inherit' });
}

// 5% of seeds read as OCR would give them: one item per word, positions jittered. OCR sees the printed page, not
// how its text was drawn: fragments and overprints are words again first (the text-layer variants of gen.py).
const K = require('../../js/core/tokens.js');
const isOcr = seed => seed % 20 === 7;
function asOcr(pages, seed) {
  let x = seed * 9301 + 49297;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280 - 0.5);
  return pages.map((items, pi) => K.fromItems(items, pi + 1).map(t => ({ x0: t.x0, x1: t.x1, y: t.y, h: t.h, str: t.text })).flatMap(it => {
    const words = String(it.str).split(/(\s+)/);
    const w = (it.x1 - it.x0) / Math.max(1, it.str.length);
    const out = [];
    let pos = 0;
    for (const p of words) {
      if (p.trim()) out.push({ x0: it.x0 + pos * w + rnd() * 0.6, x1: it.x0 + (pos + p.length) * w + rnd() * 0.6, y: it.y + rnd() * 0.8, h: it.h * (1 + rnd() * 0.1), str: p });
      pos += p.length;
    }
    return out;
  }));
}

// One statement: { seed, verdict: 'auto'|'flagged'|'silentWrong', why, accept }
async function check(seed) {
  const truth = JSON.parse(fs.readFileSync(path.join(OUT, `fz-${seed}.json`), 'utf8'));
  let pages = await pagesOf(path.join(OUT, `fz-${seed}.pdf`));
  const ocr = isOcr(seed);
  if (ocr) pages = asOcr(pages, seed);
  let res;
  try { res = R.readStatement(pages, null, { ocr }); } catch (e) { return { seed, verdict: 'flagged', why: 'threw: ' + e.message, accept: 'error', truth }; }
  return judge(seed, truth, res, ocr);
}
// The same statement as an XLSX or CSV file (tests/fuzz/sheets.js), read like an upload.
function checkSheet(seed) {
  const made = SF.makeSheet(JSON.parse(fs.readFileSync(path.join(OUT, `fz-${seed}.json`), 'utf8')), seed);
  let res;
  try { res = SF.readSheet(made); } catch (e) { return { seed, verdict: 'flagged', why: 'threw: ' + e.message, accept: 'error', truth: made.truth, sheet: made.name }; }
  return Object.assign(judge(seed, made.truth, res, false), { sheet: made.name });
}
// A reading against the truth: 'auto' (right, or rightly sent to Adjust reading), 'flagged', 'silentWrong'.
function judge(seed, truth, res, ocr) {
  const diffs = [];
  const want = truth.rows, got = res.rows;
  if (got.length !== want.length) diffs.push(`rows ${got.length} want ${want.length}`);
  for (let i = 0; i < Math.min(got.length, want.length) && diffs.length < 8; i++) {
    const g = got[i], w = want[i];
    if (g.date !== w.date) diffs.push(`row ${i + 1} date ${g.date} want ${w.date}`);
    if (!near(g.debit, w.debit) || !near(g.credit, w.credit)) diffs.push(`row ${i + 1} amount ${g.debit}/${g.credit} want ${w.debit}/${w.credit}`);
    if (truth.hasBalance) {
      if (!near(g.balance, w.balance)) diffs.push(`row ${i + 1} balance ${g.balance} want ${w.balance}`);
      if (norm(g.narration) !== norm(w.narration)) diffs.push(`row ${i + 1} narration "${g.narration}" want "${w.narration}"`);
    }
  }
  if (truth.hasBalance && got.length === want.length) {
    if (!near(res.opening, truth.opening)) diffs.push(`opening ${res.opening} want ${truth.opening}`);
    if (!near(res.closing, truth.closing)) diffs.push(`closing ${res.closing} want ${truth.closing}`);
  }
  // the first row's sign cannot be known: the reading must say so (and is right otherwise)
  if (truth.firstSignUnknown && res.issues && res.issues.some(x => x.kind === 'firstSign')) {
    const rest = diffs.filter(d => !/^row 1 amount|^opening/.test(d) && !(truth.newestFirst && /^row \d+ amount/.test(d)));
    return { seed, verdict: rest.length ? 'flagged' : 'auto', correct: !rest.length, why: rest.join('; ') || 'first sign asked', accept: res.accept, layout: res.layout, joiner: res.join, ocr, truth };
  }
  const correct = !diffs.length;
  let verdict;
  if (truth.undecidable) verdict = res.accept === 'mapping' ? 'auto' : correct ? 'auto' : 'silentWrong';
  else if (!truth.hasBalance) verdict = res.accept === 'silent' ? (correct ? 'silentWrong' : 'silentWrong') : res.accept === 'review' ? (correct ? 'auto' : 'silentWrong') : 'flagged';
  else if (res.accept === 'silent') verdict = correct ? 'auto' : 'silentWrong';
  else verdict = 'flagged';
  // without a balance the reading must say it is unverified
  if (!truth.hasBalance && res.accept === 'silent') diffs.push('no balance column but accepted silently');
  return { seed, verdict, correct, why: diffs.join('; ') || res.reason || '', accept: res.accept, layout: res.layout, joiner: res.join, ocr, truth };
}

async function run(report = []) {
  const o = args();
  const regF = path.join(DIR, 'regressions.json');
  const reg = fs.existsSync(regF) ? JSON.parse(fs.readFileSync(regF, 'utf8')).seeds || [] : [];
  const seeds = o.seeds || [...new Set([...Array.from({ length: o.n }, (_, i) => o.from + i), ...reg])];
  t.section(`Fuzz: ${seeds.length} statements` + (reg.length ? ` (${reg.length} regression seeds)` : ''));
  try { generate(seeds); } catch (e) { t.skip('fuzz', 'could not generate (python + reportlab needed): ' + e.message); return report; }
  fs.mkdirSync(FAIL, { recursive: true });
  // PDFs, then the same statements as XLSX/CSV files
  for (const kind of ['pdf', 'sheet']) {
    const n = { auto: 0, flagged: 0, silentWrong: 0 };
    const flagged = [], wrong = [];
    const t0 = Date.now();
    for (const s of seeds) {
      const r = kind === 'pdf' ? await check(s) : checkSheet(s);
      n[r.verdict]++;
      const ff = path.join(FAIL, `fz-${s}${kind === 'pdf' ? '' : '-sheet'}.json`);
      if (r.verdict !== 'auto') {
        (r.verdict === 'silentWrong' ? wrong : flagged).push(r);
        fs.writeFileSync(ff, JSON.stringify({ seed: s, file: r.sheet, verdict: r.verdict, accept: r.accept, layout: r.layout, joiner: r.joiner, ocr: r.ocr, why: r.why, params: r.truth.params, sheet: r.truth.sheet }, null, 1));
      } else if (fs.existsSync(ff)) fs.unlinkSync(ff);
      if (o.verbose && r.verdict !== 'auto') t.log(`    ${kind} seed ${s}: ${r.verdict} (${r.accept}) ${r.why.slice(0, 300)}`);
    }
    const total = seeds.length;
    const rate = n.auto / total;
    const what = kind === 'pdf' ? 'PDF statements' : 'XLSX/CSV statements';
    t.log(`  ${total} ${what} in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${n.auto} read automatically (${(rate * 100).toFixed(2)}%), ${n.flagged} sent to review/Adjust reading, ${n.silentWrong} silently wrong`);
    for (const r of wrong.slice(0, 10)) t.log(`    SILENT WRONG ${kind} seed ${r.seed} (${r.accept}, ${r.layout}/${r.joiner}${r.ocr ? ', ocr' : ''}): ${r.why.slice(0, 300)}`);
    for (const r of flagged.slice(0, o.verbose ? 50 : 5)) t.log(`    flagged ${kind} seed ${r.seed} (${r.accept}${r.correct ? ', output correct' : ''}): ${r.why.slice(0, 200)}`);
    t.eq(`${what}: no silent wrong output`, n.silentWrong, 0);
    t.ok(`${what}: at least 99% read fully automatically`, rate >= 0.99, `${(rate * 100).toFixed(2)}%`);
    report.push({ kind, statements: total, automatic: n.auto, flagged: n.flagged, silentWrong: n.silentWrong, rate: (rate * 100).toFixed(2) + '%' });
  }
  return report;
}

module.exports = run;
run.asOcr = asOcr;
run.isOcr = isOcr;
if (require.main === module) run().then(r => { console.table(r); t.done(); });
