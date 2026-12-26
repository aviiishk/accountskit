import { repairGstin, stateCode } from './gst.ts';
import type { InvoiceData, InvoiceLine } from './invoice.ts';
import { parseMinor, percentOf, sumMinor, timesPrice, toScaled } from './money.ts';

/** A word as it stands on the page, from the left and the top, in the page's own unit. `c` is 0 to 1: how sure OCR is. */
export interface Word {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
  c: number;
  /** Left and top on the page as it looks, when the words were read from a straightened copy. */
  at?: [number, number];
}
export interface PageText {
  width: number;
  height: number;
  scanned: boolean;
  words: Word[];
}
export interface FieldReading {
  /** 0 to 1. Below `SURE`, a person has to compare the field with the document. */
  confidence: number;
  page: number;
  /** Left, top, width and height as parts of the page. */
  box: [number, number, number, number];
}
export interface Reading {
  data: InvoiceData;
  fields: Partial<Record<ReadField, FieldReading>>;
}
export const SURE = 0.8;
/** The fields a person can be asked to compare. All lines count as one. */
export const READ_FIELDS = [
  'supplierName',
  'supplierGstin',
  'buyerGstin',
  'invoiceNumber',
  'invoiceDate',
  'dueDate',
  'placeOfSupply',
  'currency',
  'lines',
  'taxable',
  'cgst',
  'sgst',
  'igst',
  'cess',
  'roundOff',
  'total',
] as const;
export type ReadField = (typeof READ_FIELDS)[number];
/** What must be compared before approval: everything found with doubt. */
export const doubtful = (r: Reading): ReadField[] =>
  READ_FIELDS.filter((f) => (r.fields[f]?.confidence ?? 1) < SURE);

// ---------- rows and cells

/** Words that stand close together: "Invoice No." or "1,180.00". */
interface Cell extends Word {
  page: number;
}
interface Row {
  page: number;
  y: number;
  h: number;
  cells: Cell[];
  text: string;
}
const join = (words: Word[], page: number): Cell => {
  const least = (f: (w: Word) => number) => Math.min(...words.map(f));
  const [x, y] = [least((v) => v.x), least((v) => v.y)];
  return {
    t: words.map((v) => v.t).join(' '),
    x,
    y,
    w: -least((v) => -v.x - v.w) - x,
    h: -least((v) => -v.y - v.h) - y,
    c: least((v) => v.c),
    at: [least((v) => v.at?.[0] ?? v.x), least((v) => v.at?.[1] ?? v.y)],
    page,
  };
};
function toRows(page: PageText, index: number): Row[] {
  const middle = (w: Word) => w.y + w.h / 2;
  const groups: Word[][] = [];
  for (const w of [...page.words].filter((w) => w.t.trim()).sort((a, b) => middle(a) - middle(b))) {
    const last = groups.at(-1);
    const m = last && last.reduce((a, b) => a + middle(b), 0) / last.length;
    if (last && Math.abs(middle(w) - m!) < 0.5 * Math.min(w.h, Math.max(...last.map((v) => v.h))))
      last.push(w);
    else groups.push([w]);
  }
  return groups.map((words) => {
    words.sort((a, b) => a.x - b.x);
    const cells: Word[][] = [];
    for (const w of words) {
      const last = cells.at(-1)?.at(-1);
      // A wide gap or a colon after a label starts a new cell.
      if (last && w.x - (last.x + last.w) < 0.9 * Math.min(w.h, last.h) && !/:$/.test(last.t))
        cells.at(-1)!.push(w);
      else cells.push([w]);
    }
    const all = join(words, index);
    return { page: index, y: all.y, h: all.h, cells: cells.map((c) => join(c, index)), text: all.t };
  });
}

// ---------- values

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Day before month, as India writes it. Null when it is not a real date. */
export function readDate(text: string): string | null {
  const iso = (y: number, m: number, d: number) => {
    const year = y < 100 ? 2000 + y : y;
    const date = new Date(Date.UTC(year, m - 1, d));
    return year > 1999 && year < 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
      ? date.toISOString().slice(0, 10)
      : null;
  };
  const month = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
  let m = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = /\b(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(\d{4}|\d{2})\b/.exec(text);
  if (m) return iso(+m[3]!, +m[2]!, +m[1]!);
  m = /\b(\d{1,2})(?:st|nd|rd|th)?[-\s/.,]*([a-z]{3,9})[-\s/.,']*(\d{4}|\d{2})\b/i.exec(text);
  if (m && month(m[2]!)) return iso(+m[3]!, month(m[2]!), +m[1]!);
  m = /\b([a-z]{3,9})[-\s.]*(\d{1,2})(?:st|nd|rd|th)?[\s,]+(\d{4})\b/i.exec(text);
  if (m && month(m[1]!)) return iso(+m[3]!, month(m[1]!), +m[2]!);
  return null;
}
/** One amount and nothing else: "₹ 1,180.00", "Rs. 1180/-", "(20.00)". */
function readAmount(text: string): number | null {
  const m =
    /^(-)?\s*(?:₹|rs\.?|inr|\$|€|£|usd|eur)?\s*([-(])?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*\)?\s*(?:\/-)?$/i.exec(
      text.trim(),
    );
  if (!m) return null;
  const n = parseMinor(m[3]!);
  return n === null ? null : m[1] || m[2] ? -n : n;
}
/** The last amount in a text, with paise unless nothing in the text has them. Percentages do not count. */
function lastAmount(text: string): number | null {
  const found = [
    ...text.matchAll(
      /([-(]\s*)?(?:₹|rs\.?|inr)?\s*([-(])?(\d[\d,]*(?:\.\d{1,3})?)(?![\d.]*\s*%)(?=[\s)/-]|$)/gi,
    ),
  ].filter((m) => !/[\w.]$/.test(text.slice(0, m.index)));
  const exact = found.filter((m) => /\.\d\d$/.test(m[3]!));
  const m = (exact.length ? exact : found).at(-1);
  const n = m && parseMinor(m[3]!);
  return n === undefined || n === null ? null : m![1] || m![2] ? -n : n;
}

/** Every run of whole words with 15 letters and digits, or 16: a scan can put a space or a stray mark in a GSTIN. */
function gstinLike(text: string): string[] {
  const words = text
    .toUpperCase()
    .split(/[^0-9A-Z]+/)
    .filter(Boolean);
  return words.flatMap((_, i) => {
    let run = '';
    for (let n = i; n < words.length && run.length < 15; n++) run += words[n];
    return run.length === 15 || run.length === 16 ? [run] : [];
  });
}

// ---------- labels

const NUMBER_LABEL =
  /\b(?:tax\s*)?(?:invoice|inv|bill|document|voucher)\s*\.?\s*(?:no|num|number|#|id)\b\s*\.?|\binvoice\s*#/i;
const DATE_LABEL =
  /\b(?:invoice|inv|bill|document|issue)\s*\.?\s*(?:date|dt)\b\.?|\bdate\s+of\s+(?:issue|invoice)\b|\bdated?\b/i;
const DUE_LABEL = /\b(?:due\s*(?:date|on|by)|payment\s*due|pay\s*by)\b/i;
const OTHER_DATE =
  /\b(?:order|p\.?o\.?|challan|delivery|dispatch|despatch|ack|due|supply|e-?way|lr|validity|period)\b/i;
const PLACE_LABEL = /\bplace\s*of\s*supply\b/i;
const BUYER =
  /\b(?:bill(?:ed)?\s*to|buyer|customer|consignee|ship(?:ped)?\s*to|recipient|sold\s*to|invoice\s*to|client|receiver)\b/i;
const SELLER = /\b(?:sold\s*by|supplier|seller|vendor|billed?\s*(?:from|by)|issued\s*by)\b/i;
const TITLE =
  /^(?:\W|tax|gst|invoice|retail|original|duplicate|triplicate|for|recipient|copy|bill|of|supply|cash|credit|memo|proforma|page|\d+|under|section|rule|e-?invoice|transporter|supplier|buyer)+$/i;
const NOT_A_NAME =
  /gstin?|\bpan\b|\bcin\b|phone|\bmob|email|@|www\.|\btel\b|\bpin\b|\bstate\b|invoice|\bdate\b|\d{6}/i;

const TOTALS: [Exclude<ReadField, 'lines'>, RegExp][] = [
  ['cgst', /\bc\.?\s?gst\b|\bcentral\s+(?:gst|tax)\b/i],
  ['sgst', /\bs\.?\s?gst\b|\but\s?gst\b|\bstate\s+(?:gst|tax)\b/i],
  ['igst', /\bi\.?\s?gst\b|\bintegrated\s+(?:gst|tax)\b/i],
  ['cess', /\bcess\b/i],
  ['roundOff', /\bround(?:ed|ing)?\s*-?\s*(?:off)?\b/i],
  [
    'taxable',
    /\btaxable\s*(?:amount|amt|value)?\b|\bsub\s*-?\s*total\b|\btotal\s+before\s+tax\b|\bamount\s+before\s+tax\b/i,
  ],
  [
    'total',
    /\bgrand\s*total\b|\b(?:invoice|bill|net)\s*(?:total|amount|value)\b|\btotal\s*(?:invoice\s*)?(?:amount|value|payable|due)\b|\b(?:amount|net|balance)\s*(?:payable|due)\b|^\W*total\b/i,
  ],
];
const IN_WORDS = /\bin\s+words\b|\brupees\b|\btotal\s+(?:tax|gst|qty|quantity|items)\b|\btax\s+amount\b/i;

// ---------- the table of lines

type Column =
  | 'index'
  | 'description'
  | 'hsn'
  | 'quantity'
  | 'unit'
  | 'price'
  | 'discount'
  | 'taxable'
  | 'rate'
  | 'half'
  | 'tax'
  | 'amount';
const COLUMNS: [Column, RegExp][] = [
  ['index', /^(?:s\.?\s?(?:no|n|l)\b|sl\b|sr\b|#|no\.?$)/i],
  ['hsn', /\bhsn\b|\bsac\b/i],
  [
    'description',
    /\bdescription\b|\bparticulars?\b|\bitems?\b|\bproducts?\b|\bservices?\b|\bgoods\b|\bdetails\b/i,
  ],
  ['quantity', /\bqty\b|\bquantity\b|\bnos\b|\bhours\b/i],
  ['half', /\b[cs]\.?gst\b.*(?:%|\brate\b)/i],
  ['rate', /\b(?:i?gst|tax)\b.*(?:%|\brate\b)|(?:%|\brate\b).*\bgst\b|^gst$/i],
  ['tax', /\b(?:[csi]|ut)?gst\b|^tax\b|\btax\s*(?:amount|amt)\b/i],
  ['taxable', /\btaxable\b/i],
  ['discount', /\bdisc(?:ount)?\b/i],
  ['price', /\brate\b|\bprice\b|\bunit\s*(?:cost|price|rate)\b|\bmrp\b/i],
  ['unit', /^(?:unit|uom|per)\b/i],
  ['amount', /\bamount\b|\bamt\b|\bvalue\b|\btotal\b/i],
];
interface Head {
  column: Column;
  x: number;
  end: number;
}
function readHead(row: Row, next: Row | undefined): { heads: Head[]; rows: number } | null {
  const named = (cells: Cell[]): Head[] =>
    cells.flatMap((c) => {
      const column = COLUMNS.find(([, r]) => r.test(c.t))?.[0];
      return column ? [{ column, x: c.x, end: c.x + c.w }] : [];
    });
  const good = (h: Head[]) =>
    h.some((c) => c.column === 'description') &&
    h.some((c) => c.column === 'amount' || c.column === 'taxable') &&
    h.length >= 2;
  // A heading of two lines, such as "Taxable" over "Value", is read as one.
  if (next && next.page === row.page && next.y - row.y < 2.2 * row.h && !/\d{2}/.test(next.text)) {
    const cells = [...row.cells];
    let used = false;
    for (const c of next.cells) {
      const over = cells.findIndex((o) => o.x < c.x + c.w && c.x < o.x + o.w);
      if (over >= 0) {
        cells[over] = join([cells[over]!, c], row.page);
        used = true;
      } else cells.push(c);
    }
    const heads = named(cells);
    if (used && good(heads) && heads.length >= named(row.cells).length)
      return { heads: heads.sort((a, b) => a.x - b.x), rows: 2 };
  }
  const heads = named(row.cells);
  return good(heads) ? { heads, rows: 1 } : null;
}
/** The column that a cell stands under: most overlap, otherwise the nearest one. */
function under(cell: Cell, heads: Head[]): Column {
  const distance = (h: Head) =>
    Math.max(h.x, cell.x) < Math.min(h.end, cell.x + cell.w)
      ? -(Math.min(h.end, cell.x + cell.w) - Math.max(h.x, cell.x))
      : Math.min(Math.abs(h.x - cell.x - cell.w), Math.abs(cell.x - h.end));
  return heads.reduce((a, b) => (distance(b) < distance(a) ? b : a)).column;
}
interface RawLine {
  cells: Partial<Record<Column, Cell[]>>;
  all: Cell[];
}
const cellText = (l: RawLine, c: Column) =>
  (l.cells[c] ?? [])
    .map((v) => v.t)
    .join(' ')
    .trim();

function readTable(rows: Row[]): { lines: RawLine[]; end: number } {
  const lines: RawLine[] = [];
  let heads: Head[] | null = null;
  let end = 0;
  let closed = false;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const head = readHead(row, rows[i + 1]);
    if (head && (!closed || lines.length === 0 || row.page > (rows[end]?.page ?? 0))) {
      heads = head.heads;
      i += head.rows - 1;
      closed = false;
      end = i;
      continue;
    }
    if (!heads || closed) continue;
    const first = row.cells.map((c) => c.t).join(' ');
    const line: RawLine = { cells: {}, all: row.cells };
    for (const c of row.cells) {
      // "2 Nos" or "998314 5" can stand so close that they form one cell; their words go to their own columns.
      const column = under(c, heads);
      (line.cells[column] ??= []).push(c);
    }
    const money = readAmount(cellText(line, 'taxable')) ?? readAmount(cellText(line, 'amount'));
    const isTotal =
      IN_WORDS.test(first) ||
      /^\W*(?:sub|grand)?\s*-?\s*total\b/i.test(first) ||
      (TOTALS.some(([, r]) => r.test(first)) &&
        !/^\d/.test(cellText(line, 'quantity')) &&
        !cellText(line, 'hsn'));
    if (isTotal) {
      if (lines.length) closed = true;
      continue;
    }
    // Without a heading on the new page, only a row with everything the last lines had goes on with the table.
    const over = lines.length > 0 && row.page > rows[end]!.page;
    const complete = (['description', 'quantity', 'price'] as const).every(
      (c) =>
        !heads!.some((h) => h.column === c) ||
        (c === 'description' ? /\p{L}/u : /^\d/).test(cellText(line, c)),
    );
    if (over && (money === null || !complete)) continue;
    if (money !== null && (cellText(line, 'description') || cellText(line, 'quantity'))) {
      lines.push(line);
      end = i;
    } else if (
      lines.length &&
      cellText(line, 'description') &&
      row.page === rows[end]!.page &&
      row.y - rows[end]!.y < 3 * row.h
    ) {
      const last = lines.at(-1)!;
      (last.cells.description ??= []).push(...line.cells.description!);
      last.all = [...last.all, ...line.cells.description!];
      end = i;
    }
  }
  return { lines, end };
}

// ---------- everything together

/**
 * Finds the fields of a purchase invoice from the words on its pages. It never guesses in silence: whatever was found
 * in a weak way, or does not agree with the other amounts, gets a confidence below `SURE`.
 */
export function readInvoice(pages: PageText[], context: { companyGstin?: string | null } = {}): Reading {
  const rows = pages.flatMap(toRows);
  const fields: Reading['fields'] = {};
  const data: InvoiceData = {
    supplierName: '',
    supplierGstin: null,
    buyerGstin: null,
    invoiceNumber: '',
    invoiceDate: null,
    dueDate: null,
    placeOfSupply: null,
    currency: 'INR',
    lines: [],
    taxable: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    cess: 0,
    roundOff: 0,
    total: 0,
    supplierLedger: null,
    purchaseLedger: null,
    note: null,
  };
  const mark = (field: ReadField, cells: Cell[], method: number) => {
    const all = join(cells, cells[0]!.page);
    const page = pages[all.page]!;
    fields[field] = {
      confidence: Math.round(Math.min(...cells.map((c) => c.c)) * method * 100) / 100,
      page: all.page,
      box: [all.at![0] / page.width, all.at![1] / page.height, all.w / page.width, all.h / page.height],
    };
  };

  /** What stands behind a label: in the same cell, in the next cell, or right under it. */
  const behind = <T>(label: RegExp, read: (text: string) => T | null, skip?: RegExp) => {
    for (const strict of [true, false])
      for (const [r, row] of rows.entries())
        for (const [i, cell] of row.cells.entries()) {
          const m = label.exec(cell.t);
          if (!m || (skip && skip.test(cell.t.slice(0, m.index + m[0].length)))) continue;
          if (skip && i && skip.test(row.cells[i - 1]!.t) && !label.test(row.cells[i - 1]!.t)) continue;
          const same = cell.t.slice(m.index + m[0].length).replace(/^[\s:.#-]+/, '');
          if (same) {
            const v = read(same);
            if (v !== null) return { v, cells: [cell], method: 1 };
          }
          const after = row.cells.slice(i + 1).filter((c) => !/^[:\s-]+$/.test(c.t))[0];
          if (strict && after && after.x - cell.x - cell.w < pages[row.page]!.width * 0.3) {
            const v = read(after.t.replace(/^[:\s]+/, ''));
            if (v !== null) return { v, cells: [after], method: 1 };
          }
          if (strict) continue;
          for (const below of rows.slice(r + 1, r + 3)) {
            if (below.page !== row.page || below.y - row.y > 3.5 * cell.h) break;
            const c = below.cells.find((c) => c.x < cell.x + cell.w && cell.x < c.x + c.w);
            const v = c ? read(c.t) : null;
            if (v !== null) return { v, cells: [c!], method: 0.95 };
          }
        }
    return null;
  };

  // ---- number, dates, place
  const number = behind(NUMBER_LABEL, (t) => {
    // OCR takes an S for a dollar sign; such a word is never sure, so a person sees it.
    const m = /^[A-Za-z0-9][A-Za-z0-9/\-_.]*(?:\s?[/-]\s?[A-Za-z0-9]+)*/.exec(t.replace(/^[$§]/, 'S'));
    const v = m?.[0].replace(/\s/g, '').replace(/[.\-/]+$/, '');
    return v && /\d/.test(v) && v.length <= 40 ? v : null;
  });
  if (number) {
    data.invoiceNumber = number.v;
    mark('invoiceNumber', number.cells, number.method);
  }
  const date = behind(DATE_LABEL, readDate, OTHER_DATE);
  if (date) {
    data.invoiceDate = date.v;
    mark('invoiceDate', date.cells, date.method);
  } else {
    // No label: the first date on the page, for a person to compare.
    const c = rows.flatMap((r) => r.cells).find((c) => readDate(c.t));
    if (c) {
      data.invoiceDate = readDate(c.t);
      mark('invoiceDate', [c], 0.5);
    }
  }
  const due = behind(DUE_LABEL, readDate);
  if (due) {
    data.dueDate = due.v;
    mark('dueDate', due.cells, due.method);
  }
  const place = behind(PLACE_LABEL, stateCode);
  if (place) {
    data.placeOfSupply = place.v;
    mark('placeOfSupply', place.cells, place.method);
  }

  // ---- who sells and who buys
  /** The nearest heading above, in the same part of the page, tells whose block this is. */
  const side = (cell: Cell): 'buyer' | 'seller' | null => {
    let best: { y: number; side: 'buyer' | 'seller' } | null = null;
    const width = pages[cell.page]!.width;
    for (const row of rows) {
      if (row.page !== cell.page || row.y > cell.y + cell.h / 2) continue;
      for (const c of row.cells) {
        const s = BUYER.test(c.t) ? 'buyer' : SELLER.test(c.t) ? 'seller' : null;
        if (!s || TITLE.test(c.t) || Math.abs(c.x - cell.x) > width * 0.22) continue;
        if (!best || c.y >= best.y) best = { y: c.y, side: s };
      }
    }
    return best && cell.y - best.y < pages[cell.page]!.height * 0.22 ? best.side : null;
  };
  const gstins: { v: string; cell: Cell; exact: boolean }[] = [];
  for (const row of rows)
    for (const cell of row.cells)
      for (const text of gstinLike(cell.t)) {
        const v = repairGstin(text);
        if (v && !gstins.some((g) => g.v === v)) gstins.push({ v, cell, exact: text === v });
      }
  const own = context.companyGstin ?? null;
  const buyer = gstins.find((g) => g.v === own) ?? gstins.find((g) => side(g.cell) === 'buyer');
  const seller =
    gstins.find((g) => g !== buyer && side(g.cell) === 'seller') ??
    gstins.find((g) => g !== buyer && side(g.cell) !== 'buyer');
  if (seller) {
    data.supplierGstin = seller.v;
    const clear = side(seller.cell) === 'seller' || buyer || gstins.length === 1;
    mark('supplierGstin', [seller.cell], clear ? (seller.exact ? 1 : 0.75) : 0.7);
    // The check digit proves the reading, whatever OCR thought of single characters.
    if (seller.exact && clear)
      fields.supplierGstin!.confidence = Math.max(fields.supplierGstin!.confidence, 0.9);
  }
  if (buyer) {
    data.buyerGstin = buyer.v;
    mark('buyerGstin', [buyer.cell], buyer.exact ? 1 : 0.75);
    if (buyer.exact) fields.buyerGstin!.confidence = Math.max(fields.buyerGstin!.confidence, 0.9);
  }

  const clean = (t: string) =>
    t
      .replace(/^(?:m\/s\.?|messrs\.?)\s*/i, '')
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, '')
      .trim();
  const isName = (t: string) => /\p{L}{2}/u.test(t) && !TITLE.test(t) && !NOT_A_NAME.test(t);
  const same = (a: string, b: string) =>
    a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const signed = rows
    .flatMap((r) => r.cells)
    .filter((c) => /^for[\s,:]+\S/i.test(c.t) && isName(clean(c.t.replace(/^for[\s,:]+/i, ''))))
    .at(-1);
  const signedName = signed && clean(signed.t.replace(/^for[\s,:]+/i, ''));
  const labelled = behind(SELLER, (t) => (isName(clean(t)) ? clean(t) : null));
  // Without a label the supplier is the largest text at the top of the first page.
  const top = rows
    .filter((r) => r.page === 0 && r.y < pages[0]!.height * 0.3)
    .flatMap((r) => r.cells)
    .filter((c) => isName(clean(c.t)) && !BUYER.test(c.t) && side(c) !== 'buyer');
  const largest = top.reduce<Cell | null>((a, b) => (!a || b.h > a.h * 1.08 ? b : a), null);
  if (labelled) {
    data.supplierName = labelled.v;
    mark('supplierName', labelled.cells, 1);
  } else if (largest && signedName && same(clean(largest.t), signedName)) {
    data.supplierName = clean(largest.t);
    mark('supplierName', [largest], 1);
  } else if (signedName) {
    data.supplierName = signedName;
    mark('supplierName', [signed!], 0.85);
  } else if (largest) {
    data.supplierName = clean(largest.t);
    // The supplier's GSTIN in the same block shows that this is a letterhead and not a slogan.
    const under =
      seller && seller.cell.page === largest.page && Math.abs(seller.cell.x - largest.x) < largest.h * 2;
    const near = under && seller.cell.y > largest.y && seller.cell.y - largest.y < pages[0]!.height * 0.12;
    mark('supplierName', [largest], near ? 0.9 : 0.75);
  }

  // ---- amounts
  const table = readTable(rows);
  const found = new Map<ReadField, { v: number; cells: Cell[]; rate: string | null }>();
  for (const row of rows.slice(table.lines.length ? table.end + 1 : 0)) {
    // Bank details or notes can share the row with the totals, so each label takes what follows it.
    const starts = row.cells.flatMap((c, i) => {
      if (IN_WORDS.test(c.t)) return [];
      const field = TOTALS.find(([, r]) => r.test(c.t))?.[0];
      return field ? [{ field, i }] : [];
    });
    for (const [n, { field, i }] of starts.entries()) {
      const cells = row.cells.slice(i, starts[n + 1]?.i);
      const label = cells[0]!.t;
      const values = cells.slice(1).filter((c) => lastAmount(c.t) !== null && !/%/.test(c.t));
      const value =
        values.at(-1) ??
        (lastAmount(label.replace(/@?\s*\d+(?:\.\d+)?\s*%/g, '')) !== null ? cells[0]! : null);
      if (!value) continue;
      const v = lastAmount(value.t.replace(/@?\s*\d+(?:\.\d+)?\s*%/g, ''));
      if (v === null) continue;
      const rate = /(\d+(?:\.\d+)?)\s*%/.exec(cells.map((c) => c.t).join(' '))?.[1] ?? null;
      const before = found.get(field);
      const isTax = ['cgst', 'sgst', 'igst', 'cess'].includes(field);
      // Taxes of several rates are added up; of several totals the largest one is the invoice's.
      if (!before) found.set(field, { v, cells: [value], rate });
      else if (isTax && rate && before.rate && rate !== before.rate)
        found.set(field, {
          v: before.v + v,
          cells: [...before.cells, value],
          rate: `${before.rate}+${rate}`,
        });
      else if (field === 'total' && v > before.v) found.set(field, { v, cells: [value], rate });
    }
  }
  const get = (f: ReadField) => found.get(f)?.v ?? 0;

  // ---- lines
  const pick = (l: RawLine, c: Column) => readAmount(cellText(l, c));
  const decimal = (l: RawLine, c: Column) => {
    const m = /\d[\d,]*(?:\.\d+)?/.exec(cellText(l, c))?.[0].replaceAll(',', '');
    return m && toScaled(m, 4) !== null ? m : null;
  };
  const taxes = () => get('cgst') + get('sgst') + get('igst') + get('cess');
  const target = found.has('taxable')
    ? get('taxable')
    : found.has('total')
      ? get('total') - taxes() - get('roundOff')
      : null;
  // Whether a column holds amounts with or without tax is decided by what adds up.
  const products = table.lines.map((l) => {
    const [q, p] = [decimal(l, 'quantity'), decimal(l, 'price')];
    return q && p ? timesPrice(q, p) : null;
  });
  const candidates = [
    table.lines.map((l) => pick(l, 'taxable')),
    table.lines.map((l) => pick(l, 'amount')),
    products,
    table.lines.map((l) => {
      const [a, t] = [pick(l, 'amount'), pick(l, 'tax')];
      return a !== null && t !== null ? a - t : null;
    }),
  ].filter((list): list is number[] => list.length > 0 && list.every((v) => v !== null));
  const chosen = candidates.find((list) => target !== null && sumMinor(list) === target) ?? candidates[0];
  const agree = Boolean(chosen && target !== null && sumMinor(chosen) === target);
  const single = (() => {
    const rate = (f: ReadField) => found.get(f)?.rate ?? null;
    if (rate('igst') && !rate('igst')!.includes('+')) return rate('igst');
    const [c, s] = [rate('cgst'), rate('sgst')];
    return c && c === s && !c.includes('+') ? String(Number(c) * 2) : null;
  })();
  if (chosen) {
    data.lines = table.lines.map((l, i): InvoiceLine => {
      const quantity = decimal(l, 'quantity');
      const percent = (c: Column) => /^@?\s*(\d+(?:\.\d+)?)\s*%?/.exec(cellText(l, c))?.[1] ?? null;
      const half = percent('half');
      const rate = percent('rate') ?? (half ? String(Number(half) * 2) : null) ?? single;
      const unit = cellText(l, 'unit') || /[a-z]+\.?$/i.exec(cellText(l, 'quantity'))?.[0] || null;
      return {
        description:
          cellText(l, 'description')
            .replace(/^\d{1,3}[.)]?\s+(?=\p{L})/u, '')
            .slice(0, 300) || 'Item',
        hsn: /\d{4,8}/.exec(cellText(l, 'hsn'))?.[0] ?? null,
        quantity,
        unit: unit?.slice(0, 20) ?? null,
        unitPrice: decimal(l, 'price'),
        amount: chosen[i]!,
        gstRate: rate && Number(rate) <= 100 ? rate : null,
        ledger: null,
      };
    });
    const cells = table.lines.flatMap((l) => l.all).filter((c) => c.page === table.lines[0]!.all[0]!.page);
    mark('lines', cells, 1);
    // One weak word in a long table is normal; the sums decide.
    const words = cells.map((c) => c.c).sort((a, b) => a - b);
    const typical = words[Math.floor(words.length / 4)]!;
    fields.lines!.confidence = agree ? Math.max(0.85, typical) : Math.min(0.5, typical);
  }

  // ---- the sums decide how much the amounts can be trusted
  for (const f of ['taxable', 'cgst', 'sgst', 'igst', 'cess', 'roundOff', 'total'] as const) {
    const value = found.get(f);
    if (!value) continue;
    data[f] = value.v;
    mark(f, value.cells, 1);
  }
  const weak = (f: ReadField, like: ReadField, confidence: number) => {
    const source = fields[like];
    if (source) fields[f] = { ...source, confidence };
  };
  if (!found.has('taxable')) {
    if (chosen && (agree || target === null)) {
      data.taxable = sumMinor(chosen);
      weak('taxable', 'lines', agree ? 0.9 : 0.5);
    } else if (target !== null && target > 0) {
      data.taxable = target;
      weak('taxable', 'total', 0.5);
    }
  }
  const sum = () => data.taxable + data.cgst + data.sgst + data.igst + data.cess + data.roundOff;
  if (!found.has('total') && data.taxable) {
    data.total = sum();
    weak('total', 'taxable', 0.5);
  }
  const rest = data.total - sum();
  if (!found.has('roundOff') && rest && Math.abs(rest) < 100) {
    data.roundOff = rest;
    weak('roundOff', 'total', 0.7);
  } else if (found.has('roundOff') && rest && rest === -2 * data.roundOff) {
    // "Round off (-) 0.40" often loses its sign.
    data.roundOff = -data.roundOff;
    fields.roundOff!.confidence = Math.min(fields.roundOff!.confidence, 0.85);
  }
  const adds = data.total > 0 && sum() === data.total;
  for (const f of ['taxable', 'cgst', 'sgst', 'igst', 'cess', 'roundOff', 'total'] as const) {
    const value = fields[f];
    if (!value || !found.has(f)) continue;
    // Three or more amounts that add up to the paisa were not misread.
    value.confidence =
      adds && agree ? Math.max(value.confidence, 0.92) : Math.min(value.confidence, adds ? 0.85 : 0.5);
  }
  if (!data.lines.length && data.taxable) {
    data.lines = [
      {
        description: 'As per invoice',
        hsn: null,
        quantity: null,
        unit: null,
        unitPrice: null,
        amount: data.taxable,
        gstRate:
          single && percentOf(data.taxable, single) === data.cgst + data.sgst + data.igst ? single : null,
        ledger: null,
      },
    ];
    weak('lines', 'taxable', 0.4);
  }

  // ---- currency
  const text = rows.map((r) => r.text).join('\n');
  const foreign = /\bUSD\b|US\$|\$\s?\d/.test(text)
    ? 'USD'
    : /\bEUR\b|€/.test(text)
      ? 'EUR'
      : /\bGBP\b|£/.test(text)
        ? 'GBP'
        : /\bAED\b/.test(text)
          ? 'AED'
          : null;
  if (foreign && !/₹|\bINR\b|\brs\.?\s?\d|\brupees\b/i.test(text) && !data.cgst && !data.igst) {
    data.currency = foreign;
    weak('currency', 'total', 0.7);
  }
  return { data, fields };
}
