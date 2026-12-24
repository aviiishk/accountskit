// The "Adjust reading" screen in headless Chrome: opens by itself when nothing can be read, the header row and the
// column types are picked by clicking, the live preview scores the reading, "Use this reading" loads it, and the
// screen opens again from the review with the same choices. Screenshots go to tests/ui-screenshots (git-ignored).
const fs = require('fs');
const path = require('path');
const { t } = require('./lib/check');
const { launch } = require('./lib/browser');
const { serve } = require('./lib/server');
const { contrastIn } = require('./lib/contrast');
const { REAL, realPath, haveReal } = require('./lib/real');

const ROOT = path.join(__dirname, '..');
const SYN = path.join(__dirname, 'synthetic');
const SHOTS = path.join(__dirname, 'ui-screenshots');
const visible = sel => `${sel}:not([hidden])`;

// The selects are drawn again after each reading (debounced 150 ms): a choice made on one about to be replaced
// is lost, so each choice is checked after the redraw and made again if needed.
async function pickTypes(page, types) {
  for (let round = 0; round < 5; round++) {
    for (const [k, v] of types.entries()) {
      await page.waitForSelector(`#mapCols select[data-col="${k}"]`);
      if (await page.$eval(`#mapCols select[data-col="${k}"]`, e => e.value) !== v) await page.select(`#mapCols select[data-col="${k}"]`, v);
      await new Promise(r => setTimeout(r, 30));
    }
    await new Promise(r => setTimeout(r, 400));
    const now = await page.$$eval('#mapCols select', s => s.map(x => x.value));
    if (types.every((v, k) => now[k] === v)) return;
  }
}
const badge = page => page.$eval('#mapBadge', e => ({ cls: e.className, text: e.textContent }));
const waitGreen = page => page.waitForFunction(() => /green/.test(document.getElementById('mapBadge').className), { timeout: 10000 });

module.exports = async function run() {
  t.section('Mapping screen in the browser');
  const expF = path.join(SYN, 'expected-mapping.json');
  if (!fs.existsSync(expF)) { t.skip('mapping UI', 'run tests/make-statements.py first'); return; }
  const exp = JSON.parse(fs.readFileSync(expF, 'utf8'));
  const browser = await launch();
  if (!browser) { t.skip('mapping UI', 'no Chrome found (set CHROME_PATH)'); return; }
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve(ROOT);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const types = ['date', 'narration', 'debit', 'credit', 'balance'];
  try {
    await page.goto(srv.url + 'index.html', { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear());

    // ---- PDF ----
    // Unknown column names: read by geometry and the balance equation, straight to the review (before the
    // universal reader this PDF opened the mapping screen with "No header found").
    await (await page.$('#file')).uploadFile(path.join(SYN, 'mapping-unknown.pdf'));
    await page.waitForSelector('#review.show', { timeout: 20000 });
    t.ok('unknown column names: read by itself, no mapping screen', await page.$eval('#mapping', e => e.hidden));
    t.eq(`unknown column names: ${exp.rows} rows`, await page.$$eval('#tb tr', r => r.length), exp.rows);
    await page.click('#adjust');
    await page.waitForSelector(visible('#mapping'));
    await waitGreen(page);
    // an option changes the reading live (debounced)
    await page.select('#mapOpts select[data-opt="dateOrder"]', 'mdy');
    await page.waitForFunction(() => !/green/.test(document.getElementById('mapBadge').className), { timeout: 5000 });
    t.ok('"Month first" on a day-first statement: the badge drops', true, (await badge(page)).text);
    await page.select('#mapOpts select[data-opt="dateOrder"]', 'auto');
    await waitGreen(page);
    // column boundaries: one between each pair of columns; removing one merges two columns, adding it back splits them
    const bounds = await page.$$eval('#mapLines .bound', h => h.map(x => x.getBoundingClientRect().left + x.getBoundingClientRect().width / 2));
    t.eq('column boundaries drawn between the 5 columns', bounds.length, 4);
    await (await page.$('#mapLines .bound[data-b="2"]')).click({ count: 2 });
    await page.waitForFunction(() => document.querySelectorAll('#mapLines .bound').length === 3 && document.querySelectorAll('#mapCols select').length === 4, { timeout: 5000 });
    t.ok('boundary removed (double-click): two columns merged into one', true, (await badge(page)).text);
    const pad = await (await page.$('#mapLines .chips-pad')).boundingBox();
    await page.mouse.click(bounds[2], pad.y + pad.height / 2, { count: 2 });
    await page.waitForFunction(() => document.querySelectorAll('#mapLines .bound').length === 4, { timeout: 5000 });
    await waitGreen(page);
    t.ok('boundary added back (double-click above the lines): green again', /green/.test((await badge(page)).cls));
    // the keyboard moves a boundary
    const before = await page.$eval('#mapLines .bound[data-b="0"]', e => +e.getAttribute('aria-valuenow'));
    await page.focus('#mapLines .bound[data-b="0"]');
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    t.eq('arrow keys move a boundary', await page.$eval('#mapLines .bound[data-b="0"]', e => +e.getAttribute('aria-valuenow')), before + 4);
    // and so does the mouse: drag a boundary 13 px (10 points) to the right
    const hb = await (await page.$('#mapLines .bound[data-b="1"]')).boundingBox();
    const was = await page.$eval('#mapLines .bound[data-b="1"]', e => +e.getAttribute('aria-valuenow'));
    await page.mouse.move(hb.x + hb.width / 2, hb.y + 40); await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 7, hb.y + 40); await page.mouse.move(hb.x + hb.width / 2 + 13, hb.y + 40); await page.mouse.up();
    await page.waitForFunction(w => Math.abs(+document.querySelector('#mapLines .bound[data-b="1"]').getAttribute('aria-valuenow') - w - 10) <= 1, { timeout: 5000 }, was);
    t.ok('dragging a boundary moves it and reads again', true);
    await page.click('#mapCancel');
    await page.waitForFunction(() => document.getElementById('mapping').hidden);
    await page.click('#back');
    // Day and month could be either way round: the reader cannot decide, so Adjust reading opens and asks.
    await (await page.$('#file')).uploadFile(path.join(SYN, 'mapping-ambiguous.pdf'));
    await page.waitForSelector(visible('#mapping'), { timeout: 20000 });
    t.ok('ambiguous statement: the mapping screen opens by itself', true);
    let b = await badge(page);
    t.ok('the reason is shown: day and month order', /ambiguous/i.test(await page.$eval('#mapWhy', e => e.textContent)), await page.$eval('#mapWhy', e => e.textContent));
    t.ok('the review screen is not shown', await page.$eval('#review', e => getComputedStyle(e).display === 'none'));
    const hi = await page.$$eval('#mapLines .ml', ls => ls.findIndex(l => /When/.test(l.textContent) && /Info/.test(l.textContent)));
    t.ok('the header line is in the preview', hi >= 0);
    await page.click(`#mapLines .ml[data-i="${hi}"]`);
    await page.waitForSelector('#mapCols select[data-col="4"]');
    t.eq('header clicked: one select per column', await page.$$eval('#mapCols select', s => s.length), 5);
    t.ok('header clicked: marked in the preview', await page.$eval(`#mapLines .ml[data-i="${hi}"]`, e => e.classList.contains('hdr')));
    t.eq('header clicked: column bands drawn', await page.$$eval('#mapLines .band', s => s.length), 5);
    await pickTypes(page, types);
    await page.select('#mapOpts select[data-opt="dateOrder"]', 'dmy');
    await waitGreen(page);
    b = await badge(page);
    const amb = exp.ambiguous;
    t.ok(`badge: green, "${amb.rows} of ${amb.rows} rows match the balance"`, b.text === `${amb.rows} of ${amb.rows} rows match the balance`, b.text);
    t.eq('live preview: first 15 rows', await page.$$eval('#mapRows tbody tr', r => r.length), 15);
    t.eq('"Day first": the first row is dated ' + amb.first, await page.$eval('#mapRows tbody tr td.d', e => e.textContent), amb.first.split('-').reverse().join('/'));
    t.eq('band chips say what each column holds', await page.$$eval('#mapLines .band .chip', c => c.map(x => x.textContent)), ['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance']);
    await page.screenshot({ path: path.join(SHOTS, 'mapping-pdf.png'), fullPage: true });
    await page.click('#mapUse');
    await page.waitForSelector('#review.show');
    t.ok('"Use this reading": mapping closes, review shows', await page.$eval('#mapping', e => e.hidden));
    t.eq(`review: ${amb.rows} rows`, await page.$$eval('#tb tr', r => r.length), amb.rows);
    t.ok('review: balance check passed', await page.$eval('#check', e => e.classList.contains('good')));
    // reopen from the review: the choices are kept; Esc cancels back to the review
    await page.click('#adjust');
    await page.waitForSelector(visible('#mapping'));
    t.eq('"Adjust reading" reopens with the same column types', await page.$$eval('#mapCols select', s => s.map(x => x.value)), types);
    await waitGreen(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('mapping').hidden);
    t.ok('Esc closes it, the review is unchanged', await page.$eval('#review', e => e.classList.contains('show')) && (await page.$$eval('#tb tr', r => r.length)) === exp.ambiguous.rows);
    // "Use this reading" saved it: the next statement laid out like this one is read that way, with no questions
    t.eq('the reading is saved in this browser', await page.evaluate(() => STT.profiles.list(localStorage).filter(p => !p.builtin).length), 1);
    await page.click('#back');
    await (await page.$('#file')).uploadFile(path.join(SYN, 'mapping-ambiguous.pdf'));
    await page.waitForSelector('#review.show', { timeout: 20000 });
    t.ok('the same layout again: read by the saved reading, straight to the review', await page.$eval('#mapping', e => e.hidden) && (await page.$$eval('#tb tr', r => r.length)) === amb.rows);
    t.ok('the review says the saved reading was used', /saved for this layout/.test(await page.$eval('#toast', e => e.textContent)), await page.$eval('#toast', e => e.textContent));
    t.ok('and the balance check passes', await page.$eval('#check', e => e.classList.contains('good')));
    // export and import
    const exported = await page.evaluate(() => STT.profiles.exportJSON(localStorage));
    await page.evaluate(() => localStorage.removeItem(STT.profiles.KEY));
    const imported = await page.evaluate(text => STT.profiles.importJSON(localStorage, text), exported);
    t.ok('saved readings export to JSON and import back', imported === 1 && JSON.parse(exported).profiles.length === 1);

    // ---- CSV ----
    await page.click('#back');
    // (before step 7 this CSV opened the mapping screen by itself, "No header found"; the universal reader reads it)
    await (await page.$('#file')).uploadFile(path.join(SYN, 'mapping-unknown.csv'));
    await page.waitForSelector('#review.show', { timeout: 20000 });
    await new Promise(r => setTimeout(r, 200));
    t.ok('CSV with unknown labels: read without help, straight to the review', await page.$eval('#mapping', e => e.hidden) && (await page.$$eval('#tb tr', r => r.length)) === exp.rows);
    await page.click('#adjust');
    await page.waitForSelector(visible('#mapping'));
    t.ok('CSV in Adjust reading: green, the header row marked', /^(\d+) of \1 rows match/.test((await badge(page)).text) && (await page.$eval(`#mapLines tr.ml[data-i="${exp.csvHeaderRow}"]`, e => e.classList.contains('hdr'))), (await badge(page)).text);
    t.eq('CSV: the first rows are shown as a table', await page.$$eval('#mapLines tbody tr', r => r.length) >= 20, true);
    await page.click(`#mapLines tr.ml[data-i="${exp.csvHeaderRow}"]`);
    await page.waitForFunction(() => document.querySelectorAll('#mapCols select').length === 5);
    t.eq('CSV header row clicked: the labels', await page.$$eval('#mapCols .mc span', s => s.map(x => x.textContent)), ['When', 'Info', 'Out', 'In', 'Left']);
    // (before step 7 the Rows option was PDF only; a sheet now has it too, set to Auto = date at the top)
    t.ok('CSV: the Rows option, Auto reading from the date down', /Auto \(top\)/.test(await page.$eval('#mapOpts select[data-opt="layout"] option[value="auto"]', e => e.textContent).catch(() => '')));
    await pickTypes(page, types);
    await waitGreen(page);
    await page.screenshot({ path: path.join(SHOTS, 'mapping-csv.png'), fullPage: true });
    await page.click('#mapUse');
    await page.waitForSelector('#review.show');
    t.eq(`CSV review: ${exp.rows} rows`, await page.$$eval('#tb tr', r => r.length), exp.rows);

    // ---- a statement the reader handles: no mapping screen; Adjust reading shows it at 100% ----
    const key = Object.keys(REAL).find(haveReal);
    const file = key ? realPath(key) : path.join(SYN, 'hdfc.pdf');
    await page.click('#back');
    await (await page.$('#file')).uploadFile(file);
    await page.waitForSelector('#review.show', { timeout: 30000 });
    await new Promise(r => setTimeout(r, 200));
    t.ok('a readable statement goes straight to the review', await page.$eval('#mapping', e => e.hidden));
    await page.click('#adjust');
    await page.waitForSelector(visible('#mapping'));
    await waitGreen(page);
    t.ok('"Adjust reading" on it: green, every row matches', /^(\d+) of \1 rows match/.test((await badge(page)).text), (await badge(page)).text);
    await page.click('#mapCancel');
    await page.waitForFunction(() => document.getElementById('mapping').hidden);

    // ---- a fragmented monospace text report: the preview draws each token at its PDF width ----
    // (fuzz seed 64: Courier, one glyph per text item, drawn out of order, dashed rules; made by tests/fuzz/gen.py)
    const fz = path.join(ROOT, 'tests', 'out', 'ui-frag');
    let made = false;
    try {
      require('child_process').execFileSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(ROOT, 'tests', 'fuzz', 'gen.py'), fz, '64', '65'], { stdio: 'pipe' });
      made = fs.existsSync(path.join(fz, 'fz-64.pdf'));
    } catch (e) { }
    if (!made) t.skip('fragmented monospace preview', 'could not generate (python + reportlab needed)');
    else {
      await page.click('#back');
      await (await page.$('#file')).uploadFile(path.join(fz, 'fz-64.pdf'));
      await page.waitForSelector('#review.show', { timeout: 30000 });
      await page.click('#adjust');
      await page.waitForSelector(visible('#mapping'));
      await page.waitForSelector('#mapLines .ml span');
      t.ok('fragmented monospace PDF: the preview uses the monospace font', await page.$eval('#mapLines', e => e.classList.contains('mono')));
      // the drawn ink of every token, by line: no two overlap (the browser font would run pieces into each other)
      const clash = await page.$$eval('#mapLines .ml', ls => {
        const out = [];
        for (const l of ls) {
          const boxes = [...l.querySelectorAll('text')].map(x => { const r = x.getBoundingClientRect(); return { a: r.left, b: r.right, s: x.textContent }; }).sort((p, q) => p.a - q.a);
          for (let i = 1; i < boxes.length; i++) if (boxes[i].a < boxes[i - 1].b - 0.5) out.push(boxes[i - 1].s + ' | ' + boxes[i].s);
        }
        return out;
      });
      t.eq('fragmented monospace PDF: no two drawn tokens overlap in the preview', clash.slice(0, 5), []);
      await page.screenshot({ path: path.join(SHOTS, 'mapping-fragmented-mono.png'), fullPage: true });
      // the bands, chips, header row and badge in both themes (WCAG AA), with a screenshot of each
      for (const th of ['light', 'dark']) {
        await page.evaluate(v => STT_THEME.set(v), th);
        await new Promise(r => setTimeout(r, 400));
        t.eq(`${th}: no text under AA contrast in Adjust reading (bands, chips, header row)`, await page.evaluate(contrastIn, '#review'), []);
        await page.screenshot({ path: path.join(SHOTS, `mapping-${th}.png`), fullPage: false });
      }
      await page.evaluate(() => STT_THEME.set('system'));
      await page.click('#mapCancel');
      await page.waitForFunction(() => document.getElementById('mapping').hidden);
    }
    t.eq('no console errors', errors.filter(e => !/favicon/.test(e)), []);
  } catch (e) {
    t.ok('mapping UI flow completes', false, e.message);
    try { await page.screenshot({ path: path.join(SHOTS, 'mapping-failure.png'), fullPage: true }); } catch (x) { }
  } finally { await browser.close(); await srv.close(); }
};
if (require.main === module) module.exports().then(() => t.done());
