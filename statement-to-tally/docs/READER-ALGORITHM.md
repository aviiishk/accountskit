# The statement reader: algorithm

This is a language-neutral description of how the tool turns a bank statement (PDF text, OCR words, or a
spreadsheet grid) into transactions. It is written so the reader can be implemented again in another language
from this page alone. The code follows the same stages:

| Stage | What it decides | Code |
|---|---|---|
| A | Tokens: positioned pieces of text | `js/core/tokens.js`, `js/core/sheets.js` (grids) |
| B | What each token is; the day/month order, once per document | `js/core/tokens.js` |
| C | Lines, page furniture, the table region | `js/core/layout.js` |
| D | Columns from geometry; repairing cut numbers and dates | `js/core/layout.js` |
| E | The header (optional: names and hints only) | `js/core/layout.js` |
| F | Column roles from the balance equation | `js/core/solve.js` |
| G | Rows: anchors, bands, the narration joiner, validation | `js/core/solve.js` |
| H | Statement details: bank, account, holder, period | `js/core/meta.js` |
| I | Confidence, acceptance, saved profiles, Adjust reading | `js/core/solve.js`, `js/core/profiles.js`, `js/app/mapping.js` |
| J | The party name from each narration | `js/core/party.js` |
| — | Input files: what a file is, encodings, delimiters, several files, several accounts | `js/core/inputs.js`, `js/core/pdf-lines.js` |

**Principles.**

1. **The document's own evidence decides.** Column roles come from the arithmetic of the running balance, not
   from header words. Header words, saved profiles, bank word lists and party-name shapes are hints. When the
   evidence disagrees with a hint, the evidence wins.
2. **No bank is named in the reader's logic.** What is known about particular banks lives in data files under
   `data/` (header synonyms, IFSC prefixes, bank names, channel codes, party-name shapes, output conventions). The
   rules themselves are general.
3. **Wrong output is never silent.** A reading is accepted without a question only when every row satisfies
   the balance equation and validation finds nothing. Anything less goes to Review or to Adjust reading.
4. **Every choice is made once per document**, never per row: the day/month order, how wrapped narrations are
   joined, and which band strategy assigns lines to rows.

Coordinates: `x` grows to the right and `y` grows upwards (PDF convention). `h` is the text height. "A height"
as a unit means the larger of the two text heights involved.

---

## Input files

Before stage A, the file itself.

**What a file is** comes from its first bytes, never only its name:

| bytes | kind |
|---|---|
| `%PDF-` in the first 1 KB | PDF |
| `PK 03 04` | XLSX (a zip) |
| `D0 CF 11 E0 A1 B1 1A E1` | XLS (Excel 97–2003) |
| `<html`, `<table`, `<tr`… near the start, or a `<table` anywhere | an HTML table (many banks save one as `.xls`) |
| `<?xml` with an Excel 2003 workbook | Excel XML |
| `<ENVELOPE>`, `<TALLYMESSAGE` | a Tally export: not a statement |
| PNG, JPEG, GIF, WebP, TIFF signatures | a picture: not a statement |
| nothing | empty |
| control characters in more than 10% of the text | binary: not a statement |
| anything else | text: CSV, TSV, TXT (also a `.xls` holding tab-separated text) |

A file that is not a statement, or is damaged, is named in one plain sentence with one thing to do (`This PDF is
damaged or incomplete: download it again from net banking.`). Nothing half-read is shown.

**Text encodings.** A BOM decides (UTF-8, UTF-16 LE, UTF-16 BE). Without one, text where every other byte is zero
is UTF-16 (the zero's side gives the byte order); otherwise valid UTF-8 is UTF-8, and anything else is
Windows-1252 (what Excel on Windows saves as CSV), decoded by its own table so `€ – — ' ' " "` survive.

**Delimited text.** Records end at a newline outside quotes; fields end at the delimiter outside quotes; `""`
inside quotes is one `"`, and a quoted field may hold newlines. The delimiter is the one of `,` `;` tab `|` that
splits the most of the first 60 records into the same number of fields (an Excel `sep=;` first line says it
outright). The cells stay text, so stage B decides dates and amounts as for any other source.

**HTML tables.** Every table's rows, in document order, make one grid (the account details are often a table
above the transactions). A cell spanning columns is followed by empty cells; `<br>` is a line break inside the
cell; entities are decoded; scripts, styles and comments are left out.

**PDF pages turned round.** pdf.js gives each text item a direction. When most of a page's text runs one way by
whole quarter turns (a landscape table printed sideways on a portrait page, or a page printed upside down), the
page is turned back so that direction runs left to right, and text running any other way (a stamp across the
page) is left out. A page of ordinary text is read as it is. A page's `/Rotate` entry does not change the text
coordinates and needs nothing.

**Scanned pages in a text PDF.** Pages with no text among pages with text are scans whose rows are missing:
always when they sit between text pages, and at the start or the end only when the reading does not balance (a
blank last page is common). The reading names them, is never accepted silently, and offers OCR of every page.

**Several files of one account** (chosen or dropped together) are read one by one and joined:

- in date order, whatever order they were chosen in;
- a row of a later file that an earlier file already has (same date, amounts and balance; counted, so two
  identical rows stay two) is kept once, and the reading says how many;
- where one file's closing balance is not the next one's opening, a statement is missing: the rows stay, the
  first row after the gap does not match the balance, the warning names the two files, and the reading is not
  accepted silently;
- files of different accounts (by the last four digits of the account number) are refused in one sentence.

**Several accounts in one file.** The account number printed on each page (`A/c No`, `Account Number`) groups
consecutive pages (a page without one joins the page before). When there are two or more accounts, the whole
document does not balance, and each account's pages read on their own, the user chooses one account, or all of
them one after another. A workbook with one account per sheet works the same way.

## A. Tokens

A token is `{ text, x0, x1, y, h, page, src }`. It keeps its text exactly as printed. A cleaned copy is used
only for typing: Unicode minus signs and dashes become `-`, non-breaking and thin spaces become a space,
full-width digits become ASCII digits, and zero-width characters are removed.

Sources:

- **PDF text items** (`{x0, x1, y, h, str}`). An item that holds a whole row (`01/04/2026   UPI/…   500.00`)
  is split at runs of three or more spaces. Each part is placed in proportion to its share of the characters.
- **Fragmented text.** Some PDFs draw a word as several items (`01` `-` `04` `-` `26`), one item per glyph,
  pieces in any order, or each glyph twice (bold by overprinting). Words are rebuilt per line, left to right,
  measured in the page's *pitch* (the median width per character of its pieces):

  | gap to the piece before | meaning |
  |---|---|
  | ≤ 0.25 pitch (`TOUCH`) | the same word: joined |
  | ≤ about 1.6 pitch (`SPACE`) | a space: two words of a phrase, or two columns one space apart. Stage A cannot tell, so they stay two tokens and the columns (stage D) decide; inside one cell they are joined with a space |
  | ≥ about 2 pitch | a cell boundary |

  Overprints are dropped: a piece with the same text at about the same place, a piece whose text is what a
  longer piece holds at that place, and a piece that starts inside the word so far repeating its last
  characters (only the rest of it is added). With a proportional font the overlap is an estimate, so the
  nearest match within two characters counts; on a monospace page it must be exact.
- **Monospace text reports.** A page is monospace when, among 20 or more pieces, the middle 80% have a width
  per character (measured against the text height) within 3% of each other. Its tokens get a character column
  (`cc`). Their columns can be one space apart, so an item is also cut at a single space next to a date, time,
  amount or Dr/Cr word. Which narration words are columns only the rows can tell (stage C, character grid).
- **OCR words** (`{text, bbox}` in image pixels, `y` downwards). These are converted to PDF units with
  baseline = bottom of the box. Words on one line (baselines within a third of the height) are merged into
  phrases when the gap between them is small (about a third of the height). Numbers and dates always stay
  tokens of their own.
- **Spreadsheet grids** (rows of cells from XLSX, XLS or CSV). Cell `(row r, column c)` becomes a token at
  `x = c × 100`, `y = −r × 12` (cell width 100, row height 12), so the same geometry rules apply. A cell with
  line breaks becomes one token per line, stacked inside its row. A merged cell spans its columns and is
  flagged `merged`. A cell formatted as a date is converted from its serial number to a calendar day, never
  through a time-zone-aware date. A one-second slack applies: 46252.0000001 and 46251.9999999 are both
  18 Aug 2026. CSV cells stay text, so the day/month order is decided in stage B, not by the spreadsheet
  library.
- **Excel date serials in text.** A whole column of whole numbers between 20000 and 80000 is a date column
  when most steps between consecutive values (90% of them) are between 0 and 40 days in one direction. Then
  46113 = 2026-04-01. The column decides, never a single cell. A five-digit number with decimals
  (`12000.00`) is an amount.

## B. Typing

Every token gets a kind from its cleaned text alone, with no context:

| kind | examples |
|---|---|
| blank | `-`, `—`, empty, `*` |
| date | a whole date, with or without a time; parts `{a, b, y, fixed}` |
| time | `09:51:03 AM` |
| datePart | a date cut short (`01-NOV-`, `02/09/`) or a lone year `2026` |
| amount | a number with grouping, decimals, a sign or a Dr/Cr suffix → `{value, sign, dec}` |
| amountPart | a number cut short (`1,33,12,`, `212.`), or 1–2 digits (the wrapped end of a number) |
| int | digits only, up to 8 (a serial, a cheque number, an amount without decimals) |
| drcr | `Dr`, `Cr`, `D`, `C`, `Debit`, `Credit`, `+` |
| id | no spaces, 6+ characters including digits (UTR, IFSC, transaction id); 9+ bare digits |
| text | anything else |

**Dates.** A date with a named month (English, or the Hindi transliterations listed in the data) or in ISO
order has a known order (`fixed`). Otherwise the parts are kept as "first number, second number". Two-digit
years (`16-02-26`) take their century from the statement period, else from today, and never fall more than a
year after today (`01/01/98` is 1998; a two-digit year two years ahead is last century and rejected before
1990).

**Separators.** A token of three or more of `- _ . * = ~` only, or eight or more characters with no space of
which at least 80% are one of those, is a rule: blank, and never evidence for a column, a header or a row. A
rule may close a header or open a footer (stage C).

**Amounts.** Indian (`1,23,456.78`) or western (`123,456.78`) grouping, or no grouping. The grouping must be
consistent: the last group has three digits and the others two (Indian) or three (western). So `12,34` is not an
amount. The sign is −1 for a leading minus, brackets or a `Dr` suffix, +1 for a `Cr` suffix, and 0 when unknown.
`₹`, `Rs` and `INR` are ignored, before or after the figure, and a sign or bracket may come before them
(`-Rs. 632.63`). A foreign currency's code or symbol (`USD`, `EUR`, `$`, `€`, `£`, …) before or after the figure
is set aside too and kept: the amount is read as printed and never converted. When most of the table's amounts
carry the same code, or the details say `Currency : USD`, the statement's currency is that code and the review
shows it in place of ₹.

**Scripts.** For typing, the digits of the Indian scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil,
Telugu, Kannada, Malayalam) count as ASCII digits, and Hindi month names in Devanagari (`अप्रैल`, `फ़रवरी`, with or
without the nukta) as month names. The token keeps its text as printed, so a narration in any script stays as it
is; the party name (stage J) comes from its Latin parts.

**Joins on one line.** Before typing, neighbouring tokens that sit close on a line are joined when together
they form one value:

- an amount and its Dr/Cr suffix (`1,234.00` `Cr`);
- a time and its AM/PM;
- the pieces of a date (`16` `Mar` `2026`, `Mar 16, 2026`).

**Day/month order, decided once per document.** Take the date tokens of the date-heaviest column in reading
order and try both orders, day first and month first. An order wins when, under it, every date is valid and the
dates run one way (oldest first or newest first). Fixed dates count for both orders.

- If only one order fits, it is used.
- If both fit (every first and second number is ≤ 12), prefer the reading whose dates span less time. A
  statement covers days or weeks, so a reading spanning five times as long is unlikely.
- If that still does not decide, use day first and mark the document `ambiguous`. An ambiguous order is never
  accepted silently (see I); the user confirms it.

## C. Lines, furniture, table region

**Lines.** On each page, tokens whose baselines are within `max(1.5, 0.35·h)` form a line. Lines run top to
bottom, tokens left to right. A line is *transaction-looking* when it holds a whole date and a number. Tokens
are bucketed by `y`, so grouping stays linear for a 3,000-row statement.

**Page furniture.** Some lines lie outside the transactions of their page: above the first or below the last
transaction-looking line. Such a line is furniture when its text, with digits masked, comes back at about the
same height (within two line heights) on at least half the pages, and on at least two pages. Examples are
running headers, footers, `Page 1 of 7` and the bank's address. Repetition is the signal, so no footer word
list is needed.

- A line whose only changing digits are the page number still repeats.
- A date's digits are not a page number.
- Lines between transactions are never furniture.
- A row's last lines just below the last dated line belong to the table, not the page, when they are set as
  close as a row's own lines and closer than rows are to each other.

**Furniture at any height.** Several printed pages set on one PDF page, or a letterhead printed again in the
middle of a page, repeat the same block of lines wherever the printed page breaks. Four consecutive lines with no
transaction and no amount (separator rules count, three of them with text), whose text with its small numbers
masked comes back as the same four lines elsewhere in the document, are furniture. Further rules:

- a line counts when the block comes back twice among lines not yet furniture, or when, at its place in the
  block, another copy's line is already furniture (a mid-page letterhead matched by the top-of-page one);
- a line whose every other line in the block is furniture in every copy, and whose copies differ (a print date
  and time, a page number), is furniture too;
- at a block's edges, a line that comes back less often than the core and is set apart from it, or that hugs a
  row's line, or sits nearer the line outside the block than the block, is a row's narration line;
- a separator rule closes a header or opens a footer: lines past it belong to the table;
- a repeated header means the table continues below it; a lone repeated line (`BY CASH`) is no block.

A Dr/Cr word on a line with no amount is a header's `Debit` / `Credit`, not a row's mark. Lines that are only
a URL or a print date and time at the page's edges repeat like any other furniture.

**The character grid of a monospace report.** A text report's columns can be one space apart, so a narration
that fills its column runs into the next one as one phrase. On a monospace page a column boundary is a character
position where:

- the rows' lines keep starting a token (3 lines and 30% of them), and a header-like line above the rows starts
  a word there too, or most of those tokens are figures, dates or codes; or
- the last word of the rows' phrases sits there on half the rows, after different narrations, and a header
  word starts there, or its values are a few repeated words (a branch: `MG ROAD`, `CIVIL LINES`); or
- codes sit there, as tokens of their own or as the phrases' last word, on half the rows (70% numbers, codes
  or `-`); or
- the first word of the rows' phrases is a code ending one space before it, on half the rows, the codes all
  different (`S1234567 UPI/ACME`).

A row's token (and the header's) with a space just before such a position is cut there.

**Table region.** On each page, the table runs from the first to the last transaction-looking line that is not
furniture. If no line holds both a date and a number (a row's cells sit on different lines), lines with either
one count.

## D. Columns

**Interval components.** Sort the table's tokens by left edge. A new component starts wherever a token begins to
the right of every token so far. Right-aligned numbers share a right edge, and left-aligned dates and text share
a left edge, so the tokens of one column always overlap.

**Profiling.** Each column records a count of its token kinds and whether it is right-aligned. It is a *serial*
when its whole numbers go up (or down) by one in reading order for most steps. A column starting at 1 needs only
60% of steps, because a lost row or a page restart breaks a few.

**Reconciling overlaps.**

- Numbers or dates inside wide text (a digit-only line of a narration) are text.
- A stray label inside a numeric column (an `Opening Balance` caption) is dropped when the numbers have more
  support.
- Only the text lines that actually reach into a data column count against it. A long narration that overflows
  into the next column is one line, not the whole narration column.
- Overlapping neighbours are split at the middle of the overlap.

**User-drawn columns.** In Adjust reading the user may drag column boundaries. Those boundaries replace the
components, and a token belongs to the column that holds its middle.

**Token → column.** A token goes to the column it overlaps most. Otherwise it goes to the nearest column within
one text height.

**Flush-left text columns.** Text, code and number tokens that start at the same x on at least three
transaction lines (and 30% of them) form a column when they are anchored: at least 80% of the no-amount tokens
crossing that x also start where some transaction token starts. A cheque-number column between narration and
amounts is found this way. Text components that are only a phrase's continuation, on two lines or fewer, are
dropped.

**Narration spilling into a neighbour.** On an amount line, a text token placed in a data column one space after
a text-column token belongs to that text column. On a line with no amount, a text token that covers exactly one
whole text column belongs to it, and a token with no column after a text-column token continues it.

**Fragment repair.** A number or date cut by a wrap or a page break is joined with its fragment below, in the
same column:

- `1,33,12,212.3` + `6`: the fragment's right edge is aligned, and its line has no date or other number;
- `1,33,12,` + `212.36`, `01-NOV-` + `2026`, `02/09/` + `2026`.

This also works from the bottom of one page to the top of the next. The fragment must be the only number of its
column on its line. A lone upper piece above a full row moves down to the line that holds more of its row. After
repair, a line may become transaction-looking.

## E. Header

The header is optional. It gives names (labels) and hints, never roles.

**Finding it.** Starting from the first transaction line, look up to six lines above it, bottom-up, on the same
page. An opening-balance line in between is skipped. The main header line is the first *header-ish* line:

- it has no date and no amount;
- every token sits over at most one column (a title spans several). A merged spreadsheet cell may span
  columns: it labels each of them;
- at least two tokens sit over columns. Alternatively, words no list knows sit one over each of most columns.

**The header block.** Lines stacked directly above (within 1.5 heights, header-ish) join the block, up to four
lines in all. In a spreadsheet, a lone cell that matches no header word is a title, and the block ends there.
Lines below the main line join only if they are header-like parts: a header word, a lone `)`, or the rest of a
cut word (`n ID`). They must also be set closer than the table's tightest line pitch, with a wider gap after
them. The block is identified by the *signature* of its main line. A user may force a header line in Adjust
reading.

**Labels.** Each header token goes to the column it overlaps. A word just beside a column (within 1.5 heights,
nearer than any other column) also belongs to it: `Balance` is often printed left of right-aligned figures.
Stacked parts join top to bottom: with no space when the upper part ends in a letter and the lower part starts
with a lower-case letter (`Transactio` + `n ID`), otherwise with a space. A lone `)` or `.` is dropped.

**Hints.** A label maps to a hint (`date`, `valueDate`, `narration`, `ref`, `txnId`, `debit`, `credit`,
`amount`, `drcr`, `balance`, `serial`, `ignore`) from the synonym table in `data/`. The phrase whose words all
appear wins, with the most matched words first and then the fewest unmatched words. A word matches when it is
equal, when the header word starts with a listed word of four or more letters, or when a cut word (six or more
letters) starts a listed word. `amount` anywhere in the label is the fallback.

**Repeated headers.** The same block repeated on later pages (the same stacked lines around each copy of its
main line) is removed from the table.

## F. Roles

**Categories.** Each column is categorised by the majority (≥ 50%) of its tokens:

- `serial`;
- `date`: dates or date parts, or times whose dates sit on the line above or below;
- `drcr`;
- `num`: amounts, ints or amount parts;
- `text`: anything else.

**The balance equation.** A *scheme* names a balance column and the money columns, in one of four modes:

| mode | money columns | a row's signed change `s` |
|---|---|---|
| `dc` | debit D, credit C | `C − D` |
| `drcr` | amount A, Dr/Cr marker X | `±A` from X |
| `signed` | amount A with signs | `A` with its sign |
| `unsigned` | amount A without signs | `A`, sign unknown |

A fifth variant, `unsigned` with the balance's own direction: when at least 80% of balances carry `Cr`/`Dr`, the
amounts carry no sign and there is no Dr/Cr column, the balance's suffix is its sign (`Cr` positive, `Dr`
negative, an overdraft), and the balance equation decides each amount's direction.

Walk the lines that carry an amount. A balance may be printed half a line from its amount: then take the nearest
line within 1.5 heights on the same page that has a balance and no amount. Between consecutive balances
`b_prev` and `b`, accumulate `s`. The pair *passes* when `|b_prev + Σs − b| < 0.01`. For an unsigned amount
there must be exactly one amount, and `||b − b_prev| − |s|| < 0.01`. Evaluate in reading order and in reverse
order (newest first), and keep the better.

**Search.** Without hand-picked money roles, try every assignment of numeric columns to:

- `balance` and (`debit`, `credit`), in both orders;
- `balance` and (`amount`, `drcr`);
- `balance` and `amount`, signed or unsigned.

Prefer, in order:

1. More passing pairs.
2. A known sign (not `unsigned`).
3. More agreement with the header hints (+1 for each match, −0.5 for each contradicting money hint).
4. Fewer numeric columns left over.

So two columns labelled the wrong way round lose to the arithmetic, and the header only breaks ties.

The reading is *verified* when the best scheme passes at least one pair.

**No balance column (or nothing balances).** Roles then come from the header hints. Failing those, they come
from the values: two amount columns are read as debit then credit, marked *guessed*; one amount column is read
as amount, with a drcr column if there is one. Such a reading is *unverified*. Later (G), printed opening and
closing balances may confirm the totals, or show that a guessed debit/credit pair must be swapped.

**Hand-picked roles.** Roles from a profile or from Adjust reading win outright. If the user picked the money
columns but not the balance, the balance is still searched for among the other numeric columns.

**Other columns.**

- **Dates.** The column hinted `date` becomes the posting date. Otherwise, when two date columns have no
  header to name them, the posting date is the one the statement is sorted by. If both are sorted, it is the
  earlier one, because a value date is the same day or later. If nothing decides, the choice is a guess and
  goes to review. Other date columns become `valueDate`, and after that `ignore`.
- **Serials** become `serial`.
- **Narration.** The text column hinted `narration` becomes the narration. Without that hint, it is the text
  column with the most characters.
- **Other text columns** become `ref` or `txnId` when hinted, or `ref` when mostly ids or ints. The rest are
  `ignore`.
- **Leftover numbers** become `ref`, `txnId` or `serial` when hinted, or `ref` when they are whole numbers.
  The rest are `ignore`.

## G. Rows

**Line kinds** (given the roles):

| kind | rule |
|---|---|
| `hard` | the header line; a line that is only `Total`, `Closing Balance` and similar; a page-number or footer line with no balance |
| `opening` / `closing` | a labelled opening or closing balance line with a number and no date (or a dated opening line with a balance and no amount) |
| `total` | a `Total` line with amounts and no date (never a voucher) |
| `anchor` | a line with an amount in a money column: one transaction |
| `balanceOnly`, `datedBalance` | a balance with no amount, without or with a date |
| `free` | anything else: narration lines, reference lines, times |

**Regions.** A page's region runs over its table lines. It is extended up and down, by up to six lines, over
lines that hold only narration or ref text (or the date column's time or year pieces) and sit within 2.6
heights. This captures a centred or bottom-aligned row whose block reaches past the first or last anchor. A
balance line within 1.5 heights of an anchor that has no balance of its own *hugs* that anchor and joins its row
in every strategy.

**Band strategies.** Free lines between anchors are given to anchors by one of four strategies:

| strategy | a row is |
|---|---|
| `top` | the anchor and the free lines below it (the date at the top of the row) |
| `bottom` | the free lines above the anchor, and the anchor |
| `centred` | split a run at a clear row gap; otherwise keep the block as far below the anchor as it reaches above it |
| `gap` | split each run at a gap clearly wider than the others; tried only when most runs have one |

Runs cross page breaks: free lines at the top of a page may belong to the last anchor of the previous page.
Lines too far from any anchor are orphans. Strategies that give every line the same owner are scored once.
Spreadsheets use `top` only, because a sheet carries a long narration on to the rows below and has no page to
centre a row on. The user can choose another strategy in Adjust reading.

**A row.** Each row takes:

- the anchor's date (or one on its lines) and its value date;
- debit and credit according to the scheme. For signed figures, no minus is a deposit. An unsigned figure is
  decided by the change in balance;
- its balance, and its narration pieces in reading order;
- a reference at the end of the narration (`Chq: 000123`, `Ref: X`, `UTR: X`), which moves to `ref`.

An anchor without a date is a total when it has no balance, otherwise a lost row. A date that no row took is a
lost row too.

**The narration joiner (once per document).** A wrapped narration is joined *without* a space when the wrap cuts
words and *with* a space when it breaks between words. The decision is made once, for the whole document, from
all wraps between a letter or digit and a letter or digit. The evidence is tried in this order, and the first
decisive item wins:

1. **Fixed width.** Different texts are cut at exactly the same length (one less where a dropped space fell on
   the cut). With only three or four equal lengths, the line after a cut must also not be longer than the cut
   line. → no space.
2. **Spreadsheet cells.** Cell lengths are exact characters. Ask whether the next word would have fitted on the
   line. If it would have, the text was cut (no space). A short line whose next word would not have fitted is a
   word wrap (space). This vote decides when it differs by at least two.
3. **The document's own words.** A wrap whose halves form a word that appears elsewhere (`U` + `PI` where `UPI`
   is common) votes no space. A wrap where both halves are words of their own elsewhere (`HDFC` + `BANK`) votes
   space.
4. **Fit votes** as in item 2, for PDF text.
5. **Lines filled.** Text cut at a width fills its lines to the column's width; word-wrapped text leaves ragged,
   shorter lines. A tie: left-aligned pieces count as cut text, ragged or centred ones as word-wrapped.

With fewer than three wraps the decision is a guess and goes to review. An output convention in
`data/banks.json` (for example, joining one bank's narrations without spaces so they match ledgers already in
Tally) is applied after this decision and is reported as a convention.

**Choosing among strategies.** For each strategy, build rows, join narrations, and finalise. The value of a
reading is:

> balance score − 20 × lost rows − narration text left orphaned − rows with an empty narration

The highest value wins. When values are equal, narration quality decides, which is bank-agnostic. A row's
narration counts up when:

- its leading word is shared with other rows;
- it starts with a payment channel;
- a party can be named from it.

It counts down when:

- it starts with digits or a cut fragment;
- a channel code appears after a word (`…SHARMA NEFT/`) or glued onto one (`SHARMANEFT/`). That is the start
  of the next row.

**Subtotals and the grand total.** A line with no date whose withdrawal and deposit figures equal the sums of
the rows since the previous subtotal (or since its page began) is a page total; one equal to the sums of every row
so far is the grand total. Verified totals are no rows, and they are checksums for the rows they close. A line
labelled as a total (`Page Total`, data/words.json) whose figures match neither flags the rows in between
(`subtotal` issue: never silent). Without a label the arithmetic alone decides; the label is only a hint. A stray
dateless row (`Page No: 3` read as 3) is left out of the sums when that makes them match.

**Label rows.** Some reports print a short label on the dated line and the whole narration below it (`SWEEP` /
`SWEEP TRANSFER TO [#]`). The row owns the line its label echoes: the second line is longer and begins with the
label's first word, or holds the whole label. The reading with clearly more echoes (a third of the rows, and
three more than the other reading) keeps label and detail together, whatever the line spacing suggests. The two
are joined with a space.

**Opening and closing balances.** A first dated row that has only a balance (no withdrawal, no deposit) is the
opening balance, not a voucher. The opening balance comes from an opening line, or from a balance with no
amount before the first row. Otherwise it is worked back from the first row. It may also come from a statement
summary outside the table (`Opening Balance : 1,234.00`, or a label line with the numbers below). When one line
holds several labels, each takes the first amount to its right. A dash right before the digits is a minus
(`Opening Balance -632.63` is an overdraft). A summary opening that does not fit the first row is dropped. The
closing balance is found the same way at the end.

**Finalise and score.** Order the rows oldest first. Check each row: `opening + Σ changes = its balance`. The
score is `{ok, total, penalties}`. A row whose date could not be read never counts as matched. Lost rows add to
`total`.

**Verification without pairs.** A one- or two-row statement is verified when it has a printed opening balance
that every row agrees with. A statement without a balance column stays unverified. If its printed opening and
closing balances match the totals, the debit/credit assignment is confirmed. If they match only with debit and
credit swapped, and the pair was guessed, the statement is read again swapped.

**Validation.** Validation reports:

- serial numbers that are not consecutive within a page (either direction; a restart at 1 is allowed);
- dates out of order;
- anchors that no row took, and dates no row took (`lostDates`);
- a row without a date;
- a statement with a single unsigned amount column and no printed opening balance, where the first row's sign
  cannot be known (`firstSign`);
- a joiner guess;
- a guessed posting-date column, and guessed money columns.

## H. Statement details

These are read from the lines outside the table's rows, preamble first. The table's lines are never used for the
holder.

- **IFSC:** a labelled code (`IFSC`, `IFSC Code`): four letters, `0`, then six letters or digits.
- **Bank:** from the IFSC's first four letters (`data/banks.json` ifsc). Failing that, from a footer text that
  names the bank anywhere, or a bank-name pattern in the first 40 lines. Failing that, from an unlabelled IFSC in
  those lines. A statement that names no bank takes the bank saved with the matching profile (I).
- **Account number:** labelled (`Account No`, `A/c No`, `Acct Number`, …), or at the end of a title line
  (`Transactions List - NAME (INR) - 1234…`). Masked digits (`X`, `*`) are kept as printed.
- **Holder:** labelled (`Name :`, `Account Name :`, `Customer Name :`), cut at a following `:` field, or
  the name in such a title line. Failing those, the first name-looking line (an optional title, then only
  letters, spaces, `.` and `&`) that holds no statement words (`statement`, `account`, `bank`, `branch`,
  `address`, `date`, …) and is not a line of the table.
- **Period:** `Statement period 01/04/2026 to 30/04/2026`, `From … To …`, `for the period … - …`, read day
  first.

## I. Confidence, acceptance, profiles, Adjust reading

**Acceptance.**

| outcome | when |
|---|---|
| `silent` | verified, every row matches, no validation issue, and the day/month order not ambiguous (or chosen by the user) |
| `review` | verified with at least 90% of rows matching; or unverified but clean (the screen says "unverified") |
| `mapping` (Adjust reading) | no rows; under 90%; unverified with a validation issue; or an ambiguous day/month order |

The review screen shows the balance badge (`✓ Balanced: N of N rows match`, or the mismatch) and marks each
row's state. Adjust reading shows the lines as the reader sees them. There the user can:

- pick the header line, or draw column boundaries;
- set column types;
- choose the band strategy, the joiner and the day/month order;
- swap debit and credit.

Each change is read again at once, with the score shown.

**Profiles.** "Use this reading" saves the chosen options under a *fingerprint* of the layout:

- the normalised header text;
- each column's middle as a share of the table's width (three decimals);
- the number of columns;
- the bank found in stage H.

The next statement is read automatically first. If a saved profile matches its fingerprint (same header text and
column count, the same bank when both have one, column positions within 4% on average), that profile is read
too. The profile is kept unless the automatic reading is strictly better, compared in this order:

1. verified beats unverified;
2. a better acceptance;
3. a higher score;
4. at equal scores, more whole-looking narrations.

Profiles live in the browser (`localStorage`, key `stt.profiles.v1`). They can be exported and imported as JSON.
Built-in profiles come from `data/profiles/`. A profile is a hint like any other.

**Spreadsheets** go through exactly the same stages. When a workbook has several sheets, the sheet whose reading
is verified wins, then the one with the best acceptance, then the best score, then the most rows.

## J. Party extraction

`extractParty(narration)` returns one of:

- a special ledger (`Bank Charges`, `Cash`, `Interest Received`, …);
- a party name;
- nothing (the row goes to Suspense).

1. **Wrappers.** Prefixes some statements put before the real narration (`data/channels.json` wrappers) are
   removed, as are trailing dashes.
2. **Special ledgers** are checked first, as whole-token keywords in a fixed order: charges win over cash
   (`CASH DEP HOME BRN CHGS` is a charge). The segment that names the party is left out of this check, so
   `SELF HELP GROUP` stays a party. `Cash` and `SELF` inside a transfer to a named account are not cash.
3. **Segments.** The narration is split on `/`, `:` and `|`. It is also split on `-` or `*` when the narration
   uses that character after its first words. Leading channel words come off a segment
   (`TRFR FROM TULIKA` → `TULIKA`). Each segment gets a kind:

   | kind | meaning |
   |---|---|
   | `C` | channel words only (`NEFT`, `UPI`, `INFT`, …: `data/channels.json`) |
   | `R` | a reference: digits, an alphanumeric code with a digit, a date, an amount |
   | `I` | an IFSC |
   | `V` | a VPA (contains `@`) |
   | `M` | masked (`XXXX1234`, `****`) |
   | `B` | a bank name, whole or cut off (see below) |
   | `K` | remark words only (`SERVICE`, `REMUNERATION`, `SALARY`, …) |
   | `T` | text: a candidate name |
   | `''` | empty or two characters or fewer |

   A segment is a bank name (`B`) when it is one of the bank names or stop words in `data/banks.json`, whole
   or cut off. A cut-off name must be at least eight characters, contain a space and share the first word
   (`STATE BANK OF I`, `PUNJAB NATIONAL`, `Kotak Mahi`). A trailing `LTD`/`LIMITED` is ignored.
4. **The party segment.** The channel is the first channel word of the first segments. Internal-transfer
   channels (`INF`, `INFT`) put the remark first and the party last, so the party is the **last** remaining `T`
   segment. Payment rails (UPI, NEFT, RTGS, IMPS) name the party **first** once banks and codes are dropped, so
   the party is the first `T` segment. Under UPI, a VPA before any name means the payee has no name: Suspense.
   Before this, the narration is cut to start at its payment channel: `CHRG/IMPS/ref/date` is a charge, and
   `REV-UPI/NAME` names `NAME`.
5. **Shapes.** A narration's *shape* is the sequence of its segment kinds, with channel words kept as printed
   (`TRFR TO/T`). Shapes are tried in this order:
   1. the shapes the user has taught;
   2. the known shapes in `data/shapes.json` (`first`);
   3. the general segment reader (step 4);
   4. the later known shapes (`last`);
   5. a final general fallback: one text segment among codes and references, at least two segments, at least
      four letters, and no letter-digit mix.
6. **Cleaning.** Titles (`Mr`, `M/s`, `Shri`, …), codes at either end, and long numbers at either end are
   removed. A candidate that is a bank name, a remark, masked, contains `@` or has fewer than three letters is
   not a name.
7. **Title case.** This is on by default: ALL-CAPS names found by the general reader and the `title` shapes are
   written as `Name Name`, so exports match ledgers already created in Tally. Shapes marked `clean` keep the
   name as printed. It can be switched off.

**Learned shapes.** When the user names the party of a Suspense row, the tool records the shape of its narration
and which segment held the name. Other Suspense rows with the same shape are then named the same way. Learned
shapes live in `localStorage` (key `stt.shapes.v1`) and can be exported and imported (format `stt-shapes`).

---

**Rows the arithmetic cannot tell apart.** Two identical rows on one day (the same payment twice) and a
payment with its same-day reversal are separate rows and separate vouchers: the voucher id includes the
balance, and without a balance column the second of two identical rows gets its own id. The check against
what is already in Tally counts rows, so one voucher in Tally marks one row. A row with no amount is shown and
set to Skip (it makes no voucher). A statement without a balance column is read but stays *unverified*.

## Limits

- **OCR.** A scanned statement is only as good as its OCR. Misread digits break the balance equation, so
  such rows are flagged, never accepted silently. Even a reading that balances tells the user to check every
  row against the statement before export, because OCR can misread a reference or a name without breaking the
  arithmetic.
- **No balance column.** The arithmetic cannot check each row. Such readings are shown as *unverified*, and
  their printed opening and closing balances only check the totals.
- **Defeating layouts.** A layout that defeats every strategy reads below 100%, so it goes to review or to
  Adjust reading. The user fixes it there, and the saved profile reads the next statement of that layout
  automatically.
- **Word-wrap cuts.** A narration that is word-wrapped but also has words cut at the width (a word longer than
  the column) can be joined wrongly at those cuts.
- **Spreadsheets with narration above the date row** need the `bottom` or `centred` strategy chosen in Adjust
  reading, because sheets are read `top` by default.

## Testing

- `npm test` runs every stage's unit tests and the synthetic statements.
- It runs at least 300 fuzzed PDFs and 300 fuzzed spreadsheets, plus the seeds in
  `tests/fuzz/regressions.json`. A statement with a balance column must read 100% correctly. One that does not
  must be flagged (review or Adjust reading): a wrong reading may never be silent.
- It runs the real statements and their byte-identical XML goldens (both git-ignored), the committed synthetic
  golden `tests/golden-synthetic/icici-like.*`, the browser flows and a 60-page, 3,000-row performance check.
- The fuzzer varies the text layer as well as the layout: items split per glyph, at punctuation, per word or
  at random points, drawn out of order or twice; monospace text reports (Courier, one-space column gaps,
  dashed rules, page and grand totals); several logical pages per physical page with a repeated letterhead;
  a balance-only first row, two-digit years, Cr/Dr balances, label + detail rows and narrations spilling into
  the reference column.
- Seeds listed under `open` in `tests/fuzz/regressions.json` still fail and are not run by default; run one
  with `--seed`.
- `npm run fuzz -- --n 5000` runs a longer fuzz. Failures are written to `tests/fuzz/failures/`
  (git-ignored).
