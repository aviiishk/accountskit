# AccountsKit: UI and UX redesign report

27 December 2026. Branch `feature/accounting-tools`. Local work only: nothing was deployed, no migration was applied and no production setting was changed.

## In short

- Every page of the customer app has a new frame, tighter sizes and one consistent set of parts. The admin app shares the frame.
- Statement to Tally is now a workbench: figures, toolbar, table and export steps are on one screen, and only the table scrolls.
- At 1440 × 900 you see 11 transactions without scrolling. Before, it was 3.
- Reading, balances, mapping, duplicate checks and Tally XML are untouched. The XML is identical to the reference files.
- One browser test failed in the full run and passes alone. The cause is slow database queries on the admin Overview page, not the design. See [Remaining issues](#remaining-issues).

## Problems found

The full audit has 23 findings with measurements: [docs/design/UI-AUDIT.md](docs/design/UI-AUDIT.md). The ones that mattered most:

| Problem | Before |
|---|---|
| Unused width | Content stopped at 1280 px, and Billing and Settings at 672 px, on a 1920 px screen |
| No sense of place | The top bar never named the open page. It disappeared inside Statement to Tally |
| Scrolling inside scrolling | Statement to Tally had three scrolling areas, one inside the other |
| The work was below the fold | Six cards and a banner stood above the transactions |
| Table heads left the screen | On every long list |
| Cut-off columns | Members and Bank Reconciliation at 768 px |
| Sizes made for a website | Buttons and fields 52 px high |

## What changed

### Design

- **Colours and font are the same as before.** No new colour, gradient or animation library.
- The two apps have their own density in one file, `packages/design-tokens/src/product.css`: 40 px controls, smaller corners, one quiet shadow. On touch screens controls stay at 44 px.
- Blue means "act here" or "you are here". Badges are for status, not for ordinary data.

### Parts that were redesigned or added

| Part | Change |
|---|---|
| Frame (`Shell`) | The menu folds to icons with labels on hover, and remembers it. New 56 px bar with a breadcrumb, search, notifications and account menu. Content up to 1680 px |
| `Table` | The head stays visible under the bar. Labelled cards on phones |
| `Rows`, `Row` | New. Settings with the explanation at the left and the control at the right |
| `StartPage` | New. The start page of four tools: the form, with what you need and what you get beside it |
| Tool card | What goes in, what comes out, switch in the header |
| Buttons, fields, badges, cards, panels | Denser, and consistent across pages |

### Pages

| Page | Change |
|---|---|
| Overview | Figures first, then tools you can open directly, then recent use as a table |
| My Tools | Search, filter by category, count |
| Companies | Shows which company you are working on, and switches with one press |
| Members | Explains each role. Joined date under the companies |
| Documents | File type shown on each file. Who added it stands under the date |
| Integrations | Says plainly that none are available yet, and what works today by file |
| Billing | Only what is real: the plan, the included tools, and that nothing is charged |
| Activity log | Event, who, when, result. Colour only where the result needs attention |
| Settings | One list with rows instead of separate cards |
| Help | Search, subjects, and answers that open |
| GST, bank, TDS, ledger and invoice tools | New start pages, visible table heads, same frame |

### Scrolling

- Normal pages scroll as one page. There is no scrolling box inside them.
- Statement to Tally fills the window, and its page does not scroll. The transactions scroll in the middle, and the panel beside them scrolls by itself.
- The space for the scrollbar is always kept, so pages no longer jump sideways.

### Statement to Tally

- **Header:** bank, account, period and file, with the three steps, Adjust reading and New statement.
- **Summary:** opening, withdrawals, deposits, closing and row count on one line, and one balance result instead of three.
- **Table:** ledgers read as plain text and become fields when you point at them or reach them by keyboard. The actions for ticked rows appear only when rows are ticked.
- **Panel:** tabs for Export, Ledgers, Rules, Tally and Activity. Export shows a readiness check and five numbered steps.
- **On a phone:** each transaction is a card, and Export to Tally stays in reach at the bottom.
- Files are still read in the browser and are not sent to the server.

### Screen sizes

| Size | Result |
|---|---|
| 1920 × 1080 | Uses 1,593 px for content. Before: 1,216 px, or 672 px in Settings and Billing. 15 transactions visible, before 8 |
| 1440 × 900 | 11 transactions visible, before 3 |
| 1366 × 768 | 8 transactions visible, with the export panel open |
| 1024 × 768 | 7 transactions visible. The export panel opens over the table |
| 768 × 1024 | All columns and actions of Members, Documents and Companies fit |
| 390 × 844 | Tables become cards. Nothing scrolls sideways |

## Before and after

All data in these pictures is invented demo data. The round "N" button belongs to the development version and is not in the product. The yellow "Demo" label appears only for demo accounts in the development version.

**Statement to Tally**

![Statement review, before and after, 1440](docs/design/redesign/s2t-review-1440.webp)
![Statement review, before and after, 1920](docs/design/redesign/s2t-review-1920.webp)
![Statement upload, before and after](docs/design/redesign/s2t-upload-1440.webp)
![Statement review, after, 1366 and 1024](docs/design/redesign/statement-after-1366-1024.webp)

**Other pages**

![Overview, before and after, 1440](docs/design/redesign/overview-1440.webp)
![Overview, before and after, 1920](docs/design/redesign/overview-1920.webp)
![My Tools, before and after](docs/design/redesign/tools-1440.webp)
![Bank Reconciliation, before and after](docs/design/redesign/bank-reconciliation-open-1440.webp)
![Members, before and after](docs/design/redesign/members-1440.webp)
![Settings, before and after](docs/design/redesign/settings-1440.webp)
![Help, before and after](docs/design/redesign/help-1440.webp)

**Tablet and phone**

![768 × 1024, before and after](docs/design/redesign/tablet-768.webp)
![390 × 844, before and after](docs/design/redesign/phone-390.webp)

## Tests

| Check | Result |
|---|---|
| Types, lint, formatting | Pass |
| Unit tests | 358 of 358 |
| Production build of the website, customer app and admin app | Pass |
| Browser tests on the production build | 50 of 51 in the full run. The last one passes when run alone |
| Accessibility (WCAG 2.2 AA) and sideways scrolling, 320 to 1440 px | Part of the browser tests, on every customer and admin page |
| Statement to Tally, all 21 suites | Pass, including 35 Tally XML references, 94 checks on real statements, 8 with OCR and 12 speed limits |
| Guided sessions through the six tools: upload, review, export | Pass. They ran before the last small layout corrections. The tests above ran after them |
| Scrolling with mouse wheel, small trackpad steps, keyboard and touch | Pass |
| Page errors in the browser console while photographing all pages at six sizes | None |
| Sign-in and menu for all seven demo roles | Pass |
| Public website against the original, pixel by pixel | Identical: 11 pages at 1440 and 390 px. The first comparison found two small leaks from the app design, a button and a label. Both are fixed |

**Speed of Statement to Tally with 3,000 rows,** measured alternately with the original, three runs each:

| | Original | New |
|---|---|---|
| Change a ledger | 21 to 23 ms | 11 to 15 ms |
| Apply the rules | 34 to 40 ms | 27 to 29 ms |
| Open the 60-page statement | 920 to 1,050 ms | 1,043 to 1,089 ms |

**Changes to tests.** One browser test and one section of the Statement to Tally screen tests are new. Two helpers now open the export panel first, because it is behind a button in narrow windows. No expected result was changed.

## Remaining issues

1. **The admin Overview page is slow.** Its data takes about 1.2 seconds on a quiet computer and took 8.9 seconds during the full test run, with about 700 test workspaces in the local database. The access rules look up permissions again for every row. No server file was changed in this work. A repair probably needs a new database migration, so it should be a task of its own.
2. **Opening a very long statement takes about 0.1 seconds longer** than before (60 pages). Editing it is faster.
3. **The local demo shows many tool openings today.** They come from the tests and pictures. The demo accounts and their data are unchanged.
4. **No test on a real phone, or in Safari or Firefox.** Phone and tablet sizes were tested in Chrome.
5. **The screenshots mentioned in the brief did not arrive.** The "before" pictures were taken from the app itself.
