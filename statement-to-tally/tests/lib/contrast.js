// WCAG AA in the page: every visible text against the background behind it (4.5:1, or 3:1 for large text), and
// the focus ring against the surfaces it is drawn on (3:1). Returns the failures. `skip`: a selector left out.
function contrastIn(skip) {
  const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratioOf = (x, y) => { const a = lum(x) + 0.05, b = lum(y) + 0.05; return Math.max(a, b) / Math.min(a, b); };
  // (a translucent background is mixed over the one behind it)
  const bgOf = el => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0)) { layers.push(c); if (c.length < 4 || c[3] >= 1) break; } }
    let out = rgb(getComputedStyle(document.documentElement).backgroundColor);
    if (out.length < 3 || (out.length === 4 && out[3] === 0)) out = [255, 255, 255];
    for (const c of layers.reverse()) { const a = c.length >= 4 ? c[3] : 1; out = [0, 1, 2].map(i => c[i] * a + out[i] * (1 - a)); }
    return out;
  };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!el.offsetParent || el.closest('[hidden],dialog,#toast') || (skip && el.closest(skip)) || el.disabled) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    const cs = getComputedStyle(el);
    if (!own || cs.visibility === 'hidden' || +cs.opacity < 1 || parseFloat(cs.fontSize) === 0) continue;
    const ratio = ratioOf(rgb(cs.color), bgOf(el));
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) out.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
  }
  // the focus ring, on the page and on a card
  const root = getComputedStyle(document.documentElement);
  const probe = document.createElement('i'); document.body.appendChild(probe);
  const colour = v => { probe.style.color = root.getPropertyValue(v).trim(); return rgb(getComputedStyle(probe).color); };
  for (const surf of ['--bg', '--card', '--blue-50', '--red-50']) { const r = ratioOf(colour('--ring-c'), colour(surf)); if (r < 3) out.push(`focus ring on ${surf} ${r.toFixed(2)}`); }
  probe.remove();
  return [...new Set(out)].slice(0, 10);
}
module.exports = { contrastIn };
