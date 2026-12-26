# Invoice to Accounting: browser test report

**Date:** 2026-12-26. **Build:** branch `feature/accounting-tools`, local platform (`npm run dev`), customer app at `http://localhost:3001`.

**Result:** 58 of 58 checks passed in two sessions. One scan was misread in one field; the tool marked that field for comparison, as it should.

## How it was tested

- A real Google Chrome without a window, driven by Playwright through the same buttons and boxes that a person uses. [A script](../../tests/manual/tool-02.ts) did the clicking, so the sessions can be repeated. The main screens were looked at as screenshots.
- Each session signed up a new customer, with a new workspace and company.
- Only synthetic invoices, with made-up companies, GSTINs and amounts. [The generator](../../tests/e2e/invoice-documents.ts) calculates the true values itself, and the script compares every field, every line and every voucher with them.

**Not tested:**

- Importing the XML into a real Tally Prime. None is available here. The structure, amounts, signs and dates were checked; Tally's own acceptance was not. This includes the promise that a corrected invoice replaces the earlier voucher.
- Real invoices. Layouts from real suppliers vary more than these eight documents.
- Whether a booking meets GST law. The tool checks sums and the form of a GSTIN. It does not ask the GST portal and does not judge input tax credit.

## Reading

Ten fields each: supplier, supplier GSTIN, invoice number, date, taxable amount, CGST, SGST, IGST, round-off, total. All eight documents took 32 seconds.

| Document | Kind | Fields right | Lines right | Fields it asked to compare |
|---|---|---|---|---|
| sahyadri-0148.pdf | PDF, CGST and SGST | 10 of 10 | 3 of 3 | 0 |
| nandi-771.pdf | PDF, IGST, another layout | 10 of 10 | 2 of 2 | 0 |
| godavari-1902.pdf | PDF, several rates and a discount | 10 of 10 | 3 of 3 | 0 |
| sahyadri-0163-two-pages.pdf | PDF, table over two pages | 10 of 10 | 46 of 46 | 0 |
| sahyadri-0148-scan.pdf | Scan, OCR | 9 of 10 | 3 of 3 | 1, the wrong one |
| nandi-771-photo.jpg | Crooked photo, OCR | 10 of 10 | 2 of 2 | 2 |
| godavari-1902-scan.pdf | Scan, OCR | 10 of 10 | 3 of 3 | 1 |
| asha-318.png | Picture, supplier without GST | 10 of 10 | 2 of 2 | 1 |

The misread field: the scan's invoice number begins with `SS/`, and OCR read `S5/`.

## Export

Five invoices were approved and exported.

| Invoice | Debits | Credit to the supplier |
|---|---|---|
| sahyadri-0148 | Purchases 6,598.00, Input CGST 593.82, Input SGST 593.82, Round Off 0.36 | 7,786.00 |
| nandi-771 | Purchases 17,800.00, Input IGST 3,204.00 | 21,004.00 |
| godavari-1902 | Purchases 6,668.00, Input CGST 395.08, Input SGST 395.08, less Round Off 0.16 | 7,458.00 |
| sahyadri-0163 | Purchases 18,431.00, Input CGST 1,658.79, Input SGST 1,658.79, Round Off 0.42 | 21,749.00 |
| asha-318 | Purchases 1,075.00 | 1,075.00 |

Both XML files are well formed, each voucher adds up to zero, each ledger it uses is in the ledgers file, and the bill number is the invoice number. The CSV of one invoice has the right date, number, supplier and total.

## Rules

| What was done | Result |
|---|---|
| Damaged PDF, locked PDF, text named .png, .txt, over 10 MB, 21 pages | Each refused with its own reason |
| Total 100.00 too high on the document | Both amounts are named; Approve is off until it is corrected |
| Approve before comparing a marked field | Not possible |
| `12x` typed as an amount | Marked at the field |
| Chose a field | Its place on the document is marked, also on a crooked photo |
| Left with unsaved changes | Asks first |
| Saved in two windows | The second is refused, nothing is overwritten |
| Ledger of one line changed | The booking shows it at once |
| Same bill added again, as a file and as a photo | Named as a duplicate; a second approval asks for a decision |
| Edited an approved invoice | Locked. "Correct it" opens it again |
| Exported, corrected, exported again | Same voucher ID |
| Ledger names changed for the company | Used in the next export |
| `&` in a ledger name | Escaped in the XML |
| Entered an invoice by hand | Saved and approved |
| History | Old and new value of each change |
| Activity log | Names the steps, no figures and no supplier |

At 820, 390 and 320 px nothing scrolls sideways. The browser contacted no other site, and its console showed no error.

## Problems found and fixed on the way

- The row "Taxable amount" was read as a line of the invoice.
- A table that continues on page 2 without a heading was cut off.
- The lines of a table spoiled OCR. They are now removed before reading.
- After approving an invoice, the list still showed its old state.
- A refused save cleared its own message, because the page loaded the document again.
- On a crooked photo, the mark was beside the field instead of on it.

## Automatic tests

`tests/unit/accounting.test.ts`, `tests/integration/invoices.test.ts` and `tests/e2e/invoices.spec.ts` keep this behaviour. The last one also opens an invoice as a viewer and as somebody from another workspace.

## Repeat it

```
npm run dev
node tests/manual/tool-02.ts read     # reading, approval, export, screen sizes
node tests/manual/tool-02.ts rules    # refusals, corrections, duplicates, history
```

Downloads, screenshots and results go to `.local-files/manual/tool-02/`, which is git-ignored.
