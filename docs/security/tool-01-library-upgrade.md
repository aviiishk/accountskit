# Tool 01: PDF.js and SheetJS upgrade report

**Nothing has been upgraded.** Tool 01 still ships the versions below. This report records a trial in a separate copy, and asks for a decision (A-013).

## Recommendation

Upgrade to **PDF.js 4.10.38** and **SheetJS 0.20.3**. In the trial, every check gave the same result as today, and no line of Tool 01's own code had to change. Only three files in `lib/` would be replaced.

## What is there now

| Library | Version | Known weaknesses | Exposure in Tool 01 today |
|---|---|---|---|
| PDF.js | 3.11.174 | CVE-2024-4367 (high): a crafted PDF can run a script. Fixed in 4.2.67 | Not reachable: both places that open PDFs set `isEvalSupported: false`, and the platform's policy forbids `eval` |
| SheetJS | 0.18.5 | CVE-2023-30533 (high): prototype pollution from a crafted file. Fixed in 0.19.3 | Reachable in principle: the tool opens workbooks from strangers. We did not try to exploit it |
| | | CVE-2024-22363 (high): a crafted file can hang the page. Fixed in 0.20.2 | Reachable in principle: the browser tab would stop responding |
| tesseract.js | 5.1.1 | None known | - |

Since the readiness review, tools run on their own origin in a sandboxed frame. A crafted file can therefore no longer reach the person's AccountsKit session. It could still falsify the statement being converted, which is why the upgrade is still worth doing.

Vulnerability databases still list SheetJS 0.20.3 as affected, because the fixed versions are published only on the vendor's own site and not on npm. The vendor's advisories name 0.19.3 and 0.20.2 as the fixes.

## How Tool 01 uses them

- **PDF.js:** opens a document (with a password if needed), reads the text of each page, and draws pages for OCR.
- **SheetJS:** reads a workbook, walks its cells, formats dates, and writes the "Excel" export.

## Trial

Each candidate went into its own copy of Tool 01, outside the repository. The text and positions that the library hands to the accounting engine were compared item by item, before the engine sees them. The owner's private statements were read in place on this computer and never copied or sent.

| Check | PDF.js 4.10.38 and SheetJS 0.20.3 | PDF.js 6.5.438 (newest) |
|---|---|---|
| Text and positions from 40 PDFs, 7 of them private | **Identical in 40 of 40** | Identical in 35. Five private statements are split into different pieces, with the same characters in total |
| Cells from 9 spreadsheets and CSV files | Identical in 9 of 9 | Not applicable |
| Tally XML against the saved originals | 35 of 35 | 35 of 35 |
| Private statements | 94 of 94 checks | 94 of 94 checks |
| All 21 suites, with browser, OCR, fuzz and speed budgets | All pass | Main reading and browser suites pass, after changing `doc.destroy()`, which no longer exists |
| Changes to Tool 01's code | **None** | One call |

PDF.js 6 gives the same final results on these statements, but it hands the engine different pieces of text. A layout that is not in the test set could then be read differently. Version 4.10.38 avoids that risk and has no known weakness.

## What changes for people

- `pdf.min.js` and `pdf.worker.min.js` are about 316 kB larger together, before compression. `xlsx.full.min.js` grows by about 70 kB.
- PDF.js 4 ships as JavaScript modules only. Its "legacy" build has to be bundled into the same kind of file that Tool 01 loads today, with esbuild. These are therefore no longer unmodified copies from npm, and `lib/VERSIONS.md` must say so.
- Very old browsers may stop working. The trial used the current Chrome only. Firefox and Safari have to be checked before release.

## Steps, if approved

1. Replace the three files in `statement-to-tally/lib/`, and update `lib/VERSIONS.md` and the development versions in `package.json`.
2. Point the test loader (`tests/lib/real.js`) at the new package layout. This changes how the tests load the library, not what they check.
3. Run all 21 suites with the private statements, and the platform's browser tests. Compare the text of all PDFs again.
4. Open one statement of each kind in Firefox and Safari.
5. Commit on its own, so that going back is one `git revert`.

## Rebuilding the trial files

```
npm pack pdfjs-dist@4.10.38
npx esbuild package/legacy/build/pdf.min.mjs --bundle --format=iife --global-name=pdfjsLib --minify --platform=browser --outfile=lib/pdf.min.js
npx esbuild package/legacy/build/pdf.worker.min.mjs --bundle --format=iife --minify --platform=browser --outfile=lib/pdf.worker.min.js
curl -O https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz   # dist/xlsx.full.min.js
```
