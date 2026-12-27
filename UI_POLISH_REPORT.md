# Polish and bug-fix round: scrolling and search

A follow-up to the redesign in `UI_UX_REDESIGN_REPORT.md`. No layout, API, database or production setting was changed.

## 1. Why the page jumped

The jump was in **Statement to Tally**, on statements with more than 60 rows. Above that number the table keeps only the rows on screen and swaps them as you scroll. Two things then worked against each other:

1. Each step of the wheel made the tool throw away its rows and draw new ones.
2. Chrome saw the rows above the screen change and moved the scroll position to "correct" for it. That counted as another scroll, so the tool drew again, and Chrome corrected again.

40 wheel steps of 100 px should move 4,000 px. Measured before the fix: **137,288 px**. After it: **4,000 px**. The fault is older than the redesign, which only made it start a little earlier.

A second fault had the same origin. After you ticked or clicked a row, the table did not draw while that row had the focus, so scrolling further showed an empty table.

The other pages did not jump: 673 small wheel steps on 13 pages each moved as far as they should. On a short page one notch does reach the end. My Tools at 1366 × 768 has only 104 px to scroll.

## 2. How scrolling was fixed

- The table keeps the rows that stay on screen and only adds or removes rows at the edges, so a cell you are editing is not interrupted. A cell that scrolls out of sight is saved first.
- `overflow-anchor: none` on that one table stops Chrome's correction. No other scroll setting was added.
- One scroll area for each view. Two lists that scrolled inside another scrolling area no longer do: ledger mapping in Statement to Tally, and the number list under the Overview chart.
- Settings no longer grows while its switches load.

## 3. Search text

| Fault | Reason | Where |
| --- | --- | --- |
| The hint was cut off | The box shrank to 160 px beside the filter and buttons | Statement to Tally, 1024 px |
| Long text ran under the clear button | No room was kept for it | Statement to Tally: rows, ledgers |
| The hint was cut off on phones | It was too long | Search window (Ctrl K) |
| Red lines under names and codes | The browser's spelling check was on | All search fields |
| Three outlines around a field in use | A border, a gap and a halo | All text fields in both apps |

Fixed in the shared search field, so it applies to My Tools, Documents, Help, invoices, both reconciliations, ledger cleanup, TDS and the admin lists; and in the search window, the button that opens it, and both search fields in Statement to Tally. Typing, selecting, deleting, clearing and very long text were tested in the search window, My Tools, Documents, Invoices and both Statement to Tally fields. Before and after: `docs/design/polish/search-before.webp`, `search-after.webp`.

## 4. Small visual changes

- Statement to Tally: on narrower screens "Use party names" and "Undo" shrink to icons, so the search field keeps its width.
- The totals above the statement fit on one line from 1000 px.
- An opened number list on the Overview no longer stretches the card beside it.

## 5. Files changed

`statement-to-tally/js/app/app.js`, `statement-to-tally/css/app.css`, `statement-to-tally/index.html`, `packages/ui/src/forms.tsx`, `command.tsx`, `shell.tsx`, `charts.tsx`, `packages/design-tokens/src/product.css`, `apps/app/app/(workspace)/page.tsx`, `settings/page.tsx`, `DESIGN.md`; tests: `statement-to-tally/tests/test-ui.js`, `tests/e2e/ui.spec.ts`.

No calculation, parser, ledger rule or export was touched.

## 6. Tests

| Check | Result |
| --- | --- |
| Types, lint, format, production build | Passed |
| Unit tests | 358 of 358 |
| Browser tests, all together | 49 of 51. The two others passed when run again alone (see below) |
| Statement to Tally suites | All passed, except one speed limit during the busy run (see below) |
| Statement to Tally, guided sessions (upload, review, ledgers, bulk, rules, XML) | 233 of 233 checks |
| Wheel, trackpad-sized steps, touch, Windows scaling at 110, 125 and 150 % | Passed |
| Back, forward, "Load more", refresh | The place on the page is kept |
| Public website | Scrolls exactly, on 5 page and size combinations |
| Browser console | No errors on 13 pages at 1920 × 1080, 1440 × 900 and 1366 × 768 |

**What failed in the full run, and why.** Everything ran at the same time to save time, and the computer was overloaded.

- *Admin pages fit small screens*: a list took longer than 15 seconds to load.
- *The menu folds…*: the test gave the tool a file before the tool was ready. The test now waits the way the other tests do. What it expects is unchanged.
- *Rules on 3,000 rows*: 55 to 66 ms, limit 50 ms. With nothing else running it takes 25 to 37 ms, and the version before this round takes 28 to 30 ms.

The new scrolling tests fail on the old version of the tool, which shows that they catch the fault.

## 7. What is left

- Added later: the wheel turns that a browser test sends into Statement to Tally sometimes arrive late or not at all, about 1 in 100. This happens only with the tool in its frame, with or without its scrolling code, and not with real Windows wheel messages (331 of 331 arrived and moved 100 px each). So it is a limit of the test. That test now checks that the rows never move further than the wheel was turned; the exact step is checked in the tool's own tests.
- The admin overview is slow on this computer when it is busy. It is not part of this round.
- "Trackpad" means small wheel steps and touch events sent by the test. A real trackpad was not used.
- Tested in Chrome only. The correction that caused the jump also exists in Firefox, and the same setting switches it off there; Safari does not have it. Neither was tested.
