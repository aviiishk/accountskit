/* Loaded by AccountsKit before a hosted tool's own scripts. It gives every user and company a separate
   localStorage space, so rules and ledger names never mix on a shared computer. Nothing is sent anywhere. */
(function () {
  var space = 'ak.tool.' + document.currentScript.getAttribute('data-space') + ':';
  var P = Storage.prototype,
    get = P.getItem,
    set = P.setItem,
    remove = P.removeItem;
  var scoped = function (s, k) {
    return s === window.localStorage ? space + k : String(k);
  };
  P.getItem = function (k) {
    return get.call(this, scoped(this, k));
  };
  P.setItem = function (k, v) {
    return set.call(this, scoped(this, k), v);
  };
  P.removeItem = function (k) {
    return remove.call(this, scoped(this, k));
  };
  P.clear = function () {
    throw new Error('clear() is not available to hosted tools');
  };
  // The host page already says that statements stay in the browser. The tool also takes the typeface of the page around it.
  var style = document.createElement('style');
  style.textContent =
    '.top .badge{display:none}' +
    '@font-face{font-family:"Anek Latin";src:url("anek-latin.woff2") format("woff2");font-weight:100 800;font-display:swap}' +
    ':root{--font:"Anek Latin",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}';
  // After the tool's own stylesheet, so that the typeface wins.
  document.addEventListener('DOMContentLoaded', function () {
    document.head.appendChild(style);
    // The page around it waits for this word. It says nothing about what is in the tool.
    if (window.parent !== window) window.parent.postMessage('accountskit:tool-ready', '*');
  });
  // AccountsKit is a light interface, so the tool starts light too. Its theme button still works.
  if (localStorage.getItem('ak-first-run') === null) {
    localStorage.setItem('ak-first-run', '1');
    localStorage.setItem('stt-theme', 'light');
  }
})();
