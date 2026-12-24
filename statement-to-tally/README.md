# Statement → Tally

Statement → Tally turns a bank statement (PDF, scanned PDF, XLSX, XLS or CSV) into Tally Prime XML. It runs
entirely in the browser. All libraries are bundled in `lib/` and nothing is uploaded.

## Using it

1. **Open `index.html`.** Serve the folder (for example with VS Code Live Server) or open the file directly.
   Opening it from disk works for everything except OCR.
2. **Upload** a statement. A locked PDF asks for its password. What the file is comes from its content, so
   these all work:
   - PDF: text, fragmented text, scanned (OCR), landscape or printed sideways, locked, hundreds of pages
     (progress and Cancel);
   - Excel `.xlsx` and `.xls`, and the `.xls` files that are really web pages or tab-separated text;
   - CSV and TXT with any of `,` `;` tab `|`, in UTF-8 (with or without BOM), UTF-16 or Windows-1252.

   Choose several files of one account to join them (in date order, overlaps kept once, a missing statement
   named). A file with several accounts asks which one, or all of them one after another. A file that cannot be
   read says why in one sentence.
3. **Review.**
   - The summary strip shows the opening and closing balances, with a balance badge
     (`✓ Balanced: N of N rows match`).
   - Each row shows its ledger, voucher type and narration, and all three can be edited. Ledger names come from
     the narration (the party), from your rules, or from a special ledger (Bank Charges, Cash, …). Rows with no
     party go to Suspense.
   - Filters, search and bulk apply work across rows.
   - Keyboard: arrows to move, Enter to edit, Esc to leave a cell, Ctrl+Z to undo.
   - The side panels hold **Rules**, **Already in Tally?** (load your ledger list so that existing names are
     reused) and the bank ledger name and group.
4. **Export.** Import into Tally in two steps:
   1. `…_step1_ledgers.xml` creates the ledgers;
   2. `…_step2_vouchers.xml` creates the vouchers.

   Vouchers carry deterministic GUIDs/REMOTEIDs, so importing the same statement twice does not duplicate
   them. Import instructions, a CSV file and an Excel file can be downloaded too.

If the reading is not certain (the balances don't add up, or the day/month order is ambiguous), **Adjust
reading** opens. There you can:

- pick the header line, or drag column boundaries;
- set column types;
- choose how rows and wrapped narrations are laid out;
- set the date order.

Every change is read again at once. Choose *Use this reading* to save it as a profile, and the next statement
with the same layout is read that way automatically. Profiles and learned party-name shapes stay in this
browser. They can be exported and imported as JSON.

## Theme

The page follows the system's light or dark setting. The button at the right of the header cycles System →
Light → Dark; a choice other than System is saved in this browser (`localStorage`). Every colour is a CSS token
in `css/app.css`, with a light and a dark set, and both meet WCAG AA contrast (checked by the browser tests).

## Speed

pdf.js and the reader run in a Web Worker (`js/app/read-worker.js`), started when the page loads. So the page
never freezes while a statement is read, and a long read or OCR shows progress per page with a Cancel button.
pdf.js extracts each page in its own worker while the reader already types the previous one. Opened from disk
(`file://`), Chrome allows no workers, so the same code runs on the page instead: it gives the same result, only
less smoothly. Serve the folder (for example with Live Server) for full speed. Add `?perf=1` to the URL to see
the time each stage takes. `node tools/perf-report.js` measures every statement in `tests/real/` and the
60-page synthetic statement.

## How the reader works

The reader is general: no bank is named in its logic. It finds columns from geometry and decides each column's
role from the running-balance arithmetic. It decides the day/month order and how wrapped narrations are joined
once per document. PDFs whose text is drawn in fragments (one item per glyph, out of order, overprinted) are
rebuilt into words by the page's character pitch, and monospace text reports (printed from an accounting
program or a web page) are read on their character grid, with page totals and the grand total checked as
checksums. Header words, saved profiles and bank word lists are only hints, and the document's evidence
wins. A reading is accepted without questions only when every row balances. See
[docs/READER-ALGORITHM.md](docs/READER-ALGORITHM.md) for the language-neutral specification (stages A–J).

Bank knowledge is data, in `data/*.json`: header words, IFSC prefixes, bank names, channel codes, party-name
shapes and output conventions. After editing it, run `node tools/build-data.js` to regenerate
`js/core/data.js`.

## Layout

| path | content |
|---|---|
| `index.html`, `css/`, `js/app/` | the page: upload, review grid, Adjust reading, export |
| `js/core/` | reader stages (`tokens`, `layout`, `solve`, `meta`, `profiles`, `party`, `sheets`) and the Tally XML writer |
| `data/` | bank knowledge as data |
| `lib/` | vendored pdf.js 3.11.174, SheetJS 0.18.5, tesseract.js, Inter (see `lib/VERSIONS.md`) |
| `tests/` | the test suite |
| `docs/` | the reader specification |

## Tests

```
npm install
npm test                     # every suite, with a summary table
npm run fuzz -- --n 5000     # a longer fuzz run (PDF and spreadsheet)
```

- The browser tests need an installed Chrome or Chromium. Set `CHROME_PATH` if it is not found.
- The synthetic statements are generated by `python tests/make-statements.py` (reportlab, Pillow) on first
  run. Their names and numbers are made up.
- The real statements' tests and their XML goldens are skipped unless the real files are present.
  - Put the PDFs in `tests/real/` and list them in `tests/real/files.json` (`{ "kotak": "<file name>", … }`),
    with the expected values in `tests/real/expectations.json`.
  - `tests/real/`, `tests/golden/` and every `*.pdf` are git-ignored: real statements, names and account
    numbers are never committed.
- `tests/golden-synthetic/` holds committed byte-identical XML goldens for a synthetic statement. Record them
  again only on purpose: `node tests/test-golden.js --record-synthetic`.

## Limits

- **OCR.** A scanned statement is only as good as its OCR. Rows that don't balance are flagged, and an OCR
  reading always asks you to check every row.
- **No balance column.** A statement without one cannot be checked row by row, so it is marked *unverified*.
- **Several accounts stacked in one sheet** (not one per sheet or per page) are read as one statement; its
  balances then do not add up, so it goes to Review, never silently to export. An account picked from a file of
  several is read as it is: Adjust reading works on whole files.
- **Foreign currency.** Amounts are imported as printed; the tool never converts them.
- **Unusual layouts.** A layout the reader cannot resolve goes to Review or Adjust reading, never silently to
  export.
