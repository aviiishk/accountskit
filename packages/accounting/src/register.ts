import { toCsv } from './csv.ts';
import { GST_STATES, isGstin } from './gst.ts';
import { numberKey } from './invoice.ts';
import { formatMinor, minorToText, sumMinor } from './money.ts';
import { REGISTER_COLUMNS, type RegisterColumn } from './gst-reconcile.ts';
import {
  FileProblem,
  missingColumns,
  parseAmount,
  parseDay,
  type Layout,
  type Rows,
  type Wanted,
} from './sheet.ts';

/**
 * Goes through a sales or purchase register line by line, before a return is made from it. The file's own values are
 * kept as they were. A correction stands beside the old value and is written only into the new file.
 */
export type RegisterSide = 'sales' | 'purchase';
export interface RegisterDoc {
  row: number;
  date: string | null;
  name: string;
  gstin: string;
  number: string;
  /** A credit or debit note, or a return. Its amounts are below zero in the totals. */
  note: boolean;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** Null when the register has no column for it. */
  total: number | null;
}
export const REGISTER_FIELDS = {
  date: 'Date',
  name: 'Party',
  gstin: 'GSTIN',
  number: 'Invoice number',
  taxable: 'Taxable amount',
  igst: 'IGST',
  cgst: 'CGST',
  sgst: 'SGST',
  cess: 'Cess',
  total: 'Invoice total',
} as const;
export type RegisterField = keyof typeof REGISTER_FIELDS;
export type RegisterFix = Partial<Pick<RegisterDoc, RegisterField>>;
export const registerColumns = (side: RegisterSide): Wanted<RegisterColumn>[] =>
  REGISTER_COLUMNS.filter((c) => c.key !== 'rate').map((c) => ({
    ...c,
    label:
      side === 'sales'
        ? c.label
            .replace('Supplier invoice', 'Invoice')
            .replace('Supplier GSTIN', 'Customer GSTIN')
            .replace(/^Supplier$/, 'Customer')
        : c.label,
    // A register without GSTINs can still be checked for everything else.
    required: c.key !== 'gstin' && !!c.required,
    names: [
      ...(side === 'sales' && c.key === 'name' ? [/^(customer|buyer|recipient|receiver)( name)?$/] : []),
      ...(side === 'sales' && c.key === 'gstin' ? [/^(customer|buyer|recipient)?\s?gstin/] : []),
      ...c.names,
    ],
  }));

export interface ReadRegister {
  docs: RegisterDoc[];
  problems: { row: number; message: string }[];
}
export function readRegisterLines(
  rows: Rows,
  layout: Layout<RegisterColumn>,
  side: RegisterSide,
): ReadRegister {
  const missing = missingColumns(layout, registerColumns(side));
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const out: ReadRegister = { docs: [], problems: [] };
  rows.slice(layout.header + 1).forEach((r, i) => {
    const row = layout.header + 2 + i;
    const cell = (k: RegisterColumn) =>
      layout.columns[k] === undefined ? '' : (r[layout.columns[k]] ?? '').trim();
    const [name, number] = [cell('name').slice(0, 200), cell('number').slice(0, 60)];
    if ([name, number, cell('date')].some((t) => /^(grand |sub ?)?totals?\b/i.test(t))) return;
    const amounts = (['taxable', 'igst', 'cgst', 'sgst', 'cess', 'total'] as const).map((k) =>
      parseAmount(cell(k)),
    );
    if (!name && !number && !amounts.some(Boolean)) return;
    if (amounts.includes(null))
      return void out.problems.push({
        row,
        message: `${number || name || 'This row'}: an amount is not a number.`,
      });
    const [taxable, igst, cgst, sgst, cess, total] = amounts as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    if (!taxable && !total && !number) return;
    out.docs.push({
      row,
      date: parseDay(cell('date')),
      name,
      number,
      gstin: /^(unregistered|na|n\/a|-)$/i.test(cell('gstin'))
        ? ''
        : cell('gstin').toUpperCase().replace(/\s/g, '').slice(0, 20),
      note: /credit|debit|return|^[cd]$/i.test(cell('kind')) || taxable < 0,
      taxable: Math.abs(taxable),
      igst: Math.abs(igst),
      cgst: Math.abs(cgst),
      sgst: Math.abs(sgst),
      cess: Math.abs(cess),
      total: layout.columns.total === undefined ? null : Math.abs(total),
    });
  });
  if (!out.docs.length) throw new FileProblem('No invoice was found in this file.');
  return out;
}

export const REGISTER_CHECKS = {
  missing: 'Something is missing',
  gstin: 'GSTIN is not valid',
  twice: 'Number used twice',
  sum: 'Does not add up',
  halves: 'CGST and SGST differ',
  both: 'IGST with CGST or SGST',
  state: 'Tax does not fit the state',
  rate: 'Unusual rate',
  period: 'Outside the period',
  length: 'Number is too long',
} as const;
export type RegisterCheck = keyof typeof REGISTER_CHECKS;
export interface RegisterFinding {
  kind: RegisterCheck;
  field: RegisterField;
  text: string;
}
export type RegisterStatus = 'open' | 'accepted' | 'corrected' | 'fine';
export const REGISTER_STATUS_NAMES: Record<RegisterStatus, string> = {
  open: 'To check',
  accepted: 'Accepted as it is',
  corrected: 'Corrected',
  fine: 'Nothing found',
};
export interface RegisterData {
  side: RegisterSide;
  /** Empty when not given: then nobody can say whether IGST or CGST and SGST is right. */
  gstin: string;
  from: string;
  to: string;
  /** Rounding up to this many paise is no finding. */
  tolerance: number;
  docs: RegisterDoc[];
  fixes: Record<string, RegisterFix>;
  /** Lines that a person looked at and leaves as they are, with the reason. */
  accepted: Record<string, string>;
}
export interface RegisterRow {
  key: string;
  /** With the corrections. */
  doc: RegisterDoc;
  before: RegisterDoc;
  changed: RegisterField[];
  findings: RegisterFinding[];
  status: RegisterStatus;
  /** Tax as a part of the taxable amount, in percent. Null without an amount. */
  rate: number | null;
}
const RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
const taxOf = (d: RegisterDoc) => d.igst + d.cgst + d.sgst;
/** The nearest usual rate, when the tax is that rate but for rounding. */
export function gstRate(d: RegisterDoc, tolerance: number): { rate: number; usual: boolean } | null {
  if (!d.taxable) return null;
  const usual = RATES.find((r) => Math.abs((d.taxable * r) / 100 - taxOf(d)) <= Math.max(100, tolerance));
  return usual === undefined
    ? { rate: Math.round((taxOf(d) / d.taxable) * 10_000) / 100, usual: false }
    : { rate: usual, usual: true };
}
const keyOf = (d: RegisterDoc) => `${d.row}|${numberKey(d.number)}`.slice(0, 200);

export function checkRegister(d: RegisterData): RegisterRow[] {
  const docs = d.docs.map((before) => ({
    before,
    key: keyOf(before),
    doc: { ...before, ...d.fixes[keyOf(before)] },
  }));
  // Our own numbers are used once. A supplier's number is his own.
  const nameOf = (x: RegisterDoc) => (d.side === 'sales' ? '' : x.gstin || x.name.toLowerCase());
  const numbers = Map.groupBy(
    docs.filter((x) => numberKey(x.doc.number)),
    (x) => `${nameOf(x.doc)}|${numberKey(x.doc.number)}`,
  );
  const own = d.gstin.slice(0, 2);
  return docs.map(({ before, key, doc }) => {
    const found: RegisterFinding[] = [];
    const add = (kind: RegisterCheck, field: RegisterField, text: string) =>
      found.push({ kind, field, text });
    if (!doc.number.trim()) add('missing', 'number', 'The invoice number is missing.');
    if (!doc.date) add('missing', 'date', 'The date is missing or unclear.');
    if (!doc.name.trim() && !doc.gstin) add('missing', 'name', 'The party is missing.');
    if (doc.gstin && !isGstin(doc.gstin))
      add('gstin', 'gstin', `${doc.gstin} is not formed like a GSTIN, or its check digit is wrong.`);
    const again = (numbers.get(`${nameOf(doc)}|${numberKey(doc.number)}`) ?? []).filter((x) => x.key !== key);
    if (again.length)
      add(
        'twice',
        'number',
        `Row ${again
          .map((x) => x.before.row)
          .slice(0, 3)
          .join(', ')} has the same number.`,
      );
    const sum = doc.taxable + taxOf(doc) + doc.cess;
    if (doc.total !== null && Math.abs(doc.total - sum) > Math.max(d.tolerance, 0))
      add(
        'sum',
        'total',
        `Taxable amount and taxes give ${formatMinor(sum)}, and the total says ${formatMinor(doc.total)}.`,
      );
    if (Math.abs(doc.cgst - doc.sgst) > Math.max(d.tolerance, 0))
      add('halves', 'sgst', 'Both are half of the tax, so they are normally equal.');
    if (doc.igst && (doc.cgst || doc.sgst))
      add('both', 'igst', 'A supply is either within a state or between two, not both.');
    else if (own && doc.gstin && isGstin(doc.gstin) && taxOf(doc)) {
      const theirs = doc.gstin.slice(0, 2);
      const inside = theirs === own;
      if (inside && doc.igst)
        add(
          'state',
          'igst',
          `Both are in ${GST_STATES[own]}, so CGST and SGST are usual. A supply to an SEZ is one exception.`,
        );
      if (!inside && doc.cgst)
        add(
          'state',
          'cgst',
          `${GST_STATES[theirs]} is another state, so IGST is usual. The place of supply can make it different.`,
        );
    }
    const rate = gstRate(doc, d.tolerance);
    if (rate && !rate.usual)
      add(
        'rate',
        'taxable',
        `The tax is ${rate.rate}% of the taxable amount. One invoice with several rates can explain it.`,
      );
    if (doc.date && (doc.date < d.from || doc.date > d.to))
      add('period', 'date', 'The date is not in the period of this register.');
    if (d.side === 'sales' && doc.number.trim().length > 16)
      add('length', 'number', 'The GST rules allow 16 characters for the number of an invoice.');
    const changed = (Object.keys(REGISTER_FIELDS) as RegisterField[]).filter((f) => doc[f] !== before[f]);
    const status: RegisterStatus = found.length
      ? key in d.accepted
        ? 'accepted'
        : 'open'
      : changed.length
        ? 'corrected'
        : 'fine';
    return { key, doc, before, changed, findings: found, status, rate: rate && rate.rate };
  });
}

export interface RegisterSum {
  count: number;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}
const sums = (rows: RegisterRow[]): RegisterSum => {
  const of = (k: 'taxable' | 'igst' | 'cgst' | 'sgst' | 'cess') =>
    sumMinor(rows.map((r) => (r.doc.note ? -r.doc[k] : r.doc[k])));
  return {
    count: rows.length,
    taxable: of('taxable'),
    igst: of('igst'),
    cgst: of('cgst'),
    sgst: of('sgst'),
    cess: of('cess'),
  };
};
export function registerTotals(rows: RegisterRow[]) {
  const usual = (r: RegisterRow) => (r.rate !== null && RATES.includes(r.rate) ? r.rate : null);
  return {
    all: sums(rows),
    open: rows.filter((r) => r.status === 'open').length,
    corrected: rows.filter((r) => r.changed.length).length,
    accepted: rows.filter((r) => r.status === 'accepted').length,
    rates: [...Map.groupBy(rows, usual)]
      .map(([rate, list]) => ({ rate, ...sums(list) }))
      .sort((a, b) => (a.rate ?? 999) - (b.rate ?? 999)),
    months: [...Map.groupBy(rows, (r) => r.doc.date?.slice(0, 7) ?? '')]
      .map(([month, list]) => ({ month, ...sums(list) }))
      .sort((a, b) => a.month.localeCompare(b.month)),
  };
}

const value = (d: RegisterDoc, f: RegisterField) => {
  const v = d[f];
  return typeof v === 'number' ? minorToText(v) : (v ?? '');
};
const FIELDS = Object.keys(REGISTER_FIELDS) as RegisterField[];
/** The register with the corrections, ready for the next program. */
export const cleanRegisterCsv = (rows: RegisterRow[]) =>
  toCsv(
    ['Type', ...FIELDS.map((f) => REGISTER_FIELDS[f])],
    rows.map((r) => [r.doc.note ? 'Note' : 'Invoice', ...FIELDS.map((f) => value(r.doc, f))]),
  );
export const registerFindingsCsv = (rows: RegisterRow[], accepted: RegisterData['accepted']) =>
  toCsv(
    ['Row in your file', 'Party', 'Number', 'Finding', 'Details', 'Decision', 'Reason'],
    rows.flatMap((r) =>
      r.findings.map((f) => [
        r.doc.row,
        r.doc.name,
        r.doc.number,
        REGISTER_CHECKS[f.kind],
        f.text,
        REGISTER_STATUS_NAMES[r.status],
        accepted[r.key] ?? '',
      ]),
    ),
  );
/** Every changed value with the one it replaces, so that the changes can be made in the books as well. */
export const registerChangesCsv = (rows: RegisterRow[]) =>
  toCsv(
    ['Row in your file', 'Party', 'Number', 'Field', 'Before', 'After'],
    rows.flatMap((r) =>
      r.changed.map((f) => [
        r.doc.row,
        r.before.name,
        r.before.number,
        REGISTER_FIELDS[f],
        value(r.before, f),
        value(r.doc, f),
      ]),
    ),
  );
