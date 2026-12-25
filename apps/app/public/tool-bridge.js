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
  // The host page already says that statements stay in the browser, and the tool's own note collides with its
  // theme button at some frame widths, so it is hidden here.
  var style = document.createElement('style');
  style.textContent = '.top .badge{display:none}.top .steps{margin-left:auto}';
  document.head.appendChild(style);
  // AccountsKit is a light interface, so the tool starts light too. Its theme button still works.
  if (localStorage.getItem('ak-first-run') === null) {
    localStorage.setItem('ak-first-run', '1');
    localStorage.setItem('stt-theme', 'light');
  }
})();
