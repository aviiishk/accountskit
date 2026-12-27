import { toCsv } from './csv.ts';
import { numberKey, supplierKey } from './invoice.ts';
import { minorToText, sumMinor } from './money.ts';
import {
  daysBetween,
  FileProblem,
  missingColumns,
  parseAmount,
  parseDay,
  type Layout,
  type Rows,
  type Wanted,
} from './sheet.ts';

/**
 * Looks for invoices that were entered twice. It compares; a person decides. A monthly rent has the same amount every
 * month and is no duplicate, so equal amounts alone are never enough.
 */
export interface ListedInvoice {
  /** The row in the file, so that people can find it again. */
  row: number;
  name: string;
  gstin: string;
  number: string;
  date: string | null;
  /** Paise. Below zero for a return. */
  total: number;
}
export type InvoiceColumn = 'name' | 'gstin' | 'number' | 'date' | 'total' | 'taxable';
export const INVOICE_LIST_COLUMNS: Wanted<InvoiceColumn>[] = [
  {
    key: 'name',
    label: 'Party',
    required: true,
    names: [
      /^(supplier|party|vendor|customer|buyer|trade\/legal|name of (the )?(supplier|party|customer))( name)?$/,
      /^(particulars|name|account)$/,
      /supplier name|party name|vendor name|customer name|trade\/legal/,
    ],
  },
  {
    key: 'number',
    label: 'Invoice number',
    required: true,
    names: [
      /^(supplier|party) (inv|invoice|bill|ref)\w* (no|number)/,
      /^(invoice|bill|document|doc) (no|number|#)$/,
      /(invoice|bill|doc\w*) (no|number)|^(ref\w*)( no)?$/,
      /^(voucher|vch) (no|number)/,
    ],
  },
  {
    key: 'date',
    label: 'Date',
    names: [/^(supplier |party )?(inv|invoice|bill|doc)\w* (date|dt)$/, /^date$/, /date/],
  },
  {
    key: 'total',
    label: 'Invoice total',
    required: true,
    names: [
      /^(invoice|bill|document) (value|total|amount)$/,
      /^(gross |grand )?(total|amount)( amount| value)?$/,
      /invoice value|gross|total|amount/,
    ],
  },
  { key: 'gstin', label: 'GSTIN', names: [/gstin|gst (no|number)/] },
];
export interface InvoiceList {
  docs: ListedInvoice[];
  problems: { row: number; message: string }[];
}
export function readInvoiceList(rows: Rows, layout: Layout<InvoiceColumn>): InvoiceList {
  const missing = missingColumns(layout, INVOICE_LIST_COLUMNS);
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const out: InvoiceList = { docs: [], problems: [] };
  rows.slice(layout.header + 1).forEach((r, i) => {
    const row = layout.header + 2 + i;
    const cell = (k: InvoiceColumn) =>
      layout.columns[k] === undefined ? '' : (r[layout.columns[k]] ?? '').trim();
    const [name, number] = [cell('name').slice(0, 200), cell('number').slice(0, 60)];
    if (!name && !number) return;
    if (/^(grand |sub ?)?totals?$/i.test(name) || /^(grand |sub ?)?totals?$/i.test(number)) return;
    const total = parseAmount(cell('total'));
    if (total === null)
      return void out.problems.push({ row, message: `${number || name}: the amount is not a number.` });
    if (!total) return;
    const date = parseDay(cell('date'));
    if (cell('date') && !date) out.problems.push({ row, message: `${number || name}: the date is unclear.` });
    out.docs.push({
      row,
      name,
      number,
      date,
      total,
      gstin: cell('gstin').toUpperCase().replace(/\s/g, '').slice(0, 20),
    });
  });
  if (!out.docs.length) throw new FileProblem('No invoice was found in this file.');
  return out;
}

export type DuplicateLevel = 'exact' | 'likely' | 'look';
export const DUPLICATE_LEVELS: Record<DuplicateLevel, string> = {
  exact: 'Same invoice twice',
  likely: 'Very likely the same',
  look: 'Worth a look',
};
export type DuplicateSign = 'party' | 'gstin' | 'number' | 'alike' | 'amount' | 'date' | 'near';
export interface DuplicatePair {
  key: string;
  level: DuplicateLevel;
  first: ListedInvoice;
  second: ListedInvoice;
  /** What agrees between the two. */
  same: DuplicateSign[];
  /** One sentence about why the pair is here. */
  why: string;
}
export type DuplicateChoices = Record<string, { do: 'duplicate' | 'separate'; text: string }>;

const LOOKS_LIKE: Record<string, string> = { o: '0', q: '0', i: '1', l: '1', s: '5', b: '8', z: '2' };
/** INV/26-27/0007, inv 26 27 007 and 7 are one number, as people write it. */
export function plainNumber(s: string): string {
  const parts = s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const year = (p: string, i: number, all: string[]) =>
    /^(20)?\d\d$/.test(p) &&
    all.length > 1 &&
    (/^(20)?\d\d$/.test(all[i + 1] ?? '') || /^(20)?\d\d$/.test(all[i - 1] ?? ''));
  const rest = parts.filter((p, i) => !year(p, i, parts));
  const last = (rest.length ? rest : parts).at(-1) ?? '';
  const tail = /\d/.test(last) ? last : (rest.filter((p) => /\d/.test(p)).at(-1) ?? last);
  return tail.replace(/^[a-z]+(?=\d)/, '').replace(/^0+(?=.)/, '');
}
/** One letter too many, two letters swapped, or a letter read as a figure. Another figure is another invoice. */
export function numbersAlike(a: string, b: string): boolean {
  const [x, y] = [numberKey(a), numberKey(b)];
  if (!x || !y || x === y) return false;
  const [p, q] = [plainNumber(a), plainNumber(b)];
  if (p === q && p.length > 1) return true;
  const read = (s: string) => [...s].map((c) => LOOKS_LIKE[c] ?? c).join('');
  if (read(x) === read(y)) return true;
  if (Math.min(x.length, y.length) < 4) return false;
  if (x.length === y.length) {
    const off = [...x].flatMap((c, i) => (c === y[i] ? [] : [i]));
    return (
      off.length === 2 && off[1] === off[0]! + 1 && x[off[0]!] === y[off[1]!] && x[off[1]!] === y[off[0]!]
    );
  }
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return (
    long.length === short.length + 1 &&
    [...long].some((_, i) => long.slice(0, i) + long.slice(i + 1) === short)
  );
}
const namesAlike = (a: string, b: string) => {
  const [x, y] = [supplierKey(a), supplierKey(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 5 && long.startsWith(short);
};

export function findDuplicates(docs: ListedInvoice[], days: number): DuplicatePair[] {
  const party = new Map<string, number[]>();
  const number = new Map<string, number[]>();
  const put = (m: Map<string, number[]>, k: string, i: number) => {
    if (!k) return;
    if (m.has(k)) m.get(k)!.push(i);
    else m.set(k, [i]);
  };
  const out: DuplicatePair[] = [];
  const rank: DuplicateLevel[] = ['exact', 'likely', 'look'];
  docs.forEach((b, i) => {
    const near = new Set([
      ...(party.get(supplierKey(b.name)) ?? []),
      ...(b.gstin ? (party.get(b.gstin) ?? []) : []),
      ...(number.get(`${numberKey(b.number)}|${b.total}`) ?? []),
    ]);
    let best: DuplicatePair | null = null;
    for (const j of [...near].sort((x, y) => x - y)) {
      const a = docs[j]!;
      const found = compare(a, b, days);
      if (found && (!best || rank.indexOf(found.level) < rank.indexOf(best.level))) best = found;
    }
    if (best) out.push(best);
    put(party, supplierKey(b.name), i);
    put(party, b.gstin, i);
    put(number, `${numberKey(b.number)}|${b.total}`, i);
  });
  return out.sort(
    (a, b) =>
      rank.indexOf(a.level) - rank.indexOf(b.level) ||
      Math.abs(b.second.total) - Math.abs(a.second.total) ||
      a.second.row - b.second.row,
  );
}
function compare(a: ListedInvoice, b: ListedInvoice, days: number): DuplicatePair | null {
  if (Math.sign(a.total) !== Math.sign(b.total)) return null; // a return is not the invoice again
  const gstin = !!a.gstin && a.gstin === b.gstin;
  const sameParty = gstin || supplierKey(a.name) === supplierKey(b.name);
  // Two GSTINs are two registrations, even under one name.
  if (a.gstin && b.gstin && !gstin && sameParty) return null;
  const sameNumber = !!numberKey(a.number) && numberKey(a.number) === numberKey(b.number);
  const alike = !sameNumber && numbersAlike(a.number, b.number);
  const amount = a.total === b.total;
  const gap = a.date && b.date ? Math.abs(daysBetween(a.date, b.date)) : null;
  const same: DuplicateSign[] = [
    ...(sameParty ? (['party'] as const) : []),
    ...(gstin ? (['gstin'] as const) : []),
    ...(sameNumber ? (['number'] as const) : alike ? (['alike'] as const) : []),
    ...(amount ? (['amount'] as const) : []),
    ...(gap === 0 ? (['date'] as const) : gap !== null && gap <= days ? (['near'] as const) : []),
  ];
  const pair = (level: DuplicateLevel, why: string): DuplicatePair => ({
    key: `${b.row}|${numberKey(b.number)}|${b.total}~${a.row}|${numberKey(a.number)}`,
    level,
    first: a,
    second: b,
    same,
    why,
  });
  // A number that starts again each year is used again after a year.
  const otherYear = gap !== null && gap > 300;
  if (sameParty && sameNumber && amount && !otherYear)
    return pair('exact', 'Party, number and amount are the same.');
  if (sameParty && alike && amount && !otherYear)
    return pair('likely', 'The amount is the same, and the number is written a little differently.');
  if (!sameParty && sameNumber && amount && namesAlike(a.name, b.name))
    return pair('likely', 'Number and amount are the same, and the party’s name is written differently.');
  if (sameParty && sameNumber && !otherYear)
    return pair('look', 'One number was used for two different amounts.');
  if (!sameParty && sameNumber && amount && gap !== null && gap <= days && plainNumber(a.number).length >= 3)
    return pair('look', 'Number and amount are the same, but under two parties.');
  if (sameParty && amount && gap !== null && gap <= days)
    return pair(
      'look',
      gap
        ? `The same amount from the same party within ${gap === 1 ? 'one day' : `${gap} days`}.`
        : 'The same amount from the same party on the same day.',
    );
  return null;
}

export type DuplicateState = 'open' | 'duplicate' | 'separate';
export const duplicateState = (p: DuplicatePair, c: DuplicateChoices): DuplicateState =>
  c[p.key]?.do ?? 'open';
export function duplicateTotals(docs: ListedInvoice[], pairs: DuplicatePair[], choices: DuplicateChoices) {
  const of = (s: DuplicateState) => pairs.filter((p) => duplicateState(p, choices) === s);
  const worth = (l: DuplicatePair[]) => sumMinor(l.map((p) => Math.abs(p.second.total)));
  const [open, confirmed] = [of('open'), of('duplicate')];
  return {
    invoices: docs.length,
    pairs: pairs.length,
    open: open.length,
    openAmount: worth(open),
    confirmed: confirmed.length,
    confirmedAmount: worth(confirmed),
    separate: of('separate').length,
  };
}
const STATE_NAMES: Record<DuplicateState, string> = {
  open: 'Not decided',
  duplicate: 'Duplicate',
  separate: 'Two invoices',
};
export function duplicatesCsv(pairs: DuplicatePair[], choices: DuplicateChoices): string {
  return toCsv(
    [
      'Decision',
      'Result',
      'Why',
      'First row',
      'Party',
      'Number',
      'Date',
      'Amount',
      'Second row',
      'Party',
      'Number',
      'Date',
      'Amount',
      'Note',
    ],
    pairs.map((p) => [
      STATE_NAMES[duplicateState(p, choices)],
      DUPLICATE_LEVELS[p.level],
      p.why,
      ...[p.first, p.second].flatMap((d) => [d.row, d.name, d.number, d.date ?? '', minorToText(d.total)]),
      choices[p.key]?.text ?? '',
    ]),
  );
}
/** The list again, without the rows that a person called duplicates. */
export function withoutDuplicatesCsv(
  docs: ListedInvoice[],
  pairs: DuplicatePair[],
  choices: DuplicateChoices,
): string {
  const gone = new Set(
    pairs.filter((p) => duplicateState(p, choices) === 'duplicate').map((p) => p.second.row),
  );
  return toCsv(
    ['Row in your file', 'Party', 'GSTIN', 'Number', 'Date', 'Amount'],
    docs
      .filter((d) => !gone.has(d.row))
      .map((d) => [d.row, d.name, d.gstin, d.number, d.date ?? '', minorToText(d.total)]),
  );
}
