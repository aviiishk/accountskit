import { repairGstin } from './gst.ts';
import { numberKey } from './invoice.ts';
import { toCsv } from './csv.ts';
import { formatMinor, minorToText, sumMinor } from './money.ts';
import {
  guessLayout,
  missingColumns,
  parseAmount,
  parseDay,
  type Layout,
  type Rows,
  type Wanted,
} from './sheet.ts';

export type GstKind = 'invoice' | 'credit' | 'debit';
/** One invoice or note from a supplier, from the books or from GSTR-2B. Amounts are positive paise, also for a credit note. */
export interface GstDoc {
  gstin: string;
  name: string;
  kind: GstKind;
  number: string;
  date: string | null;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  total: number;
  /** The rest is in GSTR-2B only. */
  itc?: boolean | null;
  reason?: string | null;
  reverse?: boolean;
  /** When the supplier filed the return. */
  filed?: string | null;
  amended?: boolean;
}
export interface Gstr2b {
  gstin: string | null;
  /** "2026-11". Null when the file does not say it. */
  period: string | null;
  docs: GstDoc[];
  /** What the file also holds and this comparison leaves out, with how many. */
  leftOut: { what: string; count: number }[];
}
/** A file that cannot be used. The message is for the person who chose it. */
export class FileProblem extends Error {}

export const taxOf = (d: Pick<GstDoc, 'igst' | 'cgst' | 'sgst' | 'cess'>) =>
  d.igst + d.cgst + d.sgst + d.cess;

type Json = Record<string, unknown>;
const object = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(object) : []);
const text = (v: unknown, max = 200) =>
  (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().slice(0, max);
const paise = (v: unknown) => {
  const n = Math.round(Number(v ?? 0) * 100);
  if (!Number.isSafeInteger(n)) throw new FileProblem('An amount in this GSTR-2B file is not a number.');
  return Math.abs(n);
};
const itcOf = (v: string) => (/^y/i.test(v) ? true : /^n/i.test(v) ? false : null);

const REASONS: Record<string, string> = {
  P: 'The place of supply and the supplier are in one state, but the recipient is in another',
  C: 'The return was filed after the last date for claiming credit',
};
const reasonOf = (v: string) => (v ? (REASONS[v.toUpperCase()] ?? v) : null);

/** The JSON file from the GST portal. Its layout is not published; these are the names that the portal's files use. */
export function readGstr2bJson(source: string): Gstr2b {
  let root: Json;
  try {
    root = object(JSON.parse(source.replace(/^\ufeff/, '')));
  } catch {
    throw new FileProblem('This JSON file is damaged. Download it from the GST portal again.');
  }
  const data = object(root['data'] ?? root);
  const parts = object(data['docdata'] ?? data);
  if (!['b2b', 'b2ba', 'cdnr', 'cdnra', 'isd', 'impg'].some((k) => Array.isArray(parts[k])))
    throw new FileProblem(
      data['docsumm'] || data['itcsumm']
        ? 'This file has only the summary. Download the GSTR-2B with its documents.'
        : 'This is not a GSTR-2B file from the GST portal.',
    );
  const docs = new Map<string, GstDoc>();
  for (const [part, inside, amended] of [
    ['b2b', 'inv', false],
    ['b2ba', 'inv', true],
    ['cdnr', 'nt', false],
    ['cdnra', 'nt', true],
  ] as const)
    for (const supplier of list(parts[part]))
      for (const d of list(supplier[inside])) {
        // Older files give the amounts for each rate, newer ones for the whole document.
        const items = list(d['items']);
        const amount = (k: string) =>
          d[k] === undefined && items.length ? sumMinor(items.map((i) => paise(i[k]))) : paise(d[k]);
        const note = inside === 'nt';
        const doc: GstDoc = {
          gstin: text(supplier['ctin'], 20).toUpperCase(),
          name: text(supplier['trdnm']),
          kind: note ? (/^d/i.test(text(d['typ'])) ? 'debit' : 'credit') : 'invoice',
          number: text(note ? d['ntnum'] : d['inum'], 60),
          date: parseDay(text(d['dt'])),
          taxable: amount('txval'),
          igst: amount('igst'),
          cgst: amount('cgst'),
          sgst: amount('sgst'),
          cess: amount('cess'),
          total: paise(d['val']),
          itc: itcOf(text(d['itcavl'])),
          reason: reasonOf(text(d['rsn'])),
          reverse: /^y/i.test(text(d['rev'])),
          filed: parseDay(text(supplier['supfildt'])),
          ...(amended && { amended }),
        };
        if (doc.gstin && doc.number) docs.set(baseKey(doc), doc); // an amendment replaces the first version
      }
  const count = (k: string, ...inner: string[]) =>
    list(parts[k]).reduce(
      (n, x) => n + (inner.length ? sumMinor(inner.map((i) => list(x[i]).length)) || 1 : 1),
      0,
    );
  const rejected = object(data['docRejdata']);
  const period = /^(\d{2})(\d{4})$/.exec(text(data['rtnprd']));
  return {
    gstin: text(data['gstin'], 20).toUpperCase() || null,
    period: period ? `${period[2]}-${period[1]}` : null,
    docs: [...docs.values()],
    leftOut: [
      { what: 'from input service distributors', count: count('isd', 'doclist') + count('isda', 'doclist') },
      {
        what: 'for imported goods',
        count: count('impg') + count('impga') + count('impgsez', 'boe') + count('impgseza', 'boe'),
      },
      { what: 'reported by e-commerce operators', count: count('ecom', 'inv') + count('ecoma', 'inv') },
      {
        what: 'rejected in the Invoice Management System',
        count: ['b2b', 'b2ba'].reduce(
          (n, k) => n + list(rejected[k]).reduce((m, x) => m + list(x['inv']).length, 0),
          0,
        ),
      },
    ].filter((x) => x.count),
  };
}

export type RegisterColumn =
  | 'gstin'
  | 'name'
  | 'number'
  | 'date'
  | 'taxable'
  | 'igst'
  | 'cgst'
  | 'sgst'
  | 'cess'
  | 'total'
  | 'kind'
  | 'rate'
  | 'itc'
  | 'reason'
  | 'reverse'
  | 'filed';
/** The columns of a purchase register, with the names that Tally, other programs and the GST portal give them. */
export const REGISTER_COLUMNS: Wanted<RegisterColumn>[] = [
  {
    key: 'gstin',
    label: 'Supplier GSTIN',
    required: true,
    names: [
      /^(supplier )?gstin( \/ ?uin|\/uin)?( of (the )?supplier)?$|^gstin of supplier/,
      /gstin|gst no|gst number/,
    ],
  },
  {
    key: 'number',
    label: 'Supplier invoice number',
    required: true,
    names: [
      /^(supplier|party) (inv|invoice|bill|ref)\w* (no|number)/,
      /^(invoice|bill|note|document|doc) (no|number|#)$/,
      /(invoice|bill|note|doc\w*) (no|number)|^(ref\w*)( no)?$/,
      /^(voucher|vch) (no|number)/,
    ],
  },
  {
    key: 'date',
    label: 'Invoice date',
    required: true,
    names: [
      /^(supplier|party) (inv|invoice|bill)\w* (date|dt)/,
      /^(invoice|bill|note|document|doc) (date|dt)$/,
      /^date$/,
      /date/,
    ],
  },
  {
    key: 'taxable',
    label: 'Taxable amount',
    required: true,
    names: [
      /^taxable( value| amount| amt)?$/,
      /taxable|assessable/,
      /^(purchase\w*|basic|net|sub ?total)( value| amount| amt)?$/,
      /^value$/,
    ],
  },
  {
    key: 'igst',
    label: 'IGST',
    names: [/^(input )?igst( amount| amt| paid)?$|^integrated tax( amount| paid)?$/, /igst|integrated/],
  },
  {
    key: 'cgst',
    label: 'CGST',
    names: [/^(input )?cgst( amount| amt| paid)?$|^central tax( amount| paid)?$/, /cgst|central tax/],
  },
  {
    key: 'sgst',
    label: 'SGST or UTGST',
    names: [
      /^(input )?(sgst|utgst|sgst\/utgst)( amount| amt| paid)?$|^state\/ut tax( amount| paid)?$/,
      /sgst|utgst|state/,
    ],
  },
  { key: 'cess', label: 'Cess', names: [/^(input )?cess( amount| amt| paid)?$/, /cess/] },
  {
    key: 'total',
    label: 'Invoice total',
    names: [
      /^(invoice|bill|note|document) (value|total|amount)$/,
      /^(gross |grand )?total( amount| value)?$/,
      /invoice value|note value/,
    ],
  },
  {
    key: 'name',
    label: 'Supplier',
    names: [
      /^(trade\/legal name|supplier( name)?|party( name)?|vendor( name)?|name of (the )?supplier)$/,
      /^particulars$/,
      /trade\/legal|supplier|party|vendor/,
    ],
  },
  { key: 'kind', label: 'Invoice or note', names: [/^(note|document|doc) type$/, /^(voucher|vch) type$/] },
  { key: 'rate', label: 'GST %', names: [/^(gst )?(tax )?rate( %)?$|^gst %$/, /^rate/] },
];
/** The Excel file of the portal has these as well. */
const PORTAL_COLUMNS: Wanted<RegisterColumn>[] = [
  ...REGISTER_COLUMNS,
  { key: 'itc', label: 'Credit available', names: [/^itc availab\w+$/] },
  { key: 'reason', label: 'Reason', names: [/^reason$/] },
  { key: 'reverse', label: 'Reverse charge', names: [/reverse charge/] },
  { key: 'filed', label: 'Filed on', names: [/filing date/] },
];

export interface Register {
  docs: GstDoc[];
  /** Rows that say something but could not be used, with the row number of the file. */
  problems: { row: number; message: string }[];
  /** Purchases without a GSTIN. They cannot be in GSTR-2B. */
  unregistered: number;
}
/** Turns the rows below the heading into documents. Rows without a number, such as totals, are left out. */
export function readRegister(rows: Rows, layout: Layout<RegisterColumn>, portal = false): Register {
  const missing = missingColumns(layout, REGISTER_COLUMNS);
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const out: Register = { docs: [], problems: [], unregistered: 0 };
  const rates = new Map<GstDoc, Set<string>>();
  const latest = new Map<string, GstDoc>();
  rows.slice(layout.header + 1).forEach((r, i) => {
    const row = layout.header + 2 + i;
    const cell = (k: RegisterColumn) =>
      layout.columns[k] === undefined ? '' : (r[layout.columns[k]] ?? '').trim();
    const number = cell('number').slice(0, 60);
    const typed = cell('gstin').toUpperCase().replace(/\s/g, '');
    if (!numberKey(number) || /^(grand |sub ?)?total/i.test(number) || /-total$/i.test(number)) return;
    if (!typed || /^(unregistered|na|n\/a|-)$/i.test(typed)) {
      if (cell('date') || cell('taxable')) out.unregistered++;
      return;
    }
    const problem = (message: string) => out.problems.push({ row, message });
    const gstin = repairGstin(typed);
    if (!gstin) return problem(`${typed.slice(0, 20)} is not a GSTIN.`);
    const amounts = (['taxable', 'igst', 'cgst', 'sgst', 'cess', 'total'] as const).map((k) =>
      parseAmount(cell(k)),
    );
    if (amounts.includes(null)) return problem(`Invoice ${number}: an amount is not a number.`);
    const [taxable, igst, cgst, sgst, cess, total] = amounts as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const type = cell('kind');
    const doc: GstDoc = {
      gstin,
      name: cell('name').slice(0, 200),
      // Without a type, a purchase below zero is a return.
      kind: /credit|^c$|purchase return/i.test(type)
        ? 'credit'
        : /debit|^d$/i.test(type)
          ? portal
            ? 'debit'
            : 'credit'
          : !portal && taxable < 0 && cell('taxable').startsWith('-')
            ? 'credit'
            : 'invoice',
      number,
      date: parseDay(cell('date')),
      taxable: Math.abs(taxable),
      igst: Math.abs(igst),
      cgst: Math.abs(cgst),
      sgst: Math.abs(sgst),
      cess: Math.abs(cess),
      total:
        Math.abs(total) ||
        Math.abs(taxable) + Math.abs(igst) + Math.abs(cgst) + Math.abs(sgst) + Math.abs(cess),
      ...(portal && {
        itc: itcOf(cell('itc')),
        reason: reasonOf(cell('reason').replace(/^-$/, '')),
        reverse: /^y/i.test(cell('reverse')),
        filed: parseDay(cell('filed')),
      }),
    };
    if (!doc.date) problem(`Invoice ${number}: the date is missing or unclear.`);
    // One invoice with two GST rates often takes two rows. The same rate twice is the invoice entered twice.
    const rate = cell('rate');
    const same = latest.get(baseKey(doc));
    const seen = same && rates.get(same);
    if (same && seen && (portal || (rate && !seen.has(rate)))) {
      for (const k of ['taxable', 'igst', 'cgst', 'sgst', 'cess'] as const) same[k] += doc[k];
      same.total =
        layout.columns.total === undefined ? same.taxable + taxOf(same) : Math.max(same.total, doc.total);
      seen.add(rate);
      return;
    }
    latest.set(baseKey(doc), doc);
    rates.set(doc, new Set([rate]));
    out.docs.push(doc);
  });
  return out;
}

/** The Excel file from the GST portal: one sheet for each part. */
export function readGstr2bSheets(sheets: { name: string; rows: Rows }[]): Gstr2b {
  const docs = new Map<string, GstDoc>();
  const leftOut: Gstr2b['leftOut'] = [];
  let known = false;
  for (const { name, rows } of sheets) {
    const part = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const amended = /^(b2ba|b2bcdnra)$/.test(part);
    if (!amended && !/^(b2b|b2bcdnr)$/.test(part)) {
      if (/^(isd|isda|impg|impga|impgsez|impgseza|eco|ecoa)$/.test(part)) {
        const n = rows.filter((r) => r.some((c) => parseDay(c))).length;
        if (n) leftOut.push({ what: `in the sheet ${name}`, count: n });
      }
      continue;
    }
    let table = rows;
    if (amended) {
      // The original number and date stand left of the supplier. Only the corrected details count.
      const from = Math.max(
        ...rows.slice(0, 12).map((r) => r.findIndex((c) => /gstin of supplier/i.test(c))),
      );
      if (from > 0) table = rows.map((r) => r.map((c, i) => (i < from ? '' : c)));
    }
    const layout = guessLayout(table, PORTAL_COLUMNS);
    if (missingColumns(layout, PORTAL_COLUMNS).length) continue;
    known = true;
    for (const d of readRegister(table, layout, true).docs)
      docs.set(baseKey(d), { ...d, ...(amended && { amended }) });
  }
  if (!known) throw new FileProblem('This is not a GSTR-2B file: it has no sheet called B2B with invoices.');
  const top = sheets.flatMap((s) => s.rows.slice(0, 12)).slice(0, 60);
  const beside = (label: RegExp) => {
    for (const r of top) {
      const i = r.findIndex((c) => label.test(c.trim()));
      const value = i < 0 ? '' : (r.slice(i + 1).find((c) => c.trim()) ?? '');
      if (value) return value.trim();
    }
    return '';
  };
  const year = /^(20\d\d)-\d\d$/.exec(beside(/^financial year$/i))?.[1];
  const month =
    MONTHS.indexOf(
      beside(/^(tax|return) period$/i)
        .slice(0, 3)
        .toLowerCase(),
    ) + 1;
  return {
    gstin: repairGstin(beside(/^gstin$/i)),
    period: year && month ? `${Number(year) + (month < 4 ? 1 : 0)}-${String(month).padStart(2, '0')}` : null,
    docs: [...docs.values()],
    leftOut,
  };
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const baseKey = (d: GstDoc) => `${d.gstin}|${d.kind}|${numberKey(d.number)}`;
/** A name for each document that stays the same when the files are loaded again. A repeated one gets a number. */
export function docKeys(docs: GstDoc[]): string[] {
  const seen = new Map<string, number>();
  return docs.map((d) => {
    const key = baseKey(d);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n > 1 ? `${key}#${n}` : key;
  });
}

export type GstField = 'gstin' | 'number' | 'date' | 'taxable' | 'igst' | 'cgst' | 'sgst' | 'cess';
export type GstStatus = 'match' | 'different' | 'possible' | 'books' | 'portal';
export interface GstPair {
  /** For notes. The key of the document in the books, or "2B " and the other key when the books have none. */
  key: string;
  status: GstStatus;
  books: GstDoc | null;
  portal: GstDoc | null;
  portalKey: string | null;
  differences: GstField[];
  /** The same number from the same supplier stands in the books more than once. */
  repeated: boolean;
}
export interface GstChoices {
  /** Differences up to this many paise count as equal. */
  tolerance: number;
  /** Pairs that a person joined or took apart: [key in the books, key in GSTR-2B]. */
  confirmed: [string, string][];
  rejected: [string, string][];
}

/** The digits that make a number unique: "INV/2026-27/0042" and "42" have the same. */
const core = (number: string) => {
  const parts =
    number.replace(/(20)?\d\d\s*[-/]\s*(20)?\d\d(?!\d)/g, ' ').match(/\d+/g) ?? number.match(/\d+/g);
  return parts?.at(-1)?.replace(/^0+/, '') ?? '';
};

/**
 * Compares the books with GSTR-2B. A pair needs the same supplier, kind and number. What is left is compared more
 * loosely, and such a pair is only a suggestion until a person confirms it.
 */
export function reconcileGst(books: GstDoc[], portal: GstDoc[], c: GstChoices): GstPair[] {
  const [bookKeys, portalKeys] = [docKeys(books), docKeys(portal)];
  const near = (a: number, b: number) => Math.abs(a - b) <= c.tolerance;
  const pairOf = new Map<number, { p: number; sure: boolean }>();
  const used = new Set<number>();
  const join = (b: number, p: number, sure: boolean) => {
    pairOf.set(b, { p, sure });
    used.add(p);
  };
  const apart = new Set(c.rejected.map(([b, p]) => `${b}\n${p}`));
  const free = (b: number, p: number) =>
    !pairOf.has(b) && !used.has(p) && !apart.has(`${bookKeys[b]}\n${portalKeys[p]}`);

  const [bookAt, portalAt] = [
    new Map(bookKeys.map((k, i) => [k, i])),
    new Map(portalKeys.map((k, i) => [k, i])),
  ];
  for (const [b, p] of c.confirmed) {
    const [i, j] = [bookAt.get(b), portalAt.get(p)];
    if (i !== undefined && j !== undefined && !pairOf.has(i) && !used.has(j)) join(i, j, true);
  }
  // When an invoice stands in the books twice, the entry with the right amounts gets the pair.
  const bySame = new Map<string, number[]>();
  books.forEach((d, i) => bySame.set(baseKey(d), [...(bySame.get(baseKey(d)) ?? []), i]));
  portal.forEach((p, j) => {
    const same = (bySame.get(baseKey(p)) ?? []).filter((i) => free(i, j));
    const best =
      same.find((i) => near(books[i]!.taxable, p.taxable) && near(taxOf(books[i]!), taxOf(p))) ?? same[0];
    if (best !== undefined) join(best, j, true);
  });

  const suggestions: { b: number; p: number; score: number }[] = [];
  const open = portal.map((_, j) => j).filter((j) => !used.has(j));
  const bySupplier = Map.groupBy(open, (j) => portal[j]!.gstin.slice(2, 12)); // the PAN: one firm in all its states
  const byNumber = Map.groupBy(open, (j) => numberKey(portal[j]!.number));
  books.forEach((b, i) => {
    if (pairOf.has(i)) return;
    for (const j of new Set([
      ...(bySupplier.get(b.gstin.slice(2, 12)) ?? []),
      ...(byNumber.get(numberKey(b.number)) ?? []),
    ])) {
      const p = portal[j]!;
      if (p.kind !== b.kind || !free(i, j)) continue;
      const amounts = near(b.taxable, p.taxable) && near(taxOf(b), taxOf(p));
      const sameNumber = numberKey(b.number) === numberKey(p.number);
      const likeNumber = core(b.number) !== '' && core(b.number) === core(p.number);
      const sameDay = b.date !== null && b.date === p.date;
      const samePan = b.gstin.slice(2, 12) === p.gstin.slice(2, 12);
      if (!samePan && !(sameNumber && amounts)) continue;
      const score =
        (amounts ? 3 : 0) +
        (sameNumber ? 3 : likeNumber ? 2 : 0) +
        (sameDay ? 1 : 0) +
        (b.gstin === p.gstin ? 0.5 : 0);
      if (score >= 3) suggestions.push({ b: i, p: j, score });
    }
  });
  suggestions.sort((x, y) => y.score - x.score || x.b - y.b || x.p - y.p);
  for (const { b, p } of suggestions) if (free(b, p)) join(b, p, false);

  const result = books.map((b, i): GstPair => {
    const found = pairOf.get(i);
    const p = found ? portal[found.p]! : null;
    const differences: GstField[] = [];
    if (p) {
      if (b.gstin !== p.gstin) differences.push('gstin');
      if (numberKey(b.number) !== numberKey(p.number)) differences.push('number');
      if (b.date !== p.date) differences.push('date');
      for (const f of ['taxable', 'igst', 'cgst', 'sgst', 'cess'] as const)
        if (!near(b[f], p[f])) differences.push(f);
    }
    return {
      key: bookKeys[i]!,
      status: !found ? 'books' : !found.sure ? 'possible' : differences.length ? 'different' : 'match',
      books: b,
      portal: p,
      portalKey: found ? portalKeys[found.p]! : null,
      differences,
      repeated: bySame.get(baseKey(b))!.length > 1,
    };
  });
  portal.forEach((p, j) => {
    if (!used.has(j))
      result.push({
        key: `2B ${portalKeys[j]!}`, // the books may hold the same number, when a person took the pair apart
        status: 'portal',
        books: null,
        portal: p,
        portalKey: portalKeys[j]!,
        differences: [],
        repeated: false,
      });
  });
  const order: GstStatus[] = ['possible', 'different', 'books', 'portal', 'match'];
  const one = (x: GstPair) => (x.books ?? x.portal)!;
  return result.sort(
    (x, y) =>
      order.indexOf(x.status) - order.indexOf(y.status) ||
      one(x).name.localeCompare(one(y).name) ||
      (one(x).date ?? '').localeCompare(one(y).date ?? '') ||
      x.key.localeCompare(y.key),
  );
}

/** A credit note takes credit away. */
export const signed = (d: GstDoc, amount: number) => (d.kind === 'credit' ? -amount : amount);
export interface GstTotals {
  count: number;
  /** Tax in the books and in GSTR-2B. */
  books: number;
  portal: number;
}
export function gstTotals(pairs: GstPair[]): Record<GstStatus, GstTotals> {
  const t = Object.fromEntries(
    (['match', 'different', 'possible', 'books', 'portal'] as const).map((s) => [
      s,
      { count: 0, books: 0, portal: 0 },
    ]),
  ) as Record<GstStatus, GstTotals>;
  for (const p of pairs) {
    t[p.status].count++;
    if (p.books) t[p.status].books += signed(p.books, taxOf(p.books));
    if (p.portal) t[p.status].portal += signed(p.portal, taxOf(p.portal));
  }
  return t;
}

export const GST_STATUS_NAMES: Record<GstStatus, string> = {
  match: 'Matched',
  different: 'Different',
  possible: 'Possible match',
  books: 'Only in the books',
  portal: 'Only in GSTR-2B',
};
export const GST_ACTIONS = {
  ask_supplier: 'Ask the supplier',
  correct_books: 'Correct the books',
  later: 'Expected in a later month',
  no_credit: 'Do not claim',
  settled: 'Settled',
} as const;
export type GstAction = keyof typeof GST_ACTIONS;
export type GstNotes = Record<string, { action: GstAction | null; text: string }>;
const FIELD_NAMES: Record<GstField, string> = {
  gstin: 'GSTIN',
  number: 'Number',
  date: 'Date',
  taxable: 'Taxable amount',
  igst: 'IGST',
  cgst: 'CGST',
  sgst: 'SGST',
  cess: 'Cess',
};
export const gstDifference = (f: GstField) => FIELD_NAMES[f];

export function gstCsv(pairs: GstPair[], notes: GstNotes): string {
  const amounts = (d: GstDoc | null) =>
    d
      ? [
          d.number,
          d.date,
          ...[d.taxable, d.igst, d.cgst, d.sgst, d.cess].map((n) => minorToText(signed(d, n))),
        ]
      : Array<null>(7).fill(null);
  const columns = ['number', 'date', 'taxable', 'IGST', 'CGST', 'SGST', 'cess'];
  return toCsv(
    [
      'Result',
      'Supplier',
      'GSTIN',
      'Kind',
      ...columns.map((c) => `Books: ${c}`),
      ...columns.map((c) => `GSTR-2B: ${c}`),
      'Differences',
      'Credit available in GSTR-2B',
      'Reason',
      'Reverse charge',
      'Supplier filed on',
      'Next step',
      'Note',
    ],
    pairs.map((p) => {
      const d = (p.books ?? p.portal)!;
      const n = notes[p.key];
      return [
        GST_STATUS_NAMES[p.status] + (p.repeated ? ' (entered more than once)' : ''),
        d.name || p.portal?.name,
        d.gstin,
        { invoice: 'Invoice', credit: 'Credit note', debit: 'Debit note' }[d.kind],
        ...amounts(p.books),
        ...amounts(p.portal),
        p.differences.map(gstDifference).join(', '),
        p.portal
          ? p.portal.itc === null || p.portal.itc === undefined
            ? ''
            : p.portal.itc
              ? 'Yes'
              : 'No'
          : '',
        p.portal?.reason,
        p.portal?.reverse ? 'Yes' : '',
        p.portal?.filed,
        n?.action ? GST_ACTIONS[n.action] : '',
        n?.text,
      ];
    }),
  );
}
/** One row for each supplier: the tax on both sides and what is missing. */
export function gstSuppliers(pairs: GstPair[]) {
  const by = new Map<string, { gstin: string; name: string; books: number; portal: number; open: number }>();
  for (const p of pairs) {
    const d = (p.books ?? p.portal)!;
    const s = by.get(d.gstin) ?? { gstin: d.gstin, name: '', books: 0, portal: 0, open: 0 };
    s.name ||= d.name || (p.portal?.name ?? '');
    if (p.books) s.books += signed(p.books, taxOf(p.books));
    if (p.portal) s.portal += signed(p.portal, taxOf(p.portal));
    if (p.status !== 'match') s.open++;
    by.set(d.gstin, s);
  }
  return [...by.values()].sort(
    (a, b) => Math.abs(b.books - b.portal) - Math.abs(a.books - a.portal) || a.name.localeCompare(b.name),
  );
}
export const gstSuppliersCsv = (pairs: GstPair[]) =>
  toCsv(
    ['Supplier', 'GSTIN', 'Tax in the books', 'Tax in GSTR-2B', 'Difference', 'Open documents'],
    gstSuppliers(pairs).map((s) => [
      s.name,
      s.gstin,
      minorToText(s.books),
      minorToText(s.portal),
      minorToText(s.books - s.portal),
      s.open,
    ]),
  );

/** A message that a person can send to a supplier. Null when there is nothing to ask. */
export function gstMessage(pairs: GstPair[], gstin: string, month: string, company: string): string | null {
  const ask = pairs.filter(
    (p) => p.books?.gstin === gstin && (p.status === 'books' || p.status === 'different'),
  );
  if (!ask.length) return null;
  const amounts = (d: GstDoc) => `taxable ${formatMinor(d.taxable)}, GST ${formatMinor(taxOf(d))}`;
  const lines = ask.map(({ books, portal }) => {
    const b = books!;
    const what = `${b.kind === 'credit' ? 'Credit note' : b.kind === 'debit' ? 'Debit note' : 'Invoice'} ${b.number}${b.date ? ` of ${b.date.split('-').reverse().join('-')}` : ''}`;
    return portal
      ? `- ${what}: our copy says ${amounts(b)}. GSTR-2B has ${portal.number}${portal.date ? ` of ${portal.date.split('-').reverse().join('-')}` : ''}, ${amounts(portal)}.`
      : `- ${what}: ${amounts(b)}. It is not in our GSTR-2B.`;
  });
  return [
    `Hello ${ask[0]!.books!.name || gstin},`,
    '',
    `we compared our purchases with GSTR-2B for ${month}. Please check these documents:`,
    '',
    ...lines,
    '',
    'Please report or correct them in your GSTR-1, and tell us when that is done.',
    '',
    company,
  ].join('\n');
}
