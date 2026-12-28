# AccountsKit design

How AccountsKit looks, moves and speaks, for the website, the customer app and the admin app. Read this before changing a screen.

- **Values** live in one place: `packages/design-tokens/src/tokens.css`. The two apps are denser than the website and set their own sizes and corners in `product.css` beside it. Never write a colour, size, shadow or duration by hand.
- **Parts** live in `packages/ui`. Look there before building one.
- The [approved design system](AccountsKit-Complete-Design-System.md) explains the brand behind them. If it and this file disagree about a screen, this file is newer.

## Character

A careful accountant's desk: quiet, exact, white, with one blue. People come to finish work with other people's money, so clarity and speed come before effect.

- One blue, `#2563EB`, means "act here" or "you are here". It is not decoration.
- Headings are large and tight. Everything else stays small and calm. Size and space show importance, not boxes and colour.
- Figures line up: use the `tnum` class for every number that can be compared with another.
- Show the product and its working. No stock pictures, invented customers, invented figures or badges.
- An example with figures in it says that it is made up.

### The working paper

What makes a screen look like AccountsKit is taken from the desk of an accountant, not from other software:

- **The ruled sheet.** `ak-paper` draws the faint blue lines of a ledger page. It carries the opening of a website page, a sign-in page, and the page for something that does not exist. Text and amounts on it stand on its lines.
- **The total.** A figure that closes a calculation has one line above and two below: `ak-total`. Use it for the answer of a page, and for nothing else.
- **Two sides.** Whatever is compared stands left and right with the difference between them, as in a reconciliation.
- **The answer first.** Each tool opens its result with the question it answers, for example why two balances differ, and then shows the entries behind it. No row of number cards.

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

- One typeface, **Anek Latin**, from `packages/design-tokens/fonts` (open licence beside it, one file of 48 KB, served by us). It is by the Indian foundry Ek Type, has figures of one width, and is narrow enough for tables. Statement to Tally uses it inside the app too. Sizes run from `caption` 12 px to `hero`, which grows with the screen up to 118 px. The website uses `section` and `hero`, the apps stop at `xl`.
- Corners: `sm` 8 for buttons, fields and rows, `md` 12 for panels, `lg` 16 for dialogs. `full` is for dots and faces of people, not for buttons or labels.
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
| Apps | `Marker` in `packages/ui`, for the menu and segmented controls | It slides between elements with the browser's own animations. An animation library did the same for 55 KB more on every page |
| Website home page, from 1024 px | GSAP with ScrollTrigger, and Lenis for wheel scrolling with a mouse | Scroll storytelling. Loaded after the page can be read. Touch and keyboard scrolling stay native |
| Website home page, smaller screens | The browser: an observer for parts that rise, a CSS scroll timeline for pictures that settle | Phones do not download GSAP or Lenis |

Do not add another animation library. Do not use GSAP or Lenis in the apps, or on a website page that does not tell a story by scrolling.

## Weight

A page downloads what it shows, when it shows it.

- Heavy parts have their own file behind `lazy()`: the chart engine, the calendar, the command palette. Inside `Late`, so that the page survives if the file does not arrive.
- A chart loads when it comes near the screen and has something to draw. Its number and its table are there before.
- What opens on a click starts loading when it is pointed at or reached with the keyboard.
- Anything a page takes from `@accountskit/contracts` must not pull in the schemas.
- Code that all pages of a tool need, such as its calculation, is loaded by the layout around them. Otherwise each page brings its own copy.
- The browser tests hold the limits: under 200 KB of script for an app page before its chart, under 185 KB for a website page.

## Charts

`BarTrend` in `@accountskit/ui/charts`, drawn with Recharts.

- One series, one blue, thin bars, an axis that starts at zero. Never two scales in one chart.
- The title says what is counted. The number that matters is written above, large, with its change in words.
- The engine is about 120 KB, more than the rest of our own code. It is fetched last and only for people who reach the chart.
- Pointing at a bar gives the exact figure, and "Show the numbers" gives a table.
- Loading keeps the space. Empty says what will appear. If the chart fails, the table is still there.
- **Only real figures.** Statements stay in the customer's browser, so the platform has no revenue, cash-flow or profit figures, and no screen may pretend to.

## Layout

- **Apps:** menu at the left with the open company as its title, because it decides whose books are changed, and the workspace above it, a 56 px bar with the path to this page, search (Ctrl K or ⌘K), notifications and the account. Content uses the width of the window up to 1680 px. The menu folds to icons, and under 1024 px it becomes a drawer.
- **A page:** title and one line of help, main action at the right, then content. One blue button for each view. Do not cap a page again inside the frame. Give a text its own `max-w` instead.
- **One thing scrolls.** A page scrolls as a whole, and the head of a long table stays under the bar. A workbench such as Statement to Tally fills the window (`data-fill` on its outer element) and scrolls its table. Never put a scrolling box inside a scrolling page. A table that draws only the rows in view needs `overflow-anchor: none`, or the browser moves the page after each redraw.
- **Settings** are `Rows` and `Row`: what it is at the left, the control at the right. **Starting a piece of work** is `StartPage`: the form, with what you need and what you get beside it.
- **Status:** a badge is for what needs attention or differs from row to row. Ordinary data, such as a ledger or a voucher type, is plain text.
- **Tables** become labelled cards under 768 px. Nothing scrolls sideways at 320 px. Long text, such as a reason, goes under the item it explains and not in a column of its own. Nor does a date or a currency that belongs to another column: at 768 px a table has room for about five.
- **Forms** are sent with a `Button` of type submit. It waits until the page is ready, so nothing typed is lost.
- **Files** can be dropped anywhere on a page that takes them. On every other page a dropped file does nothing.
- **Overview** begins with the work that waits, by company and tool. Counts come after it.
- **Search** in a list uses `useSearch` and `useSettled` from `packages/ui/src/search.ts`: one request when typing stops, and what is looked for stands in the address (`?q=`). Ctrl K offers the same words to each list that can be searched.
- **My Tools** is a page of cards in four groups. The whole card opens the tool. One badge says its state, open work stands beside the button, and what only an owner or admin may change is in the card's menu.
- **Admin** is built from the same parts on a menu in ink, so nobody confuses it with the customer app. It says first whether anything needs attention. Records are written in words, with the code in the details. It shows what the platform records about itself, never the contents of customer files.
- **Website:** 1360 px of content, so that a demonstration can be as large as the thing it shows. Each tool page has its own demonstration, drawn from the tool, and a picture of the real screen.
- Things to press are at least 44 px high on a phone.

## Signing in

Every page before the app uses `AuthLayout` from `packages/ui/src/auth.tsx`. Do not draw another frame.

- **Sign-in, its code step and sign-up** have a panel beside the form from 1024 px. The panel says one thing and draws it: the statement that adds up, the phone with the code, the audit log. Its text stands on the rules of the sheet, so keep the line height at `--rule`.
- **Everything reached from a link**, and every refusal, is one card on the ruled sheet. On a phone the card is the page.
- **The customer app is blue, the staff app is ink and grey.** Nothing else differs.
- A result replaces the form and takes the focus: `<AuthHeader arrives>`. It says what happened, then what to do.
- A page may say "your session has ended" only when the server refused the session. It never says whether an address has an account.
- Recovery codes are shown once, with Copy and Download. Whoever loses them makes a new list in Settings, and the old one stops working.
- `CodeInput` is one real field under six drawn boxes. Keep it one field: pasting, filling in by the phone and screen readers depend on it.

## When something goes wrong

All three apps take their words from `packages/ui/src/failures.ts` and their parts from `problem.tsx`. Do not write another error page.

- It says what happened, whether anything was lost, and what to do. There is always a way on: try again, go back, or sign in.
- An unknown address answers 404 and says so. It is never redirected in silence.
- Only reading is repeated by itself. Something that saves is repeated by the person, after looking whether it arrived.
- A field that is wrong says so below itself, and stops saying so when it is put right. What was typed stays.
- People see a request ID, never a stack, a database message or somebody else's data.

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
