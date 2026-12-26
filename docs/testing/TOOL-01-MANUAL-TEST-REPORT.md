# Statement to Tally: browser test report

**Date:** 2026-12-26. **Build:** branch `feature/accounting-tools`, local platform (`npm run dev`), customer app at `http://localhost:3001`.

**Result:** 233 of 233 checks passed in three sessions. Two display problems were fixed, and one naming flaw needs a decision (see [Findings](#findings)).

## How it was tested

- A real Google Chrome without a window, driven by Playwright through the same buttons, boxes and file pickers that a person uses: signed in as the demo owner, opened the tool from the platform, uploaded, edited and downloaded. The clicks came from [a script](../../tests/manual/tool-01.mjs), so the session can be repeated. The screenshots of the review, duplicate, password, two-account, mapping, scan, tablet and phone screens were taken for looking at, and the main ones were looked at.
- Only synthetic statements, with made-up names and numbers. The generator is `statement-to-tally/tests/make-statements.py`, and it also writes the true values.
- Every download was read back and compared with those true values. The script adds up in whole paise with its own code, not with the tool's.
- **Not tested:** importing the XML into a real Tally Prime. No Tally Prime is available here. The structure, amounts, signs and dates of the XML were checked; Tally's own acceptance was not.

## Files

| Statement | Kind | Transactions | Debits | Credits | Opening → closing | Result |
|---|---|---|---|---|---|---|
| sbi-new.pdf | PDF | 32 of 32 | 61,405.50 | 60,321.57 | 7,669.92 → 6,585.99 | Pass |
| hdfc.pdf | PDF | 34 of 34 | 57,472.92 | 68,076.75 | 41,250.00 → 51,853.83 | Pass |
| icici-new.pdf | PDF | 33 of 33 | 74,135.48 | 91,999.34 | 9,050.75 → 26,914.61 | Pass |
| icici-like.pdf | PDF | 40 of 40 | 18,74,953.56 | 18,54,862.44 | 2,95,615.36 → 2,75,524.24 | Pass |
| canara-like.pdf | PDF | 30 of 30 | 57,228.79 | 45,984.93 | 14,700.10 → 3,456.24 | Pass |
| overdraft.pdf | PDF, negative balance | 30 of 30 | 86,873.59 | 26,910.42 | 2,000.00 → -57,963.17 | Pass |
| pnb.pdf | PDF, negative balance | 30 of 30 | 93,416.09 | 21,935.19 | 3,000.00 → -68,480.90 | Pass |
| one-transaction.pdf | PDF, one row | 1 of 1 | 0.00 | 5,502.92 | 5,000.00 → 10,502.92 | Pass |
| landscape.pdf | PDF, landscape | 14 of 14 | 40,382.78 | 24,368.69 | 25,000.00 → 8,985.91 | Pass |
| password-protected.pdf | Locked PDF | 30 of 30 | 68,644.64 | 55,721.47 | 25,000.00 → 12,076.83 | Pass |
| scanned.pdf | Scan, read with OCR in 10 s | 8 of 8 | as printed | as printed | 10,000.00 → 10,653.15 | Pass, one name misread |
| table-stars.xlsx | Excel | 30 of 30 | 44,661.61 | 58,620.93 | 41,250.00 → 55,209.32 | Pass |
| table-drcr.xlsx | Excel, one amount column | 30 of 30 | 61,435.55 | 52,732.94 | 12,000.00 → 3,297.39 | Pass |
| table-merged.csv | CSV | 30 of 30 | 65,313.63 | 49,544.20 | 30,500.00 → 14,730.57 | Pass |
| table-serial.csv | CSV | 30 of 30 | 53,802.89 | 80,943.55 | 9,050.75 → 36,191.41 | Pass |
| statement.txt | Text with `\|` between columns | 30 of 30 | 44,661.61 | 58,620.93 | 41,250.00 → 55,209.32 | Pass |
| mapping-unknown.pdf | PDF with unknown column names | 26 of 26 | not compared | not compared | 12,000.00 → 23,728.12 | Pass |

For each file except the scan and the last one, these were also checked: date, amount and balance of every row; opening + credits - debits = closing; both balances on the screen; the balance badge.

## Exports

Checked in the ledgers file and the vouchers file of each of those 15 statements:

- Both files are well formed.
- One voucher for each transaction, and each voucher adds up to zero.
- The bank ledger is debited by the total of the credits and credited by the total of the debits.
- Payment, Receipt or Contra, and the date, match the statement.
- No voucher ID occurs twice, and exporting again gives the same file byte for byte.
- Each ledger that a voucher uses is in the ledgers file.

## Functions

| Function | What was done | Result |
|---|---|---|
| Narration, ledger, voucher type | Edited in the table, including `&` and `<`, then exported | In the XML exactly as typed |
| Undo | Undid the three edits | First version restored |
| Rules | Added "HDFC BANK → Rule Ledger" and applied it | 9 matching rows changed, no other row |
| Several rows at once | Filtered to deposits, ticked all, set one ledger | 20 deposits changed, no withdrawal |
| Duplicates | Loaded a Tally file that already holds 10 of 40 vouchers | 30 exported, 10 set to Skip |
| Overlapping files | Joined two files that share 5 rows | 40 rows, none twice |
| Two accounts in one file | Uploaded it | Asks which one; "Next account" leads to the other |
| Ambiguous dates | Uploaded a file where day and month could be swapped | Adjust reading opens; the chosen order is used |
| Saved profile | Uploaded the same layout again | Read without a question |
| Rules after a reload | Reloaded the page | Still there |

## Wrong files

| File | What the tool says |
|---|---|
| Damaged PDF | This PDF is damaged or incomplete: download it again from net banking. |
| Empty file | This file is empty: download the statement again from net banking. |
| Picture named .pdf | This is a picture, not a statement file: download the statement from net banking as PDF or Excel and choose that file. |
| Program named .xlsx | This file is not a PDF, Excel or CSV statement: download the statement from net banking as PDF, Excel or CSV. |
| CSV without a table | Opens Adjust reading. Never reaches the export |
| Wrong password | That password did not open the PDF: check it and try again. |

After each of these, the next file could be read without reloading the page.

## Privacy

- Every request of the page was recorded in all three sessions. None carried statement data, and none went to another server. The only request with content is the launch, which holds the workspace ID and the company ID.
- After 40 transactions, no narration was found in the browser's storage. Rules, ledger names and saved layouts are kept there on purpose, in a space of their own for each person and company.
- The tool's page has no cookie and no sign-in.

## Findings

1. **Fixed: the ledger column was cut off on a laptop screen.** Next to the platform's menu, a 1440 px screen left too little width, and Ledger and Voucher had to be scrolled into view. The page now has *Hide menu*, which is remembered. With it the whole table fits (0 px hidden).
2. **Fixed: a finished progress bar and its Cancel button stayed on the screen** next to the question which account to open, and next to the offer to read a scan. Seen on a screenshot, and now part of the checks.
3. **Open, needs your approval: a stray mark from a scan stays in the ledger name.** OCR read "SHARMA TRADERS" as "'SHARMA TRADERS", and the tool proposed the ledger "'sharma Traders". Amounts, dates and balances were right. Removing such marks would change ledger names in exports, so nothing was changed. Until then, correct the ledger in the table; a scan always asks for a check of every row.

No accounting calculation and no export was changed.

## Repeat it

```
npm run stack:up && npm run db:migrate && npm run db:seed:demo
npm run dev
node tests/manual/tool-01.mjs a      # PDF, Excel, CSV and text
node tests/manual/tool-01.mjs b      # editing, rules, duplicates, storage
node tests/manual/tool-01.mjs c      # scans, locked and broken files, layouts, screen sizes
```

Downloads, screenshots and results go to `.local-files/manual/tool-01/`, which is git-ignored.
