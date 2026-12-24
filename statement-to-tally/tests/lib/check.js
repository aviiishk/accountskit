// Minimal test bookkeeping shared by every suite. VERBOSE=1 prints passing checks too.
const VERBOSE = !!process.env.VERBOSE;
const state = { pass: 0, fail: 0, skip: 0, failures: [], section: '', sectionPass: 0 };

function flushSection() {
  if (state.section && state.sectionPass && !VERBOSE) console.log(`  ${state.sectionPass} passed`);
  state.sectionPass = 0;
}
const t = {
  section(name) { flushSection(); state.section = name; console.log(`\n=== ${name} ===`); },
  ok(name, cond, detail) {
    if (cond) { state.pass++; state.sectionPass++; if (VERBOSE) console.log(`  PASS  ${name}${detail ? '  (' + detail + ')' : ''}`); }
    else { state.fail++; state.failures.push(`${state.section}: ${name}`); console.log(`  FAIL  ${name}${detail ? '  (' + detail + ')' : ''}`); }
    return !!cond;
  },
  eq(name, got, want, detail) {
    const same = typeof want === 'number' && typeof got === 'number' ? Math.abs(got - want) < 0.005 : JSON.stringify(got) === JSON.stringify(want);
    return t.ok(name, same, detail || (same ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));
  },
  skip(name, why) { state.skip++; console.log(`  SKIP  ${name}: ${why}`); },
  log(...a) { console.log(...a); },
  summary() { flushSection(); return { ...state }; },
  done() {
    flushSection();
    console.log(`\n${state.pass} passed, ${state.fail} failed, ${state.skip} skipped`);
    if (state.fail) console.log('Failed:\n' + state.failures.map(f => '  ' + f).join('\n'));
    process.exitCode = state.fail ? 1 : 0;
  }
};
module.exports = { t };
