# TDS Assistant: browser test report

**Date:** 2026-12-26. **Build:** branch `feature/accounting-tools`, local platform (`npm run dev`), customer app at `http://localhost:3001`.

**Result:** 36 of 36 checks passed.

## How it was tested

- A real Google Chrome without a window, driven by Playwright through the same buttons and boxes that a person uses. [A script](../../tests/manual/tool-05.ts) did the clicking, so the session can be repeated. The main screens were looked at as screenshots.
- A new customer with a new workspace and company.
- Only [a synthetic list](../../tests/e2e/tds-files.ts) of payments. The tax for each payee was worked out by hand and is written there.

**Not tested, not confirmed:**

- **No tax professional has checked the rates.** The tool asks a person to confirm them in each check.
- Real exports of Tally Prime or other programs. When a heading is unknown, the tool asks for the column.

## Where the rates come from

| What | Source |
|---|---|
| Rates and limits of each kind of payment | The text of section 393 of the Income-tax Act 2025, read at [Indian Kanoon](https://indiankanoon.org/doc/116609761/). The official site refused automated reading, so compare them there |
| 10% on interest (the Act says "rates in force"), payment codes, 20% or 5% without a PAN, interest of 1% and 1.5%, payment by the 7th and for March by 30 April | Professional articles only: [Pardeep Jha](https://pardeepjha.com/blog/tds-rate-chart-fy-2026-27-section-393-income-tax-act-2025), [Taxguru](https://taxguru.in/income-tax/quarterly-tds-tcs-statements-forms-138-140-144-143-rpu-fvu.html) |

## The payees

| Payee | Case | Expected tax | Result |
|---|---|---|---|
| Rao Audit LLP | The second bill passes 50,000 for the year; tax on both | 7,000 | As expected |
| Kaveri Transport | One bill above 30,000, then together above 1,00,000 | 1,030 | Too little deducted, by 280 |
| Konkan Builders Pvt Ltd | Rent above 50,000 a month; one payment three days late | 12,000 | As expected, interest about 180 |
| Nandi Brokers | No PAN | 5,000 | Too little deducted, by 4,500 |
| Godavari Hardware Mart Ltd | Goods for 52 lakh; tax only above 50 lakh | 200 | As expected |
| Sahyadri Stationers Pvt Ltd | Small bill | 0 | Below the limit |
| Mehta Consultants | 6,500 deducted | 6,000 | Too much deducted, by 500 |
| Asha Tiffin | Not subject to TDS | 0 | No TDS |

## Rules

| What was done | Result |
|---|---|
| A list without dates and amounts | The tool asks for the columns |
| A payment without a date, and one of last year | Named with its row, or left out with a message |
| Before the kinds were chosen | Nothing is calculated; suggestions are only suggestions |
| Entered 0.5% from a certificate | The tax follows, and goes back when the rate is removed |
| Changed the limit for professional fees, and put it back | The result follows at once |
| Letters as a rate | Refused |
| Export | Payees, payments and months agree with the totals on the screen |
| Marked as finished | Nothing can be changed until it is opened again |
| Chose the list again | Kinds, rates, confirmation and notes stay |
| Approved invoices instead of a list | Offered, also for a supplier without a GSTIN |

At 820, 390 and 320 px nothing scrolls sideways. The browser contacted no other site, and its console showed no error.

## What it does not do

- Salaries, payments abroad, TCS, filing of returns and payment of tax.
- It does not know whether a business has to deduct at all, for example because of its turnover, or whether an exception applies.
- The interest is an estimate for tax that was deducted or paid late. Tax that is still missing brings more interest until the day it is deducted.

## Problems found and fixed on the way

- On a small phone, the rates "1% persons, 2% others" were cut off.
- The number behind the date of a payment did not say that it is the bill number.

## Automatic tests

`tests/unit/tds.test.ts`, `tests/integration/workpapers.test.ts` and `tests/e2e/tds.spec.ts` keep this behaviour.

## Repeat it

```
npm run dev
node tests/manual/tool-05.ts
```

Downloads, screenshots and results go to `.local-files/manual/tool-05/`, which is git-ignored.
