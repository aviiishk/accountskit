# Bank Reconciliation: browser test report

**Date:** 2026-12-26. **Build:** branch `feature/accounting-tools`, local platform (`npm run dev`), customer app at `http://localhost:3001`.

**Result:** 36 of 36 checks passed.

## How it was tested

- A real Google Chrome without a window, driven by Playwright through the same buttons and boxes that a person uses. [A script](../../tests/manual/tool-04.ts) did the clicking, so the session can be repeated. The main screens were looked at as screenshots.
- A new customer with a new workspace and company.
- Only synthetic files. [They](../../tests/e2e/bank-files.ts) hold October and November 2026 of one account: a statement in the form that banks use, and a ledger in the form of a Tally export. The balances and the expected results are worked out there and not taken from the tool.

**Not tested:**

- Exports of real banks and of a real Tally Prime. The headings follow common ones. When a heading is unknown, the tool asks for the column.
- Statements in foreign currency. Amounts are taken as they are written.

## Two months

| | October | November |
|---|---|---|
| Entries on the statement, in the books | 2, 2 | 33, 36 |
| Matched | 1 | 29, among them both open entries of October |
| Possible match | 0 | 2: three cheques paid in together, and one of two equal amounts |
| Only on the statement | 1 | 3 |
| Only in the books | 1 | 4 |
| Balance on the statement | 2,67,982.30 | 2,60,240.95 |
| Balance in the books | 2,46,000.00 | 2,51,089.55 |
| Unexplained | 0.00 | 0.00 |

Without October's open entries, November shows 21,982.30 as unexplained. That is exactly the difference between the two balances at the end of October.

## Rules

| What was done | Result |
|---|---|
| A PDF, a file that does not say in which direction money went, a balance that does not follow from the row before | Refused or named, with the reason and the row |
| Opening balances | Found in both files |
| A cheque of October that the bank paid in November | Matched by its number, seven days later |
| Two deposits of the same amount on each side | Matched, because it does not matter which is which |
| Refused one of two candidates | The other one becomes the match |
| Selected entries with different sums | Cannot be matched; the missing amount is shown |
| Matched by hand, and took it apart again | The unexplained amount stays 0.00 throughout |
| Next step and note | In the list and in the export |
| Export | Both sides are complete to the paisa, and the reconciliation statement adds up |
| The file with entries that the books lack | Statement to Tally opens it and shows them |
| Added a missing entry to the books and chose the file again | It matches, and its note is still there |
| Typed a wrong opening balance | The tool says that the file ends with another balance |
| Marked as finished | Nothing can be changed until it is opened again |

At 820, 390 and 320 px nothing scrolls sideways. The browser contacted no other site, and its console showed no error.

## Problems found and fixed on the way

- The narration of a Tally voucher stands one column to the right of where the tool looked, so a cheque number in it was missed.
- A cheque number with leading zeros, such as 000451, was too short to count.
- A line called "Statement total" was reported as a row without a date.
- Comparing 10,000 entries with 10,000 took ten seconds. It takes about two.
- On a phone, the box for selecting an entry had no label.

## Automatic tests

`tests/unit/bank-reconcile.test.ts`, `tests/integration/workpapers.test.ts` and `tests/e2e/bank.spec.ts` keep this behaviour. One of them makes 60 accounts at random and checks that the statement always closes.

## Repeat it

```
npm run dev
node tests/manual/tool-04.ts
```

Downloads, screenshots and results go to `.local-files/manual/tool-04/`, which is git-ignored.
