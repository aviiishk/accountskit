// Static checks on the shipped source: no raw "</" inside JS (breaks inline/Live Server use),
// every file parses, and no account-number-like digit runs or e-mail addresses are committed.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { t } = require('./lib/check');

const ROOT = path.join(__dirname, '..');
const files = ['js/core', 'js/app'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.js')).map(f => path.join(d, f)));

t.section('static: JS sources');
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const raw = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /(^|[^\\])<\//.test(l));
  t.ok(`${f}: no unescaped "</"`, !raw.length, raw.slice(0, 3).map(([n]) => 'line ' + n).join(', '));
  let parsed = true;
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); } catch (e) { parsed = false; }
  t.ok(`${f}: parses`, parsed);
  const digits = src.match(/(?<![\w.])\d{11,18}(?![\w.])/g) || [];
  t.ok(`${f}: no account-number-like digit runs`, !digits.length, digits.slice(0, 3).join(', '));
  const mails = src.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi) || [];
  t.ok(`${f}: no e-mail addresses`, !mails.length, mails.slice(0, 3).join(', '));
}
t.section('static: generated data');
{
  const { build, OUT } = require('../tools/build-data.js');
  t.ok('js/core/data.js matches data/*.json (run node tools/build-data.js)', fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === build());
}
t.done();
