// npm test: runs every suite in its own process and prints one summary table.
const { spawnSync } = require('child_process');
const path = require('path');

const SUITES = [
  ['static', 'test-static.js'],
  ['party', 'run-party-tests.js'],
  ['party (J)', 'test-party-j.js'],
  ['tokens (A–B)', 'test-tokens.js'],
  ['layout (C–E)', 'test-layout.js'],
  ['solve (F–G)', 'test-solve.js'],
  ['profiles (H–I)', 'test-profiles.js'],
  ['reader (unit)', 'test-reader.js'],
  ['sheets (XLSX/CSV)', 'test-sheets.js'],
  ['input formats', 'test-inputs.js'],
  ['synthetic', 'test-synthetic.js'],
  ['fuzz', 'fuzz/run.js'],
  ['mapping (core)', 'test-mapping.js'],
  ['real statements', 'test-real.js'],
  ['XML goldens', 'test-golden.js'],
  ['mapping screen', 'test-mapping-ui.js'],
  ['input formats (browser)', 'test-inputs-ui.js'],
  ['UI (review)', 'test-ui.js'],
  ['OCR', 'test-ocr.js'],
  ['performance', 'test-perf.js'],
  ['speed budgets (browser)', 'test-perf-ui.js']
];
const only = process.argv.slice(2);
const results = [];
for (const [name, file] of SUITES) {
  if (only.length && !only.some(o => file.includes(o) || name.includes(o))) continue;
  console.log(`\n##### ${name} (${file})`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, file)], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 64 << 20 });
  const out = r.stdout || '';
  process.stdout.write(out);
  const m = out.match(/(\d+) passed, (\d+) failed(?:, (\d+) skipped)?/g);
  const last = m ? m[m.length - 1].match(/(\d+) passed, (\d+) failed(?:, (\d+) skipped)?/) : null;
  results.push({ name, ok: r.status === 0, pass: last ? +last[1] : '-', fail: last ? +last[2] : '-', skip: last && last[3] ? +last[3] : 0, ms: Date.now() - t0 });
}
console.log('\n' + 'suite'.padEnd(24) + 'result  pass  fail  skip   time');
for (const r of results) console.log(r.name.padEnd(24) + (r.ok ? 'ok    ' : 'FAIL  ') + String(r.pass).padStart(6) + String(r.fail).padStart(6) + String(r.skip).padStart(6) + ((r.ms / 1000).toFixed(1) + 's').padStart(7));
process.exitCode = results.every(r => r.ok) ? 0 : 1;
