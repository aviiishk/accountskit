# GST Reconciliation Assistant: browser test report

**Date:** 2026-12-26. **Build:** branch `feature/accounting-tools`, local platform (`npm run dev`), customer app at `http://localhost:3001`.

**Result:** 35 of 35 checks passed.

## How it was tested

- A real Google Chrome without a window, driven by Playwright through the same buttons and boxes that a person uses. [A script](../../tests/manual/tool-03.ts) did the clicking, so the session can be repeated. The main screens were looked at as screenshots.
- A new customer with a new workspace and company.
- Only synthetic files. [They](../../tests/e2e/gst-files.ts) describe one month with 39 documents, and say for each what a correct comparison finds. The totals are added up there and not taken from the tool.

**Not tested:**

- **A GSTR-2B file from the real GST portal.** None is available here, and the portal publishes no description of the format that could be read without signing in. The names in the JSON file were checked against an open-source program that reads these files (India Compliance). The layout of the Excel file comes from general knowledge. Before customers rely on this tool, somebody has to compare the totals of a few real files with the portal.
- Purchase registers exported by a real Tally Prime. The headings follow Tally's; other headings can be chosen by hand.
- Whether a credit may be claimed. The tool compares two files. It shows what GSTR-2B says about the credit and decides nothing.

## Comparing

| Kind | Expected | Found |
|---|---|---|
| Matched, one of them with its number written differently and 0.50 of rounding | 32 | 32 |
| Different: amounts in one, the date in the other | 2 | 2 |
| Possible match: only the number differs | 1 | 1 |
| Only in the books | 2 | 2 |
| Only in GSTR-2B, one with its credit marked as not available | 2 | 2 |

| Tax | Expected | Found |
|---|---|---|
| Books | 31,204.06 | 31,204.06 |
| GSTR-2B | 31,808.32 | 31,808.32 |
| Difference | -604.26 | -604.26 |

The JSON file and the Excel file give the same result. A credit note counts as less tax on both sides.

## Rules

| What was done | Result |
|---|---|
| Damaged JSON, another JSON, a summary without documents, a register as GSTR-2B, a damaged Excel file | Each refused with its own reason |
| Imported goods in the file | Counted and named as not compared |
| A purchase without a GSTIN | Left out and counted |
| A register with a voucher number and a supplier invoice number | The supplier's number is used |
| A register with unknown headings | Asks for the columns; reads it after they are chosen |
| Confirmed a suggested pair | It counts as one document |
| Next step and note | In the list and in the export, also after loading the page again |
| Message for the supplier | Names the document, the date and both amounts |
| Changed the GSTR-2B file | Notes and decisions stay |
| Marked as finished | Nothing can be changed until it is opened again |
| Saved in two windows | The second is refused, nothing is overwritten |
| Export | 39 rows; its columns add up to the tax on both sides |
| An invoice approved in Invoice to Accounting | Offered as the source, and matched |
| Deleted | Gone from the list |

At 820, 390 and 320 px nothing scrolls sideways. The browser contacted no other site, and its console showed no error.

## Problems found and fixed on the way

- On a small phone a date broke in the middle of its year.
- The list of columns for a purchase register offered four columns that only GSTR-2B has.
- The list of columns closed by itself as soon as the last missing one was chosen.
- People who may only look saw the form for a new comparison, although the server would not have saved it.
- A message wrote GSTIN in small letters, and another said "1 imports".

## Automatic tests

`tests/unit/gst-reconcile.test.ts`, `tests/integration/workpapers.test.ts` and `tests/e2e/gst.spec.ts` keep this behaviour. The last one also opens a comparison as a viewer and as somebody from another workspace.

## Repeat it

```
npm run dev
node tests/manual/tool-03.ts
```

Downloads, screenshots and results go to `.local-files/manual/tool-03/`, which is git-ignored.
