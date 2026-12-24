// The mapping screen's core: the preview models and the manual reading they lead to (no browser).
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { t } = require('./lib/check');
const { pagesOf } = require('./lib/real');
const R = require('../js/core/solve.js');
const SH = require('../js/core/sheets.js');

const SYN = path.join(__dirname, 'synthetic');

module.exports = async function run() {
  const expF = path.join(SYN, 'expected-mapping.json');
  if (!fs.existsSync(expF)) { t.section('Mapping (core)'); t.skip('mapping fixtures', 'run tests/make-statements.py first'); return; }
  const exp = JSON.parse(fs.readFileSync(expF, 'utf8'));

  t.section('Mapping (core): PDF with unknown column names');
  {
    const pages = await pagesOf(path.join(SYN, 'mapping-unknown.pdf'));
    // Before the universal reader nothing was read ("No header found"); the header is optional now.
    const auto = R.readStatement(pages, null);
    t.ok(`auto reads it by geometry: ${exp.rows} rows, 100%, silently`, auto.rows.length === exp.rows && auto.score.ok === auto.score.total && auto.accept === 'silent', `${auto.rows.length} rows, ${auto.accept}`);
    const pv = R.previewLines(pages, 40);
    t.ok('preview: up to 40 lines with their items', pv.lines.length > 20 && pv.lines.length <= 40 && pv.lines.every(l => l.items && l.sig != null));
    const hi = pv.lines.findIndex(l => /^When\b/.test(l.text));
    t.ok('preview: the header line is shown', hi >= 0);
    // one unknown word over each column: found as the header by its layout (before: no header marked)
    t.eq('preview: the header of unknown words is marked', pv.headerIndex, hi);
    // the user clicks the header line: its columns show up, all unknown
    const opts = { headerLine: pv.lines[hi].sig };
    const pv2 = R.previewLines(pages, 40, opts);
    t.eq('header picked: marked in the preview', pv2.headerIndex, pv2.lines.findIndex(l => l.sig === opts.headerLine));
    t.eq('header picked: 5 columns, their roles found from the values (before: all unknown)', pv2.cols.map(c => c.type).join(), 'date,narration,debit,credit,balance');
    t.eq('header picked: the labels', pv2.cols.map(c => c.label).join(), Object.keys(exp.columns).join());
    t.ok('header picked: columns widened over the values', pv2.cols.every(c => c.x1 > c.x0));
    // then sets each column's type
    opts.columnTypes = exp.columns;
    const pv3 = R.previewLines(pages, 40, opts);
    t.eq('types set: shown on the columns', pv3.cols.map(c => c.type).join(), 'date,narration,debit,credit,balance');
    const man = R.readStatement(pages, null, { options: opts });
    t.ok(`manual reading: ${exp.rows} rows, 100%`, man.rows.length === exp.rows && man.score.ok === man.score.total && man.strategy === 'manual', `${man.rows.length} rows, ${man.score.ok}/${man.score.total}`);
    t.eq('manual reading: opening', man.opening, exp.opening);
    t.eq('manual reading: closing', man.closing, exp.closing);
    // the same options as a saved profile (Phase 3) read it on their own
    const prof = R.readStatement(pages, opts);
    t.ok('as a profile: 100%', prof.strategy === 'profile' && prof.accept === 'silent');
    // month first on a day-first statement: rows dated after the 12th are lost, and the score says so
    const mdy = R.readStatement(pages, null, { options: Object.assign({}, opts, { dateOrder: 'mdy' }) });
    t.ok('"Month first" by mistake: the lost rows count against it', mdy.score.unread > 0 && mdy.score.total === exp.rows && mdy.accept === 'mapping', `${mdy.score.ok} of ${mdy.score.total}, ${mdy.score.unread} unread`);
    // a wrong choice shows in the score
    const swapped = R.readStatement(pages, null, { options: Object.assign({}, opts, { columnTypes: Object.assign({}, exp.columns, { Out: 'credit', In: 'debit' }) }) });
    t.ok('debit/credit picked the wrong way round: still balances (swap is tried), or scores lower', swapped.score.value <= man.score.value);
  }

  t.section('Mapping (core): CSV with unknown column names');
  {
    const sheets = SH.workbookSheets(XLSX, new Uint8Array(fs.readFileSync(path.join(SYN, 'mapping-unknown.csv'))), 'mapping-unknown.csv');
    // (the table reader before step 7 found no header here; the universal reader finds it from the columns and
    // reads the CSV like the PDF with the same unknown labels)
    const auto = SH.readSheets(sheets, null);
    t.ok(`auto: reads without help, ${exp.rows} rows, 100%`, auto.rows.length === exp.rows && auto.score.ok === auto.score.total && auto.accept === 'silent', `${auto.rows.length} rows ${auto.accept}`);
    const pv = SH.previewSheet(sheets, {});
    t.ok('preview: first rows as text, header row found', pv.headerRow === exp.csvHeaderRow && pv.rows.length >= 20 && pv.rows[exp.csvHeaderRow][0] === 'When', `header ${pv.headerRow}`);
    // a wrong header row picked by hand, then the right one
    const wrong = SH.previewSheet(sheets, { headerRow: 0 });
    t.ok('header row picked by hand: the preview follows', wrong.headerRow === 0, `header ${wrong.headerRow}`);
    const opts = { headerRow: exp.csvHeaderRow };
    const pv2 = SH.previewSheet(sheets, opts);
    t.eq('header row picked: labels', pv2.cols.map(c => c.label).join(), 'When,Info,Out,In,Left');
    opts.columnTypes = { '#0': 'date', Info: 'narration', Out: 'debit', '#3': 'credit', Left: 'balance' };
    t.eq('types set by label or by column number', SH.previewSheet(sheets, opts).cols.map(c => c.type).join(), 'date,narration,debit,credit,balance');
    const man = SH.readSheets(sheets, null, { options: opts });
    t.ok(`manual reading: ${exp.rows} rows, 100%`, man.rows.length === exp.rows && man.score.ok === man.score.total && man.strategy === 'manual', `${man.rows.length} rows, ${man.score.ok}/${man.score.total}`);
    t.eq('manual reading: opening', man.opening, exp.opening);
  }
};
if (require.main === module) module.exports().then(() => t.done());
