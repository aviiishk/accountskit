# Customer app: UI audit before the redesign

27 December 2026. Measured in Chrome as the demo Owner on every customer page, at 1920 × 1080, 1440 × 900, 768 × 1024 and 390 × 844. The findings are in the order in which they are fixed.

## Shell and layout

| # | Finding | Evidence |
|---|---|---|
| 1 | The content is capped at 1280 px on every page | At 1920 wide, 384 px beside the content stay empty |
| 2 | Some pages are capped again inside that cap | Billing and Settings use 672 px, Help 768 px, always at the left edge |
| 3 | The top bar repeats the workspace and company, and never says which page is open | No breadcrumb outside the statement tool |
| 4 | The menu can only be hidden, only on the statement tool, and only completely | On all other pages it always takes 256 px |
| 5 | On the statement tool the top bar disappears and another bar takes its place | Search, notifications and the account are gone while working |
| 6 | Buttons and fields are 52 px high pills, made for the website | A form of three fields fills a laptop screen |
| 7 | Everything is its own floating card, often with little in it | Overview: the panel "By company" is mostly empty |
| 8 | The width of the page changes when the scrollbar appears | Between Companies (no scrollbar) and Activity log (scrollbar) |

## Scrolling

| # | Finding | Evidence |
|---|---|---|
| 9 | The statement tool has three places to scroll, one inside the other | Page 2,435 px, transactions 720 px, ledger list 358 px |
| 10 | The export steps leave the screen while the transactions are read | They are in a side column that scrolls with the page |
| 11 | Summary and toolbar take the first half of the screen | 8 of 40 transactions are visible at 1920 × 1080, about 4 at 1440 × 900 |
| 12 | The head of long result tables leaves the screen | GST, bank, TDS and ledger results, activity log |
| 13 | Wide tables are cut at tablet width | Members needs 827 px and has 704, Bank Reconciliation needs 800 |

## Statement to Tally

| # | Finding |
|---|---|
| 14 | The same result is told three times: a badge, a card and a green banner of two lines |
| 15 | Ledgers and voucher types are pills. They are data, and names are cut at 136 px while the narration column stays narrow |
| 16 | Search, filter, bulk ledger, party names and undo have equal weight in two cramped rows. Bulk actions are shown when nothing is ticked |
| 17 | Export, Tally data, ledgers, rules and activity are five cards in one column of about 2,400 px |
| 18 | On a phone the table is the desktop table, 900 px wide, scrolled sideways |

## Pages

| # | Finding |
|---|---|
| 19 | Overview shows a chart first. Opening a tool, the usual reason to come, is below the fold |
| 20 | Help is one long column without search or categories |
| 21 | Integrations and Billing are nearly empty and do not say what works today |
| 22 | The activity log gives the same weight to every column, and a green pill to every ordinary row |
| 23 | Documents do not show what kind of file they are |

## Causes in the code

- `packages/ui/src/shell.tsx` holds the width, the padding and the menu for all pages, so 1 to 5 and 8 are fixed there once.
- Sizes of controls are fixed in `basics.tsx` and `forms.tsx` and shared with the website. The apps need their own, denser values from the design tokens, not page by page.
- `Table` scrolls inside its own box at every width, which is why its head cannot stay visible (12).
- `statement-to-tally/css/app.css` gives the table `max-height: 70vh` and the ledger list `360px` inside a page that scrolls as well (9 to 11).
