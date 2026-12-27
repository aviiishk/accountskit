// The review and export screens in headless Chrome (step 8): upload → review → export for PDF, XLSX and CSV with
// the two-step downloads and the instructions; the steps, the balance badge, the virtual grid on 3,000 rows, the
// keyboard (arrows, Enter, Esc, Ctrl+Z), the password prompt, the light and dark themes (AA contrast in both)
// with local fonts, and no request leaving the page's own server. Synthetic statements only.
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { launch, CAPTURE } = require('./lib/browser');
const { serve } = require('./lib/server');
const { contrastIn } = require('./lib/contrast');

const ROOT = path.join(__dirname, '..');
const SYN = path.join(__dirname, 'synthetic');
const SHOTS = path.join(__dirname, 'ui-screenshots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = async function run() {
  t.section('Review and export in the browser');
  const expF = path.join(SYN, 'expected.json');
  if (!fs.existsSync(expF)) { t.skip('UI', 'run tests/make-statements.py first'); return; }
  const { statements } = JSON.parse(fs.readFileSync(expF, 'utf8'));
  const browser = await launch();
  if (!browser) { t.skip('UI', 'no Chrome found (set CHROME_PATH)'); return; }
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve(ROOT);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [], outside = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith(srv.url) && !/^(data|blob):/.test(u)) outside.push(u); });
  await page.evaluateOnNewDocument(CAPTURE);
  const upload = async (file, sel = '#review.show') => {
    if (await page.$eval('#review', e => e.classList.contains('show'))) { await page.evaluate(() => scrollTo(0, 0)); await page.click('#back'); }
    await (await page.$('#file')).uploadFile(file);
    await page.waitForSelector(sel, { timeout: 60000 });
    await sleep(150);
  };
  const rowCount = () => page.$eval('#grid', e => +e.getAttribute('aria-rowcount') - 1);
  try {
    await page.goto(srv.url + 'index.html', { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'load' });

    t.section('UI: theme and privacy');
    // (before Part 6 this checked "one light theme (no dark-mode switch)"; the spec now asks for the switch)
    const theme = () => page.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, pref: document.getElementById('themeToggle').dataset.pref, saved: localStorage.getItem('stt-theme') }));
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await page.reload({ waitUntil: 'load' });
    t.ok('theme: System by default, light when the system is light', (await theme()).t === 'light' && (await theme()).pref === 'system' && (await theme()).bg === 'rgb(248, 250, 252)', JSON.stringify(await theme()));
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await sleep(50);
    t.ok('theme: System follows the system to dark, live', (await theme()).t === 'dark' && (await theme()).bg !== 'rgb(248, 250, 252)', JSON.stringify(await theme()));
    await page.click('#themeToggle');
    t.ok('theme: the toggle goes to Light (saved), whatever the system says', (await theme()).t === 'light' && (await theme()).saved === 'light' && /Light/.test(await page.$eval('#themeToggle', e => e.getAttribute('aria-label'))));
    await page.click('#themeToggle');
    t.ok('theme: then Dark (saved)', (await theme()).t === 'dark' && (await theme()).saved === 'dark');
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await page.reload({ waitUntil: 'load' });
    t.ok('theme: the choice survives a reload', (await theme()).t === 'dark' && (await theme()).pref === 'dark');
    await page.click('#themeToggle');
    t.ok('theme: then back to System (nothing saved)', (await theme()).t === 'light' && (await theme()).pref === 'system' && (await theme()).saved === null);
    t.ok('theme: every colour in the stylesheet is a token', await page.evaluate(async () => {
      const css = await (await fetch('css/app.css')).text();
      // (colours are allowed only inside the :root token blocks)
      const body = css.replace(/:root(\[data-theme=dark\])?\{[^}]*\}/g, '');
      return !/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(body.replace(/url\("data:[^"]*"\)/g, ''));
    }));
    t.ok('the header says it all runs here', /entirely in this browser/i.test(await page.$eval('.top', e => e.textContent)));
    await page.evaluate(() => document.fonts.ready);
    t.ok('Inter is served from lib/inter', await page.evaluate(() => [...document.fonts].some(f => /Inter/.test(f.family) && f.status === 'loaded')));
    t.eq('step 1 is current', await page.$eval('.steps li.on', e => e.textContent.trim()), '1Upload');

    // ---- PDF: upload → review → export ----
    const hdfc = statements.find(s => s.file === 'hdfc.pdf');
    await upload(path.join(SYN, 'hdfc.pdf'));
    t.section('UI: PDF upload → review → export');
    t.eq('review: every row', await rowCount(), hdfc.rows.length);
    t.ok('steps: Upload done, Review current', await page.$eval('#s1', e => e.classList.contains('done')) && await page.$eval('#s2', e => e.classList.contains('on')));
    t.ok('summary strip: the balance badge is green', /green/.test(await page.$eval('#balBadge', e => e.className)) && /Balanced/.test(await page.$eval('#balBadge', e => e.textContent)), await page.$eval('#balBadge', e => e.textContent));
    t.ok('summary strip: opening, withdrawals, deposits, closing', (await page.$$eval('#figs .stat', s => s.length)) >= 4);
    await page.click('#bank', { clickCount: 3 }); await page.type('#bank', 'Test Bank A/c');
    t.ok('working in the export panel is step 3', await page.$eval('#s3', e => e.classList.contains('on')));
    await page.evaluate(() => { window.__dl.length = 0; });
    for (const id of ['#dlLedgers', '#dlVouchers', '#dlHow', '#dlCsv', '#dlXlsx']) { await page.click(id); await sleep(120); }
    await page.waitForFunction(() => window.__dl.length >= 5, { timeout: 10000 }).catch(() => { });
    const files = await page.evaluate(() => Promise.all(window.__dl));
    const named = re => files.find(f => re.test(f.name));
    t.ok('two-step export: ledgers XML, then vouchers XML', !!named(/_step1_ledgers\.xml$/) && /<TALLYMESSAGE/.test(named(/_step1_ledgers\.xml$/).text) && !!named(/_step2_vouchers\.xml$/) && /<VOUCHER /.test(named(/_step2_vouchers\.xml$/).text));
    const how = named(/_import_instructions\.txt$/);
    t.ok('instructions: both files, in order, and the closing balance to check', !!how && /step1_ledgers\.xml[\s\S]*step2_vouchers\.xml/.test(how.text) && /Test Bank A\/c/.test(how.text) && /closing balance/.test(how.text));
    t.ok('CSV and Excel downloads', !!named(/\.csv$/) && !!named(/\.xlsx$/));
    await page.screenshot({ path: path.join(SHOTS, 'review-pdf.png'), fullPage: false });

    // ---- keyboard ----
    t.section('UI: keyboard');
    // (focused directly: a click could land on the sticky header once the page has scrolled)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.focus('#tb tr:nth-child(1) .nar-in');
    await page.keyboard.press('ArrowDown');
    t.eq('↓ goes to the next row, same column', await page.evaluate(() => [document.activeElement.className, document.activeElement.closest('tr').dataset.id]), ['nar-in', '2']);
    await page.keyboard.press('ArrowUp');
    t.eq('↑ goes back', await page.evaluate(() => document.activeElement.closest('tr').dataset.id), '1');
    // edit a narration, then Esc puts it back
    const before = await page.$eval('#tb tr:nth-child(1) .nar-in', e => e.textContent);
    await page.keyboard.type(' EXTRA');
    await page.keyboard.press('Escape');
    t.eq('Esc cancels a narration edit', await page.$eval('#tb tr:nth-child(1) .nar-in', e => e.textContent), before);
    // a ledger typed and Enter: saved, and the next row's ledger box has focus
    await page.focus('#tb tr:nth-child(1) .led');
    await page.$eval('#tb tr:nth-child(1) .led', e => e.select());
    await page.keyboard.type('Office Rent');
    await page.keyboard.press('Enter');
    await sleep(100);
    t.eq('Enter saves the ledger and goes down', await page.evaluate(() => [document.activeElement.className.split(' ')[0], document.activeElement.closest('tr').dataset.id]), ['led', '2']);
    t.eq('the ledger was saved', await page.$eval('#tb tr:nth-child(1) .led', e => e.value), 'Office Rent');
    await page.keyboard.press('ArrowRight'); // from the end of the (selected, unchanged) text → the voucher type
    await page.keyboard.down('Control'); await page.keyboard.press('KeyZ'); await page.keyboard.up('Control');
    await sleep(100);
    t.ok('Ctrl+Z undoes the ledger', (await page.$eval('#tb tr:nth-child(1) .led', e => e.value)) !== 'Office Rent');

    // ---- the workspace: ticked rows, filters, the side panel, and the cards of a phone ----
    t.section('UI: workspace');
    const layout = () => page.evaluate(() => ({ page: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth, side: !!document.getElementById('side').offsetParent || getComputedStyle(document.getElementById('side')).display !== 'none' }));
    t.eq('desk: the page itself does not scroll, and the export stands beside the rows', await layout(), { page: 0, wide: 0, side: true });
    await page.click('#tb tr:nth-child(2) .pick'); await page.click('#tb tr:nth-child(4) .pick');
    t.eq('ticking rows brings up their bar', await page.$eval('#bulk', e => [e.hidden, e.querySelector('b').textContent]), [false, '2 rows ticked']);
    t.ok('and the box in the head shows "some"', await page.$eval('#all', e => e.indeterminate));
    await page.type('#bulkLedger', 'Suspense'); await page.click('#bulkApply'); await sleep(80);
    const total = hdfc.rows.length, sus = await page.$$eval('#tb tr.sus', r => r.length);
    await page.select('#filter', 'map'); await sleep(50);
    t.eq('filter Mapped: every row that has a ledger', await rowCount(), total - sus);
    await page.click('[data-show=sus]'); await sleep(50);
    t.ok('the count in the summary shows the unmapped rows', sus >= 2 && (await rowCount()) === sus && (await page.$eval('#filter', e => e.value)) === 'sus');
    await page.click('#bulkClear'); await page.select('#filter', 'all');
    t.ok('Clear unticks the rows', await page.$eval('#bulk', e => e.hidden));
    await page.click('#undo'); await sleep(80);
    t.eq('Undo brings the ledgers back', await page.$$eval('#tb tr.sus', r => r.length), Math.max(0, sus - 2));
    await page.click('#tab-rules'); await page.keyboard.press('ArrowRight');
    t.ok('the tabs of the panel follow the arrow keys', await page.evaluate(() => document.activeElement.id === 'tab-tally' && !document.getElementById('tallyPanel').hidden && document.getElementById('rulePanel').hidden));
    await page.click('#sideClose');
    t.ok('the panel closes, and Export opens it again', !(await layout()).side && await page.evaluate(() => document.activeElement.id === 'sideOpen'));
    await page.click('#sideOpen');
    t.ok('on its Export part', (await layout()).side && await page.$eval('#exportPanel', e => !e.hidden));
    await page.setViewport({ width: 390, height: 800 }); await sleep(250);
    t.eq('phone: the rows are cards, nothing scrolls sideways, and the panel is closed', await layout(), { page: 0, wide: 0, side: false });
    t.eq('phone: every card has the same height', await page.$$eval('#tb tr', r => new Set(r.map(x => x.offsetHeight)).size), 1);
    await page.click('#sideOpen'); await sleep(250);
    t.ok('phone: the export opens over the rows, which cannot be reached behind it', (await layout()).side && await page.$eval('.main', e => e.inert));
    await page.keyboard.press('Escape');
    t.ok('phone: Esc closes it', !(await layout()).side && !(await page.$eval('.main', e => e.inert)));
    await page.setViewport({ width: 1440, height: 1000 }); await sleep(250);
    t.ok('back on a desk the panel is there again', (await layout()).side);

    // ---- XLSX and CSV ----
    for (const f of ['table-serial.xlsx', 'table-stars.csv']) {
      const s = statements.find(x => x.file === f);
      await upload(path.join(SYN, f));
      t.section('UI: ' + f + ' upload → review → export');
      t.eq('review: every row', await rowCount(), s.rows.length);
      t.ok('balance badge green', /green/.test(await page.$eval('#balBadge', e => e.className)));
      await page.click('#bank', { clickCount: 3 }); await page.type('#bank', 'Test Bank A/c');
      await page.evaluate(() => { window.__dl.length = 0; });
      await page.click('#dlLedgers'); await sleep(100); await page.click('#dlVouchers');
      await page.waitForFunction(() => window.__dl.length >= 2, { timeout: 10000 }).catch(() => { });
      const fx = await page.evaluate(() => Promise.all(window.__dl));
      t.ok('ledgers and vouchers XML', fx.some(x => /step1_ledgers/.test(x.name)) && fx.some(x => /step2_vouchers/.test(x.name) && (x.text.match(/<VOUCHER /g) || []).length === s.rows.length));
    }

    // ---- 3,000 rows: the virtual grid ----
    t.section('UI: virtual grid');
    const perf = path.join(SYN, 'perf-60-pages.pdf');
    if (fs.existsSync(perf)) {
      await upload(perf);
      const n = await rowCount();
      const drawn = await page.$$eval('#tb tr', r => r.length);
      t.ok(`3,000 rows: only those in view are drawn (${drawn} of ${n})`, n >= 3000 && drawn < 200);
      await page.$eval('#tablebox', e => { e.scrollTop = e.scrollHeight; });
      await sleep(300);
      t.ok('scrolled to the end: the last row is drawn', await page.evaluate(n => !!document.querySelector(`#tb tr[aria-rowindex="${n + 1}"]`), n));
      const t0 = Date.now();
      await page.type('#q', 'UPI'); await sleep(50);
      t.ok(`search over 3,000 rows redraws quickly (${Date.now() - t0} ms)`, Date.now() - t0 < 1500);
      await page.$eval('#q', e => { e.value = ''; e.dispatchEvent(new Event('input')); });
      // one turn of the wheel is one small step, also where the rows on screen are swapped
      const top = () => page.$eval('#tablebox', e => Math.round(e.scrollTop));
      const inView = () => page.evaluate(() => { const b = document.getElementById('tablebox').getBoundingClientRect(); let y = b.top + 40, n = 0; for (; y < b.bottom - 4; y += 20) if (document.elementFromPoint(b.left + 300, y).closest('#tb tr')) n++; return n / Math.floor((b.height - 44) / 20 + 1); });
      const wheel = async (by, times) => {
        const from = await top(); let last = from, longest = 0;
        for (let i = 0; i < times; i++) { await page.mouse.wheel({ deltaY: by }); await sleep(30); const y = await top(); longest = Math.max(longest, Math.abs(y - last)); last = y; }
        for (let i = 0, same = 0; i < 40 && same < 5; i++) { await sleep(20); const y = await top(); longest = Math.max(longest, Math.abs(y - last)); same = y === last ? same + 1 : 0; last = y; }
        return { moved: last - from, longest };
      };
      const over = async () => { const b = await (await page.$('#tablebox')).boundingBox(); await page.mouse.move(b.x + 250, b.y + b.height / 2); };
      await over();
      const down = await wheel(100, 40), up = await wheel(-30, 40);
      t.ok(`wheel: 40 steps down move 4,000 px, none jumps (${down.moved}, longest ${down.longest})`, down.moved === 4000 && down.longest <= 400);
      t.ok(`wheel: 40 small steps up move 1,200 px (${up.moved}, longest ${up.longest})`, up.moved === -1200 && up.longest <= 120);
      // a ticked row or an open edit does not stop the rows from being drawn
      const cell = c => page.evaluateHandle(c => { const b = document.getElementById('tablebox').getBoundingClientRect(); return document.elementFromPoint(b.left + 300, b.top + b.height / 2).closest('tr').querySelector(c); }, c);
      await (await cell('.pick')).click(); await over();
      const ticked = await wheel(100, 30);
      t.ok(`a ticked row, then the wheel: the rows are there (${ticked.moved} px)`, ticked.moved === 3000 && (await inView()) === 1);
      const led = await cell('.led'); const id = await led.evaluate(e => e.closest('tr').dataset.id);
      await led.click({ clickCount: 3 }); await page.keyboard.type('Half typed'); await over(); await wheel(100, 6);
      t.ok('an edit goes on while the rows scroll', await page.evaluate(id => document.activeElement.value === 'Half typed' && document.activeElement.closest('tr').dataset.id === id, id) && (await inView()) === 1);
      await wheel(100, 25);
      const filled = await inView();
      const find = v => page.$eval('#q', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, v);
      await find('Half typed');
      t.ok('scrolled far away, the edit is saved and the rows are there', filled === 1 && await page.evaluate(id => document.querySelector(`#tb tr[data-id="${id}"] .led`)?.value, id) === 'Half typed');
      await find('');
      await page.click('#bulkClear'); await page.$eval('#tablebox', e => { e.scrollTop = 6000; }); await sleep(200);
      await (await cell('.pick')).focus(); for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowUp'); await sleep(100);
      t.ok('↑ 25 times: the row is not under the head', await page.evaluate(() => document.activeElement.closest('tr').getBoundingClientRect().top >= document.querySelector('#grid th').getBoundingClientRect().bottom - 1));
      // the cards of a phone have another height: the spacers must follow it
      await page.setViewport({ width: 390, height: 800 }); await sleep(300);
      await page.$eval('#tablebox', e => { e.scrollTop = e.scrollHeight; }); await sleep(400);
      t.ok('phone: scrolled to the end, the last row is drawn and in view', await page.evaluate(n => { const r = document.querySelector(`#tb tr[aria-rowindex="${n + 1}"]`), b = document.getElementById('tablebox').getBoundingClientRect(); return !!r && Math.abs(r.getBoundingClientRect().bottom - b.bottom) < 4; }, n));
      await page.$eval('#tablebox', e => { e.scrollTop = 0; }); await over();
      const cards = await wheel(100, 40);
      t.ok(`phone: 40 steps move 4,000 px (${cards.moved}, longest ${cards.longest})`, cards.moved === 4000 && cards.longest <= 400 && (await inView()) > 0.9);
      await page.setViewport({ width: 1440, height: 1000 }); await sleep(300);
      // the keyboard reaches a row outside the drawn window
      await page.$eval('#tablebox', e => { e.scrollTop = 0; });
      await sleep(200);
      await page.focus('#tb tr:nth-child(1) .pick');
      for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowDown');
      t.eq('↓ 60 times: row 61 has focus', await page.evaluate(() => document.activeElement.closest('tr').dataset.id), '61');
    } else t.skip('virtual grid', 'perf-60-pages.pdf not generated');

    // ---- password prompt ----
    t.section('UI: password');
    const pw = statements.find(s => s.password);
    if (pw) {
      await upload(path.join(SYN, pw.file), '#pw.show');
      t.ok('a locked PDF asks for its password', await page.$eval('#pw', e => e.classList.contains('show')));
      await page.type('#pwd', pw.password);
      await page.click('#pw button[type=submit]');
      await page.waitForSelector('#review.show', { timeout: 30000 });
      t.eq('the right password opens it', await rowCount(), pw.rows.length);
    }

    // WCAG AA in both themes: the review screen with its row states (a mismatch, a selection) and every badge
    // colour shown, and the upload screen
    t.section('UI: contrast (AA), light and dark');
    await upload(path.join(SYN, 'hdfc.pdf'));
    const states = () => page.evaluate(() => {
      const rows = document.querySelectorAll('#tb tr');
      if (rows[0]) rows[0].classList.add('mis'); if (rows[1]) rows[1].classList.add('sel');
      const b = document.getElementById('balBadge'), strip = b.parentElement;
      for (const c of ['amber', 'red']) { if (strip.querySelector('.sw-' + c)) continue; const x = b.cloneNode(true); x.id = ''; x.className = b.className.replace(/\b(green|amber|red)\b/g, '') + ' ' + c + ' sw-' + c; x.textContent = c === 'amber' ? '3 rows need a look' : 'Does not balance'; strip.appendChild(x); }
    });
    for (const th of ['light', 'dark']) {
      await page.evaluate(v => STT_THEME.set(v), th);
      await states();
      await sleep(400); // (colours ease over 0.15 s)
      t.eq(`${th}: no text under AA contrast on the review screen (row states and badges included)`, await page.evaluate(contrastIn, '#mapping'), []);
      await page.screenshot({ path: path.join(SHOTS, `review-${th}.png`), fullPage: false });
    }
    await page.evaluate(() => { document.querySelectorAll('[class*="sw-"]').forEach(x => x.remove()); document.querySelectorAll('#tb tr.mis,#tb tr.sel').forEach(x => x.classList.remove('mis', 'sel')); });
    await page.evaluate(() => scrollTo(0, 0)); await page.click('#back'); await sleep(100);
    for (const th of ['light', 'dark']) {
      await page.evaluate(v => STT_THEME.set(v), th);
      await sleep(400);
      t.eq(`${th}: no text under AA contrast on the upload screen`, await page.evaluate(contrastIn, '#mapping'), []);
      await page.screenshot({ path: path.join(SHOTS, `upload-${th}.png`), fullPage: false });
    }
    await page.evaluate(() => STT_THEME.set('system'));

    t.eq('no page errors', errors, []);
    t.eq('no request leaves the page (fonts and libraries are local)', outside, []);
  } finally {
    await browser.close();
    srv.close();
  }
};
if (require.main === module) module.exports().then(() => t.done());
