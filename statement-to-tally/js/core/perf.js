/* Stage timings. time(name, fn) runs fn and adds its duration under name; in the browser each run is also a
   performance.measure ("stt:<name>") for the DevTools timeline. summary() → [{ name, ms, n }] in first-seen order;
   reset() clears. The page shows the summary with ?perf=1. Browser (window.STT.perf) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.STT = root.STT || {}).perf = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
  const now = () => (hasPerf ? performance.now() : Date.now());
  // measures only in a page: Node keeps every entry, and the fuzzer reads thousands of statements
  const measure = typeof window !== 'undefined' && hasPerf && typeof performance.measure === 'function';
  let acc = new Map();
  function add(name, ms, start) {
    const a = acc.get(name) || { name, ms: 0, n: 0 };
    a.ms += ms; a.n++; acc.set(name, a);
    if (measure) try { performance.measure('stt:' + name, { start, duration: ms }); } catch (e) { }
  }
  function time(name, fn) {
    const t0 = now();
    try { return fn(); } finally { add(name, now() - t0, t0); }
  }
  async function timeAsync(name, fn) {
    const t0 = now();
    try { return await fn(); } finally { add(name, now() - t0, t0); }
  }
  const summary = () => [...acc.values()].map(a => ({ name: a.name, ms: Math.round(a.ms * 10) / 10, n: a.n }));
  const reset = () => { acc = new Map(); };
  return { time, timeAsync, add, summary, reset, now };
});
