import { toCsv } from './csv.ts';
import { repairGstin } from './gst.ts';
import { minorToText, percentOf, sumMinor } from './money.ts';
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
 * Tax deducted at source on payments to residents, other than salary: what should have been deducted, compared with what
 * was. The rates are a starting point that a person confirms or changes; they are saved with each result.
 *
 * Rates and limits: the text of section 393 of the Income-tax Act 2025, in force from 1 April 2026, as published by
 * indiankanoon.org. The payment codes, the rate without a PAN, interest and due dates come from professional articles,
 * because the official pages could not be read. docs/testing/TOOL-05-MANUAL-TEST-REPORT.md names them.
 */
export const TDS_KINDS = [
  'contract',
  'professional',
  'technical',
  'director',
  'rent_land',
  'rent_machine',
  'commission',
  'interest',
  'goods',
  'partner',
] as const;
export type TdsKind = (typeof TDS_KINDS)[number];
export interface TdsRule {
  /** Percent. The first is for an individual or a Hindu undivided family. */
  person: string;
  other: string;
  noPan: string;
  /** Tax is due when one of these is exceeded. Null: there is no such limit. */
  single: number | null;
  month: number | null;
  year: number | null;
  /** Tax only on what is above the limit of the year. */
  excess: boolean;
  codePerson: string;
  codeOther: string;
}
export type TdsRules = Record<TdsKind, TdsRule>;
const rule = (rate: string, code: string, limits: Partial<TdsRule> = {}): TdsRule => ({
  person: rate,
  other: rate,
  noPan: '20',
  single: null,
  month: null,
  year: null,
  excess: false,
  codePerson: code,
  codeOther: code,
  ...limits,
});
const rupees = (n: number) => n * 100;
export const TDS_RULES: TdsRules = {
  contract: rule('2', '1024', {
    person: '1',
    codePerson: '1023',
    single: rupees(30_000),
    year: rupees(100_000),
  }),
  professional: rule('10', '1027', { year: rupees(50_000) }),
  technical: rule('2', '1026', { year: rupees(50_000) }),
  director: rule('10', '1028'),
  rent_land: rule('10', '1009', { month: rupees(50_000) }),
  rent_machine: rule('2', '1008', { month: rupees(50_000) }),
  commission: rule('2', '1006', { year: rupees(20_000) }),
  interest: rule('10', '1022', { year: rupees(10_000) }),
  goods: rule('0.1', '1031', { noPan: '5', year: rupees(50_00_000), excess: true }),
  partner: rule('10', '1067', { year: rupees(20_000) }),
};
export const TDS_KIND_NAMES: Record<TdsKind, { name: string; section: string; hint: string }> = {
  contract: {
    name: 'Contract work',
    section: '393(1), 6(i)',
    hint: 'Work, labour, transport, printing, advertising',
  },
  professional: {
    name: 'Professional fees',
    section: '393(1), 6(iii)',
    hint: 'Audit, legal, medical, engineering, consulting',
  },
  technical: {
    name: 'Technical services',
    section: '393(1), 6(iii)',
    hint: 'Technical services that are not professional, call centres',
  },
  director: { name: 'Fees to a director', section: '393(1), 6(iii)', hint: 'Not salary' },
  rent_land: {
    name: 'Rent of land or building',
    section: '393(1), 2(ii)',
    hint: 'Also furniture and fittings',
  },
  rent_machine: { name: 'Rent of machinery', section: '393(1), 2(ii)', hint: 'Machinery, plant, equipment' },
  commission: { name: 'Commission or brokerage', section: '393(1), 1(ii)', hint: 'Not insurance commission' },
  interest: {
    name: 'Interest',
    section: '393(1), 5(iii)',
    hint: 'On loans and deposits, not on securities, not paid by a bank',
  },
  goods: {
    name: 'Purchase of goods',
    section: '393(1), 8(ii)',
    hint: 'Large buyers only; check whether you are one',
  },
  partner: {
    name: 'Payments to a partner',
    section: '393(3), 7',
    hint: 'Salary, commission, interest from the firm',
  },
};

export interface TdsPayment {
  date: string;
  name: string;
  /** Empty when there is none. */
  pan: string;
  /** The ledger or kind of expense, as the books call it. */
  nature: string;
  number: string;
  /** Without GST, when the bill shows GST separately. */
  amount: number;
  tds: number;
  /** When the tax was taken off. The day of the payment, unless the file says otherwise. */
  deducted?: string | null | undefined;
  /** When it was paid to the government. */
  deposited?: string | null | undefined;
}
const PAN = /^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/;
/** A PAN from a PAN or a GSTIN. Its form only: nobody asks the tax office. */
export function readPan(text: string): string {
  const t = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (PAN.test(t)) return t;
  const gstin = t.length === 15 ? repairGstin(t) : null;
  return gstin && PAN.test(gstin.slice(2, 12)) ? gstin.slice(2, 12) : '';
}
/** The fourth letter says what somebody is: P is a person, H a Hindu undivided family. */
export const isPerson = (pan: string) => /^...[PH]/.test(pan);

export type TdsColumn =
  'date' | 'name' | 'pan' | 'gstin' | 'nature' | 'number' | 'amount' | 'tds' | 'deducted' | 'deposited';
export const TDS_COLUMNS: Wanted<TdsColumn>[] = [
  {
    key: 'date',
    label: 'Date of bill or payment',
    required: true,
    names: [
      /^(date|dt)$/,
      /^(invoice|bill|voucher|vch|payment|credit) (date|dt)$/,
      /^(date of )?(payment|credit)/,
    ],
  },
  {
    key: 'name',
    label: 'Payee',
    required: true,
    names: [
      /^(payee|deductee|party|vendor|supplier|name|particulars)( name)?$/,
      /payee|deductee|party|vendor|supplier|particulars|name/,
    ],
  },
  {
    key: 'amount',
    label: 'Amount without GST',
    required: true,
    names: [
      /^(taxable( value| amount| amt)?|amount (paid|credited|without gst|before gst)|amount paid\/credited|assessable (value|amount))$/,
      /^(amount|amt|gross( amount)?|value|expense)$/,
      /amount|value/,
    ],
  },
  { key: 'pan', label: 'PAN', names: [/^pan( no| number)?$|pan of/, /\bpan\b/] },
  { key: 'gstin', label: 'GSTIN, if there is no PAN', names: [/gstin|gst no/] },
  {
    key: 'nature',
    label: 'Kind of expense',
    names: [
      /^(nature( of (payment|expense))?|ledger( name)?|expense( head| ledger)?|account( head)?|head|category)$/,
      /nature|ledger|section|expense head/,
    ],
  },
  {
    key: 'number',
    label: 'Bill number',
    names: [/^(invoice|bill|voucher|vch|doc\w*|ref\w*) (no|number|#)$/, /^(ref\w*|number|no)$/],
  },
  {
    key: 'tds',
    label: 'TDS deducted',
    names: [
      /^(tds|tax deducted)( amount| amt| deducted)?$/,
      /^(tds|tax deducted)(?!.*(date|rate|section|%))/,
    ],
  },
  { key: 'deducted', label: 'Deducted on', names: [/(deduct\w*|tds) (on|date)|date of deduct/] },
  {
    key: 'deposited',
    label: 'Paid to the government on',
    names: [/challan date|deposit\w* (on|date)|date of (deposit|challan)|(tds )?paid on/],
  },
];

export interface TdsRegister {
  payments: TdsPayment[];
  problems: { row: number; message: string }[];
}
export function readTds(rows: Rows, layout: Layout<TdsColumn>): TdsRegister {
  const missing = missingColumns(layout, TDS_COLUMNS);
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const out: TdsRegister = { payments: [], problems: [] };
  rows.slice(layout.header + 1).forEach((r, i) => {
    const row = layout.header + 2 + i;
    const cell = (k: TdsColumn) =>
      layout.columns[k] === undefined ? '' : (r[layout.columns[k]] ?? '').replace(/\s+/g, ' ').trim();
    const name = cell('name').slice(0, 200);
    if (!name || /^(grand |sub ?)?totals?\b/i.test(name)) return;
    const [amount, tds] = [parseAmount(cell('amount')), parseAmount(cell('tds'))];
    if (!cell('date') && !amount && !tds) return; // a heading inside the table
    const problem = (message: string) => void out.problems.push({ row, message });
    const date = parseDay(cell('date'));
    if (!date) return problem(`${name}: the date is missing or unclear.`);
    if (amount === null || tds === null) return problem(`${name}: an amount is not a number.`);
    if (!amount && !tds) return;
    const [typed, gstin] = [cell('pan'), cell('gstin')];
    const pan = readPan(typed) || readPan(gstin);
    if (typed && !readPan(typed)) problem(`${name}: ${typed.slice(0, 15)} does not have the form of a PAN.`);
    const dates = (['deducted', 'deposited'] as const).map((k) => {
      const d = parseDay(cell(k));
      if (cell(k) && !d) problem(`${name}: the date "${cell(k).slice(0, 20)}" is unclear.`);
      return d;
    });
    out.payments.push({
      date,
      name,
      pan,
      nature: cell('nature').slice(0, 120),
      number: cell('number').slice(0, 60),
      amount,
      // Some programs write a deduction with a minus.
      tds: Math.abs(tds) * (amount < 0 ? -1 : 1),
      deducted: dates[0]!,
      deposited: dates[1]!,
    });
  });
  // A payee whose PAN stands in one row has it in all of them.
  const known = Map.groupBy(
    out.payments.filter((p) => p.pan),
    (p) => slug(p.name),
  );
  for (const p of out.payments) {
    const pans = new Set((p.pan ? [] : (known.get(slug(p.name)) ?? [])).map((k) => k.pan));
    if (pans.size === 1) p.pan = [...pans][0]!;
  }
  return out;
}

/** A tax year runs from April to March. 2026 stands for 2026-27. */
export const taxYearOf = (day: string) => Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 4 ? 1 : 0);
export const taxYearName = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
/** Tax of one month has to be paid by the 7th of the next one, that of March by 30 April. */
export function tdsDue(day: string): string {
  const [y, m] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
  if (m === 3) return `${y}-04-30`;
  return m === 12 ? `${y + 1}-01-07` : `${y}-${String(m + 1).padStart(2, '0')}-07`;
}
/** Every calendar month that was begun counts, also the first. */
const monthsFrom = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 60);
const payee = (p: TdsPayment) => p.pan || slug(p.name) || '?';
/** Payments of one kind of expense to one payee: a person says once what they are. */
export const tdsGroup = (p: TdsPayment) => `${payee(p)}|${slug(p.nature)}`;

const WORDS: [TdsKind, RegExp][] = [
  [
    'rent_machine',
    /\b(machine\w*|equipment|plant|vehicle|crane|generator|laptop|computer) (rent|hire|lease)|(rent|hire|lease)\w* (of |for |on )?(machine\w*|equipment|plant|vehicle|crane|generator)/,
  ],
  ['rent_land', /\brent\b|\blease\b|godown|warehouse/],
  ['director', /director/],
  ['partner', /partner/],
  ['commission', /commission|brokerage/],
  ['interest', /interest/],
  [
    'professional',
    /professional|legal|audit|advocate|consult|architect|chartered|doctor|medical fee|retainer/,
  ],
  ['technical', /technical|call cent/],
  [
    'contract',
    /contract|labour|labor|freight|transport|courier|cartage|printing|advert|repair|maintenance|security|housekeeping|catering|job ?work|manpower|cleaning|installation/,
  ],
  ['goods', /^purchases?\b|raw material|goods/],
];
export function suggestTds(p: { nature: string; name: string }): TdsKind | null {
  for (const t of [p.nature, p.name])
    for (const [kind, words] of WORDS) if (words.test(t.toLowerCase())) return kind;
  return null;
}

export interface TdsChoice {
  kind: TdsKind | 'none';
  /** Another rate, for example from a certificate for a lower deduction. */
  rate: string | null;
}
export type TdsStatus = 'choose' | 'short' | 'excess' | 'ok' | 'below' | 'none';
export const TDS_STATUS_NAMES: Record<TdsStatus, string> = {
  choose: 'Kind not chosen',
  short: 'Too little deducted',
  excess: 'Too much deducted',
  ok: 'As expected',
  below: 'Below the limit',
  none: 'No TDS',
};
export const TDS_ACTIONS = {
  deduct: 'Deduct the rest',
  pay: 'Pay to the government',
  ask_pan: 'Ask for the PAN',
  correct: 'Correct the books',
  certificate: 'Ask for the certificate',
  settled: 'Settled',
} as const;
export type TdsAction = keyof typeof TDS_ACTIONS;
export type TdsNotes = Record<string, { action: TdsAction | null; text: string }>;
export interface TdsLine extends TdsPayment {
  group: string;
  /** The amount that tax becomes due on with this payment. It can include earlier payments, once a limit is passed. */
  base: number;
  expected: number;
}
export interface TdsRow {
  key: string;
  status: TdsStatus;
  name: string;
  pan: string;
  kind: TdsKind | 'none' | null;
  suggestion: TdsKind | null;
  groups: string[];
  rate: string | null;
  code: string;
  lines: TdsLine[];
  paid: number;
  base: number;
  expected: number;
  deducted: number;
  /** An estimate for tax that was deducted or paid late, as far as the dates are known. */
  interest: number;
  late: boolean;
}
export interface TdsData {
  rules: TdsRules;
  payments: TdsPayment[];
  choices: Record<string, TdsChoice>;
}
const wholeRupees = (paise: number) => Math.sign(paise) * Math.round(Math.abs(paise) / 100) * 100;

export function checkTds(d: TdsData): TdsRow[] {
  const byRow = new Map<string, { kind: TdsRow['kind']; lines: TdsPayment[] }>();
  for (const p of d.payments) {
    const kind = d.choices[tdsGroup(p)]?.kind ?? null;
    // Once the kind is known, all ledgers of one payee count together for the limits.
    const key = kind ? `${payee(p)}|${kind}` : tdsGroup(p);
    const row = byRow.get(key);
    if (row) row.lines.push(p);
    else byRow.set(key, { kind, lines: [p] });
  }
  const rows = [...byRow].map(([key, { kind, lines: found }]): TdsRow => {
    const lines = [...found].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const first = lines[0]!;
    const groups = [...new Set(lines.map(tdsGroup))];
    const own = groups.map((g) => d.choices[g]?.rate).find(Boolean) ?? null;
    const r = kind && kind !== 'none' ? d.rules[kind] : null;
    const person = isPerson(first.pan);
    const usual = r && (person ? r.person : r.other);
    const rate = !r
      ? null
      : (own ?? (first.pan ? usual! : Number(r.noPan) > Number(usual) ? r.noPan : usual!));
    let total = 0;
    let month = { of: '', total: 0, taxed: 0 };
    let taxed = 0;
    const checked = lines.map((p): TdsLine => {
      const base = (() => {
        if (!r) return 0;
        total += p.amount;
        if (month.of !== p.date.slice(0, 7)) month = { of: p.date.slice(0, 7), total: 0, taxed: 0 };
        month.total += p.amount;
        let due = 0;
        if (r.month !== null) {
          if (month.total > r.month) due = month.total - month.taxed;
        } else if (r.year !== null && total > r.year) due = total - (r.excess ? r.year : 0) - taxed;
        else if (r.single !== null && p.amount > r.single) due = p.amount;
        else if (r.year === null && r.single === null) due = p.amount;
        taxed += due;
        month.taxed += due;
        return due;
      })();
      return { ...p, group: tdsGroup(p), base, expected: rate ? wholeRupees(percentOf(base, rate) ?? 0) : 0 };
    });
    const [paid, base, expected, deducted] = (['amount', 'base', 'expected', 'tds'] as const).map((k) =>
      sumMinor(checked.map((l) => l[k])),
    ) as [number, number, number, number];
    const { interest, late } = interestOn(checked);
    // Each payment may be rounded in another way.
    const near = Math.abs(expected - deducted) <= 100 * Math.max(1, checked.filter((l) => l.expected).length);
    return {
      key,
      status: !kind
        ? 'choose'
        : kind === 'none'
          ? deducted > 0
            ? 'excess'
            : 'none'
          : !near
            ? expected > deducted
              ? 'short'
              : 'excess'
            : expected || deducted
              ? 'ok'
              : 'below',
      name: first.name,
      pan: first.pan,
      kind,
      suggestion: kind ? null : suggestTds(first),
      groups,
      rate,
      code: r ? (person ? r.codePerson : r.codeOther) : '',
      lines: checked,
      paid,
      base,
      expected,
      deducted,
      interest: r ? interest : 0,
      late: r ? late : false,
    };
  });
  const order: TdsStatus[] = ['choose', 'short', 'excess', 'ok', 'below', 'none'];
  return rows.sort(
    (a, b) =>
      order.indexOf(a.status) - order.indexOf(b.status) ||
      Math.abs(b.expected - b.deducted) - Math.abs(a.expected - a.deducted) ||
      a.name.localeCompare(b.name) ||
      (a.key < b.key ? -1 : 1),
  );
}
/** 1% for each month from when the tax was due to its deduction, and 1.5% from the deduction to a late payment. */
function interestOn(lines: TdsLine[]) {
  const due = lines.filter((l) => l.expected > 0).map((l) => ({ date: l.date, left: l.expected }));
  let interest = 0;
  let late = false;
  const add = (amount: number, rate: string, months: number) => {
    interest += (percentOf(amount, rate) ?? 0) * months;
    late = true;
  };
  const taken = lines
    .filter((l) => l.tds > 0)
    .map((l) => ({ on: l.deducted ?? l.date, amount: l.tds, deposited: l.deposited }))
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  for (const t of taken) {
    let left = t.amount;
    for (const x of due) {
      const part = Math.min(left, x.left);
      if (part <= 0) continue;
      if (t.on > x.date) add(part, '1', monthsFrom(x.date, t.on));
      x.left -= part;
      left -= part;
    }
    if (t.deposited && t.deposited > tdsDue(t.on)) add(t.amount, '1.5', monthsFrom(t.on, t.deposited));
  }
  return { interest, late };
}

export function tdsTotals(rows: TdsRow[]) {
  const sum = (f: (r: TdsRow) => number) => sumMinor(rows.map(f));
  return {
    expected: sum((r) => r.expected),
    deducted: sum((r) => r.deducted),
    /** Not set off against too much elsewhere: each payee counts alone. */
    missing: sum((r) => (r.status === 'short' ? r.expected - r.deducted : 0)),
    interest: sum((r) => r.interest),
    open: rows.filter((r) => r.status === 'choose' || r.status === 'short' || r.status === 'excess').length,
  };
}
export interface TdsMonth {
  month: string;
  deducted: number;
  due: string;
  /** Of these, with a day on which it was paid. */
  deposited: number;
  late: number;
}
/** What was deducted in each month, and until when it has to be paid. */
export function tdsMonths(payments: TdsPayment[]): TdsMonth[] {
  const by = new Map<string, TdsMonth>();
  for (const p of payments) {
    if (!p.tds) continue;
    const on = p.deducted ?? p.date;
    const m = by.get(on.slice(0, 7)) ?? {
      month: on.slice(0, 7),
      deducted: 0,
      due: tdsDue(on),
      deposited: 0,
      late: 0,
    };
    m.deducted += p.tds;
    if (p.deposited) m.deposited += p.tds;
    if (p.deposited && p.deposited > m.due) m.late += p.tds;
    by.set(m.month, m);
  }
  return [...by.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

/** A note that was written before the kind was chosen stays with the payee. */
export const tdsNote = (r: TdsRow, notes: TdsNotes) =>
  notes[r.key] ?? r.groups.map((g) => notes[g]).find(Boolean);

const kindName = (k: TdsRow['kind']) => (k === null ? '' : k === 'none' ? 'No TDS' : TDS_KIND_NAMES[k].name);
export function tdsPayeesCsv(rows: TdsRow[], notes: TdsNotes): string {
  return toCsv(
    [
      'Result',
      'Payee',
      'PAN',
      'Kind',
      'Section',
      'Payment code',
      'Rate %',
      'Paid',
      'Tax due on',
      'Should be deducted',
      'Deducted',
      'Difference',
      'Interest (estimate)',
      'Next step',
      'Note',
    ],
    rows.map((r) => {
      const n = tdsNote(r, notes);
      return [
        TDS_STATUS_NAMES[r.status],
        r.name,
        r.pan,
        kindName(r.kind),
        r.kind && r.kind !== 'none' ? TDS_KIND_NAMES[r.kind].section : '',
        r.code,
        r.rate,
        ...[r.paid, r.base, r.expected, r.deducted, r.expected - r.deducted, r.interest].map(minorToText),
        n?.action ? TDS_ACTIONS[n.action] : '',
        n?.text,
      ];
    }),
  );
}
export function tdsPaymentsCsv(rows: TdsRow[]): string {
  return toCsv(
    [
      'Date',
      'Payee',
      'PAN',
      'Bill number',
      'Expense',
      'Kind',
      'Section',
      'Payment code',
      'Amount',
      'Tax due on',
      'Rate %',
      'Should be deducted',
      'Deducted',
      'Deducted on',
      'Due by',
      'Paid to the government on',
    ],
    rows
      .flatMap((r) => r.lines.map((l) => ({ r, l })))
      .sort((a, b) => (a.l.date < b.l.date ? -1 : a.l.date > b.l.date ? 1 : 0))
      .map(({ r, l }) => {
        const on = l.tds ? (l.deducted ?? l.date) : null;
        return [
          l.date,
          l.name,
          l.pan,
          l.number,
          l.nature,
          kindName(r.kind),
          r.kind && r.kind !== 'none' ? TDS_KIND_NAMES[r.kind].section : '',
          r.code,
          minorToText(l.amount),
          minorToText(l.base),
          r.rate,
          minorToText(l.expected),
          minorToText(l.tds),
          on,
          on && tdsDue(on),
          l.deposited,
        ];
      }),
  );
}
export const tdsMonthsCsv = (payments: TdsPayment[]) =>
  toCsv(
    ['Month', 'Deducted', 'Pay by', 'Paid', 'Of it late', 'Still to pay'],
    tdsMonths(payments).map((m) => [
      m.month,
      minorToText(m.deducted),
      m.due,
      minorToText(m.deposited),
      minorToText(m.late),
      minorToText(m.deducted - m.deposited),
    ]),
  );
