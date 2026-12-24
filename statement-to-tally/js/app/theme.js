/* The colour theme: System (follows prefers-color-scheme), Light or Dark. Loaded in <head>, before the first
   paint, so a dark page never flashes light. The choice is saved in localStorage; "System" saves nothing.
   The header button (#themeToggle) cycles System → Light → Dark. Every colour is a CSS token (css/app.css):
   this only sets <html data-theme="light|dark">. */
(function () {
  var KEY = 'stt-theme', ORDER = ['system', 'light', 'dark'];
  var NAMES = { system: 'System', light: 'Light', dark: 'Dark' };
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function pref() {
    var s = null;
    try { s = localStorage.getItem(KEY); } catch (e) { }
    return s === 'light' || s === 'dark' ? s : 'system';
  }
  function resolved(p) { return p === 'system' ? (media && media.matches ? 'dark' : 'light') : p; }
  function label(btn, p) {
    var next = ORDER[(ORDER.indexOf(p) + 1) % ORDER.length];
    btn.setAttribute('data-pref', p);
    btn.setAttribute('aria-label', 'Theme: ' + NAMES[p] + '. Switch to ' + NAMES[next]);
    btn.title = 'Theme: ' + NAMES[p] + ' (click for ' + NAMES[next] + ')';
    var t = btn.querySelector('.theme-name');
    if (t) t.textContent = NAMES[p];
  }
  function apply() {
    var p = pref(), root = document.documentElement;
    root.setAttribute('data-theme', resolved(p));
    var btn = document.getElementById('themeToggle');
    if (btn) label(btn, p);
  }
  function set(p) {
    try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch (e) { }
    apply();
  }
  apply();
  if (media) {
    if (media.addEventListener) media.addEventListener('change', apply); else if (media.addListener) media.addListener(apply);
  }
  // (another tab changed it)
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(); });
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    apply();
    btn.addEventListener('click', function () { set(ORDER[(ORDER.indexOf(pref()) + 1) % ORDER.length]); });
  });
  window.STT_THEME = { KEY: KEY, pref: pref, set: set, apply: apply };
})();
