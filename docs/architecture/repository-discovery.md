# Repository discovery (Phase 0)

Inspected on 2026-12-25, before any platform code existed.

## What was there

| Item | Finding |
|---|---|
| Specifications | Master Engineering PRD v2.0 and Complete Design System, both read in full |
| `assets/` | 9 official logo PNGs (light, dark, mark, app icon) |
| `statement-to-tally/` | Tool 01: a static browser application |
| Git | Initialised, no commits; remote pointed at a misspelled owner (see A-007) |
| Backend, database, auth, CI, deployment | None, apart from a static `vercel.json` inside Tool 01 |

## Tool 01 as found

- **Stack:** plain HTML, CSS and JavaScript with no framework and no build step. Vendored pdf.js 3.11.174, SheetJS 0.18.5 and tesseract.js. npm packages are used only by the tests.
- **Entry point:** `index.html`, which loads `js/core/*` (reader and XML writer) and `js/app/*` (the page). A Web Worker (`js/app/read-worker.js`) reads statements.
- **Network:** no `fetch`, `XMLHttpRequest`, `sendBeacon` or `WebSocket` call in its own source. Statements stay in the browser.
- **Accounts and tenancy:** none.
- **Persistence:** browser `localStorage` only.

| Key | Holds |
|---|---|
| `stt.v1` | Mapping rules and preferences |
| `stt.profiles.v1` | Saved reading profiles |
| `stt.shapes.v1` | Learned party-name shapes |
| `stt.tallyLedgers.v1` | Ledger names already in Tally, per company name |
| `stt-theme` | Light or dark theme |

### Features confirmed in the source

PDF (text, fragmented, scanned with OCR, password-protected), XLSX, XLS, CSV and TXT import; joining several files; choosing between accounts in a file; column and layout detection; opening and closing balance checks; review grid with ledger, voucher type and narration editing; rules and bulk changes; comparison with ledgers already in Tally; ledger XML, voucher XML, combined XML, CSV and Excel export; fixed voucher IDs so that a repeated import does not duplicate.

### Baseline tests

All 21 suites were run before any change: 0 failed, 0 skipped. This includes byte-identical XML goldens, 300 fuzz seeds (PDF and spreadsheet) and the real-statement suite, whose files exist only on the owner's computer.

## Security findings

1. **Real customer data was one `git add` away from being published.** The tool's README says real statements are git-ignored, but its `.gitignore` held only `__pycache__/`. Real statements, account numbers and balances were in `tests/real`, `tests/golden`, `tests/out` and `tests/ui-screenshots`. The root `.gitignore` now excludes them and CI checks it (`scripts/check-private-files.sh`).
2. The repository's `.git` folder already held unreferenced objects from an earlier, uncommitted `git add`. They are not part of any commit and are not pushed. Running `git gc --prune=now` removes them.
3. Tool 01 keeps its data in one `localStorage` space, so two people or two companies using the same browser would share rules and ledger names. The integration separates them (ADR-0005).

## Integration path

**Direct integration (PRD path A).** The tool is self-contained and well tested, so it is served byte for byte, behind platform launch checks. Nothing in `statement-to-tally/` is edited.
