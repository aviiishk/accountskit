# AccountsKit design

How AccountsKit looks, moves and speaks, for the website, the customer app and the admin app. Read this before changing a screen.

- **Values** live in one place: `packages/design-tokens/src/tokens.css`. Never write a colour, size, shadow or duration by hand.
- **Parts** live in `packages/ui`. Look there before building one.
- The [approved design system](AccountsKit-Complete-Design-System.md) explains the brand behind them. If it and this file disagree about a screen, this file is newer.

## Character

A careful accountant's desk: quiet, exact, white, with one blue. People come to finish work with other people's money, so clarity and speed come before effect.

- One blue, `#2563EB`, means "act here" or "you are here". It is not decoration.
- Headings are large and tight. Everything else stays small and calm. Size and space show importance, not boxes and colour.
- Figures line up: use the `tnum` class for every number that can be compared with another.
- Show the product and its working. No stock pictures, invented customers, invented figures or badges.
- An example with figures in it says that it is made up.

## Colour

| Token | Value | Use |
|---|---|---|
| `primary` / `primary-pressed` / `primary-light` | `#2563EB` / `#1D4ED8` / `#EFF6FF` | Actions, links, the chosen item, chart bars |
| `ink` / `body` / `muted` | `#0F172A` / `#1E293B` / `#64748B` | Headings and figures / text / help text |
| `hairline` | `#E2E8F0` | Borders |
| `canvas` / `surface` | `#FFFFFF` / `#F8FAFC` | Cards and pages / the area behind cards |
| `success`, `warning`, `destructive` | with `-deep` and `-pale` | State only, always with a word or an icon |

- `muted` text is allowed on `canvas` and `surface`. On `primary-light` it is too faint (4.37 to 1), so use `body` there.
- There is no dark theme for the platform. Tool 01 has its own.

## Type, shape, depth

- System fonts, so nothing loads and Windows, Mac and Android each look native. Sizes run from `caption` 12 to `hero` 72 px; the website uses `section` and `hero`, the apps stop at `xl`.
- Corners: `sm` 12 for fields and rows, `md` 16 for cards, `lg` 24 for dialogs and large panels, `full` for buttons.
- Depth: `shadow-card` for cards, `shadow-pop` for things that open, `shadow-modal` for dialogs and product pictures. Nothing else casts a shadow.
- Icons are Lucide, 1.75 stroke.

## Motion

Motion answers "what changed?" and "where did it come from?". If it answers neither, leave it out.

| Name | Token | Use |
|---|---|---|
| Press | `--motion-instant` 100 ms | Buttons going down |
| **Fast** | `--motion-fast` 150 ms | Hover, focus, anything leaving |
| **Standard** | `--motion-normal` 200 ms | Menus, popovers, the page fade |
| Panel | `--motion-moderate` 280 ms | Drawer, dialog, cards arriving |
| **Deliberate** | `--motion-slow` 360 ms | Chart bars, a refused form, a result that matters |

- **Entering** uses `--ease-ak` and moves 4 px (`--move-sm`) or 10 px (`--move-md`), from the side it belongs to. **Leaving** uses `--ease-out-ak`, is shorter, and does not travel.
- **Lists** start 40 ms apart (`--motion-stagger`), on first arrival only, and never tables.
- **Numbers never count up.** A figure on its way to 57,472.92 is a wrong figure. It arrives whole (`ak-number`).
- **Nothing waits for motion.** Clicks work at once, and pages are complete if scripts are slow, blocked or fail.
- **Less motion:** with `prefers-reduced-motion`, everything is simply there.

| Where | What moves it | Why |
|---|---|---|
| All three | CSS with the tokens above, `ak-*` classes | Cheapest, and works before scripts arrive |
| Apps | Motion, for two things: the marker in the menu and in segmented controls | They slide between elements, which CSS cannot do |
| Website | GSAP with ScrollTrigger, and Lenis for wheel scrolling with a mouse | Scroll storytelling. Loaded after the page can be read. Touch and keyboard scrolling stay native |

Do not add another animation library. Do not use GSAP or Lenis in the apps, or Motion on the website.

## Charts

`BarTrend` in `@accountskit/ui/charts`, drawn with Recharts.

- One series, one blue, thin bars, an axis that starts at zero. Never two scales in one chart.
- The title says what is counted. The number that matters is written above, large, with its change in words.
- Pointing at a bar gives the exact figure, and "Show the numbers" gives a table.
- Loading keeps the space. Empty says what will appear. If the chart fails, the table is still there.
- **Only real figures.** Statements stay in the customer's browser, so the platform has no revenue, cash-flow or profit figures, and no screen may pretend to.

## Layout

- **Apps:** menu at the left, a top bar with place, search (Ctrl K or ⌘K) and notifications, content up to 1280 px. Under 1024 px the menu becomes a drawer.
- **A page:** title and one line of help, main action at the right, then content. One blue button for each view.
- **Tables** become labelled cards under 768 px. Nothing scrolls sideways at 320 px.
- **Website:** 1088 px of content, one idea for each section, white and `surface` in turn. The blue band appears once, at the end.
- Things to press are at least 44 px high on a phone.

## Words

- Short and exact, in the words of an accountant in India: ledger, voucher, narration, Suspense.
- Say what happened and what to do next: "The email or password is not correct."
- Buttons are verbs: "Create a workspace", not "Submit".
- Say what does not work yet. Never promise.
- Customers never see internal codes.

## Before you finish

1. Run the browser tests. They check every page for WCAG 2.2 AA and for sideways scrolling at 320, 390, 768, 1024, 1280 and 1440 px.
2. Look at it. `npx playwright-cli open http://localhost:3001` opens a page to click through and photograph.
3. Try it with the keyboard only, and with less motion.

## Where the ideas came from

| Source | Taken | Left |
|---|---|---|
| [BoardUI](https://boardui.com) | Command palette and date range picker, adapted. Its table, filter and menu patterns | Paid parts, its colours, its dark theme |
| [EvilCharts](https://evilcharts.com) | The Recharts bar chart, adapted | ECharts version (a second, larger engine for no gain), glows, patterns |
| [Transitions.dev](https://transitions.dev) | Rules: grow from the origin, leave faster than you enter, number pop-in, stagger. Written here, not copied | Paid parts, effects that hide content |
| affectUI | The idea of a timeline grouped by day | Its code |
| Lottie, Three.js | Nothing | No screen here is clearer with them, and both are large |
