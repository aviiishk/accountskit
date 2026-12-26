# Ledger Cleanup Assistant: browser test report

**Date:** 2026-12-26. **Build:** branch `feature/accounting-tools`, local platform (`npm run dev`), customer app at `http://localhost:3001`.

**Result:** 35 of 35 checks passed.

## How it was tested

- A real Google Chrome without a window, driven by Playwright through the same buttons and boxes that a person uses. [A script](../../tests/manual/tool-06.ts) did the clicking, so the session can be repeated. The main screens were looked at as screenshots.
- A new customer with a new workspace and company.
- Only [synthetic files](../../tests/e2e/ledger-files.ts): a list of 17 ledgers as Excel, the same list after the cleanup, and masters as XML. What should be found, and the list afterwards, were worked out by hand and are written there.

**Not tested:**

- **An export from a real Tally Prime.** The XML was made in the form that Tally uses.
- Carrying out a plan in Tally. The tool writes a plan for a person, not a file that Tally imports.

## What it found in the list

| Ledger | Found | Suggested |
|---|---|---|
| M/s Rao Traders. | Same name as Rao Traders | Merge |
| Maruthi Stores | One letter away from Maruti Stores | Merge |
| Office Rent, in Sundry Creditors | Unusual group | Move to Indirect Expenses |
| 'SHARMA TRADERS | Stray sign | Rename |
| Old Supplier | No balance and no entries | Delete |
| Mehta Stores | A customer with a credit balance | Nothing: a person decides |
| Suspense | Still has a balance | Nothing: a person decides |
| Kiran Textiles | GSTIN with a typing mistake | Nothing: a person decides |

The other nine were left alone, among them two bank accounts and the CGST and SGST ledgers whose names differ by one character.

## Rules

| What was done | Result |
|---|---|
| A list without ledger names, and XML without ledgers | The tool asks for the column, or refuses |
| Accepted the clear cases together | Only the two that cannot be mistaken |
| "Keep this one instead" | The other ledger is merged, and it can be turned around again |
| Merged into a ledger that does not exist | Refused |
| Planned to delete a ledger with a balance, and to use a name that is taken | Marked as not possible, with the reason, and left out of the plan |
| Took a decision back | The ledger has to be checked again |
| Export | The plan has five steps: first names and groups, then merging, then deleting. The list afterwards equals the one worked out by hand and adds up to zero |
| Marked as finished | Nothing can be changed until it is opened again |
| Added the list after the cleanup | Five changes count as done, nothing is left, and notes stay |
| Masters as XML, with two bytes for each letter | Read; a group of the company is followed to Tally's own group |

At 820, 390 and 320 px nothing scrolls sideways. The browser contacted no other site, and its console showed no error.

## Limits

- It sees names, groups and balances, not the entries. Two people with similar names can be two people.
- In a table, groups of the company's own are not understood, unless a column names the main group.
- A ledger counts as unused only for the time of the list. It may have entries in other years.

## Problems found and fixed on the way

- A ledger in the wrong group was also reported for its balance, although the group explains it.
- After the cleanup, a ledger that had been moved still counted as planned.
- On a phone, ledgers without findings had an empty line.
- Text files with two bytes for each letter, which Tally writes, could not be read. This now works for CSV files in all tools.

## Speed

10,000 ledgers are compared in about half a second.

## Automatic tests

`tests/unit/ledgers.test.ts`, `tests/integration/workpapers.test.ts` and `tests/e2e/ledgers.spec.ts` keep this behaviour. One of them makes 60 random plans and checks that the sum of all balances never changes.

## Repeat it

```
npm run dev
node tests/manual/tool-06.ts
```

Downloads, screenshots and results go to `.local-files/manual/tool-06/`, which is git-ignored.
