import { toCsv } from './csv.ts';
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
 * Compares a bank statement with the bank ledger in the books. An amount is money of the account holder: above zero it
 * came in, below zero it went out. On the statement that is a credit and a debit; in the books it is the other way round.
 */
export interface BankEntry {
  date: string;
  text: string;
  ref: string;
  amount: number;
  /** Still open from an earlier reconciliation. It is not part of the movement of these days. */
  earlier?: boolean | undefined;
}
export interface BankSide {
  entries: BankEntry[];
  /** The balance before the first of these days. */
  opening: number;
}
export type StatementColumn = 'date' | 'text' | 'ref' | 'out' | 'in' | 'amount' | 'side' | 'balance';
export const STATEMENT_COLUMNS: Wanted<StatementColumn>[] = [
  {
    key: 'date',
    label: 'Date',
    required: true,
    names: [/^(txn|tran\w*|post\w*) (date|dt)$/, /^date$/, /^(value )?(date|dt)$|date/],
  },
  {
    key: 'text',
    label: 'Narration',
    required: true,
    names: [
      /^(narration|description|particulars|remarks|details|transaction (details|remarks|particulars|description))$/,
      /narration|description|particular|remark|detail/,
    ],
  },
  {
    key: 'ref',
    label: 'Cheque or reference number',
    names: [/chq|cheque|^(ref\w*|utr)( no| number)?$/, /\bref|utr|instrument/],
  },
  {
    key: 'out',
    label: 'Money out',
    names: [/^(withdrawals?|debits?|paid out|money out|dr)( amount| amt)?( dr)?$/, /withdraw|debit/],
  },
  {
    key: 'in',
    label: 'Money in',
    names: [/^(deposits?|credits?|paid in|money in|cr)( amount| amt)?( cr)?$/, /deposit|credit/],
  },
  {
    key: 'amount',
    label: 'Amount in one column',
    names: [/^((transaction|txn|tran) )?(amount|amt)$/],
  },
  {
    key: 'side',
    label: 'Dr or Cr beside it',
    names: [/^(dr ?\/? ?cr|cr ?\/? ?dr|debit\/credit|credit\/debit)$/, /^((transaction|txn|tran) )?type$/],
  },
  { key: 'balance', label: 'Balance', names: [/balance/] },
];
export type LedgerColumn = 'date' | 'text' | 'note' | 'cheque' | 'number' | 'kind' | 'debit' | 'credit';
export const LEDGER_COLUMNS: Wanted<LedgerColumn>[] = [
  { key: 'date', label: 'Date', required: true, names: [/^(vch |voucher |entry )?(date|dt)$/, /date/] },
  {
    key: 'text',
    label: 'Particulars',
    required: true,
    names: [/^(particulars|account|party|ledger|description|name)$/, /particular|account|party|description/],
  },
  {
    key: 'debit',
    label: 'Debit',
    required: true,
    names: [/^(debits?|dr|receipts?)( amount| amt)?$/, /debit/],
  },
  {
    key: 'credit',
    label: 'Credit',
    required: true,
    names: [/^(credits?|cr|payments?)( amount| amt)?$/, /credit/],
  },
  { key: 'cheque', label: 'Cheque or reference number', names: [/chq|cheque|instrument|utr/, /^ref/] },
  {
    key: 'number',
    label: 'Voucher number',
    names: [/^(vch|voucher|entry|journal|doc\w*) (no|number|#)$/, /^(no|number)$/],
  },
  { key: 'kind', label: 'Voucher type', names: [/^(vch|voucher|transaction|entry) type$/, /^type$/] },
  { key: 'note', label: 'Narration', names: [/^(narration|notes?|memo|remarks)$/] },
];

export interface AccountTable {
  entries: BankEntry[];
  /** The balances that the file names, or that follow from its balance column. */
  opening: number | null;
  closing: number | null;
  problems: { row: number; message: string }[];
}
const OPENING = /\b(opening bal\w*|brought forward|b\/f)\b/i;
const CLOSING = /\b(closing bal\w*|carried (forward|over)|c\/f)\b/i;
const TOTAL = /^((grand|sub|current|page|statement|closing) ?)?totals?\b/i;
const text = (s: string, max = 300) => s.replace(/\s+/g, ' ').trim().slice(0, max);
/** On a statement, "Cr" is a balance in favour of the account holder. In `parseAmount`, "Cr" is below zero. */
const bankAmount = (s: string) => {
  const n = parseAmount(s);
  return n && /\(?\b(dr|cr)\b\.?\)?$/i.test(s.trim()) ? -n : n;
};

export function readStatement(rows: Rows, layout: Layout<StatementColumn>): AccountTable {
  const c = layout.columns;
  const missing = missingColumns(layout, STATEMENT_COLUMNS);
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const two = c.out !== undefined && c.in !== undefined;
  if (!two && c.amount === undefined)
    throw new FileProblem('Choose the columns for money out and money in, or one column for the amount.');
  const out: AccountTable = { entries: [], opening: null, closing: null, problems: [] };
  type Line = { row: number; entry: BankEntry; balance: number | null };
  let lines: Line[] = [];
  let signs = false;
  const data = rows.slice(layout.header + 1);
  const cellOf = (r: string[], k: StatementColumn) => (c[k] === undefined ? '' : (r[c[k]] ?? '').trim());
  // Some banks write money out with a minus in its own column.
  const outs = two ? data.map((r) => parseAmount(cellOf(r, 'out')) ?? 0).filter((n) => n !== 0) : [];
  const turn = outs.length > 0 && outs.every((n) => n < 0) ? -1 : 1;
  data.forEach((r, i) => {
    const row = layout.header + 2 + i;
    const cell = (k: StatementColumn) => cellOf(r, k);
    const said = text(cell('text'));
    const date = parseDay(cell('date'));
    const balance = cell('balance') ? bankAmount(cell('balance')) : null;
    const whole = r.join(' ');
    let amount: number | null;
    if (two) {
      const [a, b] = [parseAmount(cell('in')), parseAmount(cell('out'))];
      amount = a === null || b === null ? null : a - turn * b;
    } else {
      amount = bankAmount(cell('amount'));
      const side = cell('side').toLowerCase();
      if (/^(d|w)/.test(side)) amount = amount && -Math.abs(amount);
      else if (/^c|^deposit/.test(side)) amount = amount && Math.abs(amount);
      if (/^(d|c|w)/.test(side) || (amount ?? 0) < 0 || /\b(dr|cr)\b/i.test(cell('amount'))) signs = true;
    }
    if (OPENING.test(whole) && !(date && amount && !OPENING.test(said))) {
      out.opening ??= balance ?? (amount || null);
      return;
    }
    if (CLOSING.test(whole) && !(date && amount && !CLOSING.test(said))) {
      out.closing = balance ?? (amount || null);
      return;
    }
    if (!date) {
      if (amount && said && !TOTAL.test(said))
        out.problems.push({ row, message: 'The date is missing or unclear.' });
      // A long narration goes on in the next row.
      else if (said && !amount && balance === null && lines.length && !cell('date') && !TOTAL.test(said)) {
        const e = lines.at(-1)!.entry;
        e.text = text(`${e.text} ${said}`);
      }
      return;
    }
    if (amount === null) return void out.problems.push({ row, message: 'The amount is not a number.' });
    if (amount === 0) return;
    lines.push({ row, balance, entry: { date, text: said, ref: text(cell('ref'), 60), amount } });
  });
  if (!lines.length) return out;

  const all = lines.every((l) => l.balance !== null);
  if (!two && !signs) {
    // One column without a sign: only the balance can say in which direction the money went.
    if (!all || lines.length < 2)
      throw new FileProblem(
        'This file does not say which amounts went out and which came in. Choose the columns.',
      );
  }
  /** How many rows follow from the row before, when the file runs from old to new, or from new to old. */
  const follows = (list: Line[]) =>
    list.filter(
      (l, i) =>
        i > 0 &&
        (two || signs
          ? l.balance! - list[i - 1]!.balance! === l.entry.amount
          : Math.abs(l.balance! - list[i - 1]!.balance!) === Math.abs(l.entry.amount)),
    ).length;
  const back = [...lines].reverse();
  if (all ? follows(back) > follows(lines) : lines[0]!.entry.date > lines.at(-1)!.entry.date) lines = back;
  if (all) {
    if (!two && !signs)
      lines.forEach((l, i) => {
        const before = i ? lines[i - 1]!.balance! : (out.opening ?? null);
        if (before !== null && l.balance! < before) l.entry.amount = -l.entry.amount;
      });
    lines.forEach((l, i) => {
      if (i && l.balance! - lines[i - 1]!.balance! !== l.entry.amount)
        out.problems.push({ row: l.row, message: 'The balance does not follow from the row before.' });
    });
    out.opening = lines[0]!.balance! - lines[0]!.entry.amount;
    out.closing = lines.at(-1)!.balance!;
  }
  out.entries = lines.map((l) => l.entry);
  return out;
}

export function readLedger(rows: Rows, layout: Layout<LedgerColumn>): AccountTable {
  const missing = missingColumns(layout, LEDGER_COLUMNS);
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const out: AccountTable = { entries: [], opening: null, closing: null, problems: [] };
  let last: string | null = null;
  rows.slice(layout.header + 1).forEach((r, i) => {
    const row = layout.header + 2 + i;
    const at = layout.columns;
    const cell = (k: LedgerColumn) => (at[k] === undefined ? '' : (r[at[k]] ?? '').trim());
    // Tally writes "To" or "By" in the column, and the ledger name and the narration in the next one, which has no name.
    let said = cell('text');
    if (/^(to|by|dr|cr)?$/i.test(said) && !rows[layout.header]?.[at.text! + 1]?.trim())
      said = (r[at.text! + 1] ?? '').trim();
    said = said.replace(/^(to|by)\s+(?=\S)/i, '');
    const [debit, credit] = [parseAmount(cell('debit')), parseAmount(cell('credit'))];
    const amount = debit === null || credit === null ? null : debit - credit;
    const whole = r.join(' ');
    if (OPENING.test(whole) && !cell('kind')) {
      out.opening ??= amount;
      return;
    }
    if (CLOSING.test(whole) && !cell('kind')) {
      // Programs write it on its own side, or on the other side so that both columns add up. Only its size is sure.
      out.closing = amount === null ? null : Math.abs(amount);
      return;
    }
    const typed = cell('date');
    const own = parseDay(typed);
    if (own) last = own;
    if (!amount) {
      if (amount === null && (own || cell('kind')))
        out.problems.push({ row, message: 'The amount is not a number.' });
      // The narration of the voucher above.
      else if (said && !typed && !cell('kind') && out.entries.length && !TOTAL.test(said)) {
        const e = out.entries.at(-1)!;
        e.text = text(`${e.text} ${said}`);
      }
      return;
    }
    if (!said && !cell('kind') && !cell('number')) return; // a line with totals
    if (TOTAL.test(said) && !own) return;
    // Within one day, some reports write the date only once.
    const date = own ?? (typed ? null : last);
    if (!date) return void out.problems.push({ row, message: 'The date is missing or unclear.' });
    out.entries.push({
      date,
      text: text([said, cell('note')].filter(Boolean).join(' ')),
      ref: text(cell('cheque') || cell('number'), 60),
      amount,
    });
  });
  return out;
}

/** The days between two dates, with the balance on the evening before. */
export function cutAccount(t: { entries: BankEntry[]; opening: number }, from: string, to: string): BankSide {
  return {
    opening: t.opening + sumMinor(t.entries.filter((e) => e.date < from).map((e) => e.amount)),
    entries: t.entries.filter((e) => e.date >= from && e.date <= to).sort((a, b) => order(a.date, b.date)),
  };
}

export type BankStatus = 'match' | 'possible' | 'bank' | 'books';
export const BANK_STATUS_NAMES: Record<BankStatus, string> = {
  match: 'Matched',
  possible: 'Possible match',
  bank: 'Only on the statement',
  books: 'Only in the books',
};
export const BANK_ACTIONS = {
  enter: 'Enter it in the books',
  wait: 'Wait for the bank',
  correct: 'Correct the books',
  ask_bank: 'Ask the bank',
  settled: 'Settled',
} as const;
export type BankAction = keyof typeof BANK_ACTIONS;
export type BankNotes = Record<string, { action: BankAction | null; text: string }>;
export interface BankChoices {
  /** How many days may lie between the two dates of one payment. */
  days: number;
  /** Entries that a person put together. Both sides must have the same sum. */
  groups: { bank: string[]; books: string[] }[];
  /** Pairs that a person took apart. */
  rejected: [string, string][];
}
export interface KeyedEntry extends BankEntry {
  key: string;
}
export interface BankRow {
  key: string;
  status: BankStatus;
  bank: KeyedEntry[];
  books: KeyedEntry[];
  /** A person decided this. */
  chosen: boolean;
  hint: 'reference' | 'several' | 'far' | 'unclear' | 'opposite' | 'twice' | null;
}
export const BANK_HINTS: Record<NonNullable<BankRow['hint']>, string> = {
  reference: 'Same reference number',
  several: 'Several entries with the same sum',
  far: 'The dates are far apart',
  unclear: 'Another entry has the same amount',
  opposite: 'The other side has this amount in the opposite direction',
  twice: 'The same entry stands in the books again',
};
export interface BankData extends BankChoices {
  bank: BankSide;
  books: BankSide;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 60);
/** A name for each entry that stays the same when the file is downloaded again. */
function keyed(list: BankEntry[], side: 'B' | 'L'): KeyedEntry[] {
  const seen = new Map<string, number>();
  return list.map((e) => {
    const key = `${side} ${e.date}|${e.amount}|${slug(e.ref) || slug(e.text)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return { ...e, key: n > 1 ? `${key}#${n}` : key };
  });
}
const COMMON = new Set(
  'neft imps rtgs transfer payment paid received receipt bank limited private india cheque deposit withdrawal cash from towards being through online account against bill invoice purchase sales'.split(
    ' ',
  ),
);
/** Numbers of cheques and transfers. A voucher number is too short to be one. */
const numbersIn = (t: string) =>
  new Set(
    (t.toUpperCase().match(/[A-Z]{0,6}\d{5,}/g) ?? []).map((x) => x.replace(/^[A-Z]*0*/, '')).filter(Boolean),
  );
const traits = (e: BankEntry) => ({
  own: numbersIn(e.ref),
  numbers: numbersIn(`${e.ref} ${e.text}`),
  words: new Set((e.text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !COMMON.has(w))),
});
const FAR = 90;
/** Days and keys are plain text. Comparing them by the rules of a language would take most of the time. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const meets = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

export function reconcileBank(d: BankData): BankRow[] {
  const [bank, books] = [keyed(d.bank.entries, 'B'), keyed(d.books.entries, 'L')];
  const rows: BankRow[] = [];
  const used = new Set<string>();
  const add = (row: Omit<BankRow, 'key' | 'chosen'>, chosen = false) => {
    for (const e of [...row.bank, ...row.books]) used.add(e.key);
    rows.push({ ...row, chosen, key: (row.bank[0] ?? row.books[0])!.key });
  };
  const free = (e: KeyedEntry) => !used.has(e.key);
  const sum = (l: KeyedEntry[]) => sumMinor(l.map((e) => e.amount));

  // ---- what a person decided. A group that no longer adds up, because a file changed, is dropped.
  const [bankAt, booksAt] = [new Map(bank.map((e) => [e.key, e])), new Map(books.map((e) => [e.key, e]))];
  for (const g of d.groups) {
    const [b, l] = [
      [...new Set(g.bank)].map((k) => bankAt.get(k)),
      [...new Set(g.books)].map((k) => booksAt.get(k)),
    ];
    const members = [...b, ...l];
    if (members.length < 2 || members.some((e) => !e || !free(e))) continue;
    if (sum(b as KeyedEntry[]) !== sum(l as KeyedEntry[])) continue;
    add({ status: 'match', bank: b as KeyedEntry[], books: l as KeyedEntry[], hint: null }, true);
  }
  const apart = new Set(d.rejected.map(([b, l]) => `${b}\n${l}`));
  const allowed = (b: KeyedEntry, l: KeyedEntry) => !apart.has(`${b.key}\n${l.key}`);

  // ---- one entry on each side with the same amount
  const about = new Map([...bank, ...books].map((e) => [e.key, traits(e)]));
  const byAmount = Map.groupBy(books.filter(free), (e) => e.amount);
  interface Pair {
    b: KeyedEntry;
    l: KeyedEntry;
    gap: number;
    level: number;
  }
  const pairs: Pair[] = [];
  const [ofBank, ofBooks] = [new Map<string, Pair[]>(), new Map<string, Pair[]>()];
  for (const b of bank.filter(free))
    for (const l of byAmount.get(b.amount) ?? []) {
      const gap = Math.abs(daysBetween(b.date, l.date));
      if (gap > 2 * FAR || !allowed(b, l)) continue;
      const [x, y] = [about.get(b.key)!, about.get(l.key)!];
      // An account number stands in the text of every payment to one person. Far apart, only a number from the
      // reference column proves that two entries are one payment.
      const proven =
        gap <= d.days ? meets(x.numbers, y.numbers) : meets(x.own, y.numbers) || meets(y.own, x.numbers);
      const level = proven ? 4 : gap <= d.days ? (meets(x.words, y.words) ? 3 : 2) : gap <= FAR ? 1 : 0;
      if (!level) continue;
      const pair = { b, l, gap, level };
      pairs.push(pair);
      for (const [of, e] of [
        [ofBank, b],
        [ofBooks, l],
      ] as const)
        if (of.has(e.key)) of.get(e.key)!.push(pair);
        else of.set(e.key, [pair]);
    }
  pairs.sort(
    (p, q) =>
      q.level - p.level ||
      p.gap - q.gap ||
      order(p.b.date, q.b.date) ||
      order(p.b.key, q.b.key) ||
      order(p.l.key, q.l.key),
  );
  for (const p of pairs) {
    if (!free(p.b) || !free(p.l)) continue;
    // With as many equal entries on one side as on the other, it does not matter which is which.
    const rivals = (l: Pair[]) => l.filter((o) => o.level === p.level && free(o.b) && free(o.l)).length;
    const unclear = rivals(ofBank.get(p.b.key)!) !== rivals(ofBooks.get(p.l.key)!);
    const hint = p.level === 1 ? 'far' : unclear ? 'unclear' : p.level === 4 ? 'reference' : null;
    add({
      status: p.level === 1 || unclear ? 'possible' : 'match',
      bank: [p.b],
      books: [p.l],
      hint,
    });
  }

  // ---- one entry here for two or three there, such as cheques that were paid in together
  const several = (one: KeyedEntry[], many: KeyedEntry[], ok: (o: KeyedEntry, m: KeyedEntry) => boolean) => {
    for (const o of one) {
      if (!free(o)) continue;
      const near = many
        .filter(
          (m) =>
            free(m) &&
            Math.sign(m.amount) === Math.sign(o.amount) &&
            Math.abs(m.amount) < Math.abs(o.amount) &&
            Math.abs(daysBetween(m.date, o.date)) <= d.days &&
            ok(o, m),
        )
        .slice(0, 40);
      const found: KeyedEntry[][] = [];
      for (let i = 0; i < near.length && found.length < 2; i++)
        for (let j = i + 1; j < near.length && found.length < 2; j++) {
          const rest = o.amount - near[i]!.amount - near[j]!.amount;
          if (rest === 0) found.push([near[i]!, near[j]!]);
          else
            for (let k = j + 1; k < near.length && found.length < 2; k++)
              if (near[k]!.amount === rest) found.push([near[i]!, near[j]!, near[k]!]);
        }
      if (found.length !== 1) continue; // with two ways to reach the sum, neither is worth suggesting
      const isBank = o.key.startsWith('B ');
      add({
        status: 'possible',
        bank: isBank ? [o] : found[0]!,
        books: isBank ? found[0]! : [o],
        hint: 'several',
      });
    }
  };
  several(bank, books, allowed);
  several(books, bank, (l, b) => allowed(b, l));

  // ---- the rest is on one side only
  const left = { bank: bank.filter(free), books: books.filter(free) };
  const turned = (e: KeyedEntry, others: KeyedEntry[]) =>
    others.some((o) => o.amount === -e.amount && Math.abs(daysBetween(o.date, e.date)) <= d.days);
  const again = (e: KeyedEntry) =>
    books.some(
      (o) =>
        o.key !== e.key &&
        used.has(o.key) &&
        o.amount === e.amount &&
        o.date === e.date &&
        slug(o.text) === slug(e.text),
    );
  const twice = new Set(left.books.filter(again).map((e) => e.key));
  for (const e of left.bank)
    add({ status: 'bank', bank: [e], books: [], hint: turned(e, left.books) ? 'opposite' : null });
  for (const e of left.books)
    add({
      status: 'books',
      bank: [],
      books: [e],
      hint: turned(e, left.bank) ? 'opposite' : twice.has(e.key) ? 'twice' : null,
    });
  const ranks: BankStatus[] = ['possible', 'bank', 'books', 'match'];
  const day = (r: BankRow) => (r.bank[0] ?? r.books[0])!.date;
  return rows.sort(
    (a, b) =>
      ranks.indexOf(a.status) - ranks.indexOf(b.status) || order(day(a), day(b)) || order(a.key, b.key),
  );
}
/** The note stays with an entry of the books when the bank catches up with it. */
export const bankNote = (r: BankRow, notes: BankNotes) =>
  notes[r.key] ?? r.books.map((e) => notes[e.key]).find(Boolean);

/** From the balance in the books to the balance at the bank. What cannot be explained is the difference. */
export function bankStatement(d: BankData, rows: BankRow[]) {
  const closing = (s: BankSide) =>
    s.opening + sumMinor(s.entries.filter((e) => !e.earlier).map((e) => e.amount));
  const open = rows.filter((r) => r.status !== 'match');
  const [inBank, inBooks] = [open.flatMap((r) => r.bank), open.flatMap((r) => r.books)];
  const part = (l: KeyedEntry[], sign: number) => {
    const entries = l.filter((e) => Math.sign(e.amount) === sign).sort((a, b) => order(a.date, b.date));
    return { entries, total: sumMinor(entries.map((e) => e.amount)) };
  };
  const s = {
    books: closing(d.books),
    /** Paid in the books, and the bank has not paid it. */
    unpaid: part(inBooks, -1),
    /** Received in the books, and not at the bank. */
    uncleared: part(inBooks, 1),
    bankIn: part(inBank, 1),
    bankOut: part(inBank, -1),
    bank: closing(d.bank),
  };
  const calculated = s.books - s.unpaid.total - s.uncleared.total + s.bankIn.total + s.bankOut.total;
  return { ...s, calculated, difference: s.bank - calculated };
}
/** What stays open, for the next month. */
export const openEntries = (rows: BankRow[]) => {
  const plain = ({ key: _k, ...e }: KeyedEntry): BankEntry => ({ ...e, earlier: true });
  const open = rows.filter((r) => r.status !== 'match');
  return { bank: open.flatMap((r) => r.bank.map(plain)), books: open.flatMap((r) => r.books.map(plain)) };
};

export function bankCsv(rows: BankRow[], notes: BankNotes): string {
  const cells = (e: BankEntry | undefined) =>
    e ? [e.date, e.text, e.ref, minorToText(e.amount), e.earlier ? 'Yes' : ''] : Array<null>(5).fill(null);
  const columns = ['date', 'details', 'reference', 'amount', 'from before'];
  return toCsv(
    [
      'No.',
      'Result',
      ...columns.map((c) => `Bank: ${c}`),
      ...columns.map((c) => `Books: ${c}`),
      'Remark',
      'Next step',
      'Note',
    ],
    rows.flatMap((r, n) =>
      Array.from({ length: Math.max(r.bank.length, r.books.length) }, (_, i) => {
        const note = bankNote(r, notes);
        return [
          n + 1,
          BANK_STATUS_NAMES[r.status],
          ...cells(r.bank[i]),
          ...cells(r.books[i]),
          ...(i
            ? [null, null, null]
            : [r.hint && BANK_HINTS[r.hint], note?.action ? BANK_ACTIONS[note.action] : '', note?.text]),
        ];
      }),
    ),
  );
}
export function bankStatementCsv(d: BankData, rows: BankRow[], title: string, to: string): string {
  const s = bankStatement(d, rows);
  const lines: (string | null)[][] = [];
  const line = (what: string, amount: number) => lines.push([what, null, null, null, minorToText(amount)]);
  const list = (what: string, p: { entries: KeyedEntry[]; total: number }, sign: 1 | -1) => {
    line(what, sign * p.total);
    for (const e of p.entries) lines.push([null, e.date, e.text, e.ref, minorToText(sign * e.amount)]);
  };
  line(`Balance in the books on ${to}`, s.books);
  list('Paid in the books, not yet at the bank', s.unpaid, -1);
  list('Received in the books, not yet at the bank', s.uncleared, -1);
  list('Received at the bank, not in the books', s.bankIn, 1);
  list('Paid by the bank, not in the books', s.bankOut, 1);
  line('Calculated balance at the bank', s.calculated);
  line(`Balance on the statement on ${to}`, s.bank);
  line('Difference without an explanation', s.difference);
  return toCsv([title, 'Date', 'Details', 'Reference', 'Amount'], lines);
}
/** The entries that the books lack, in the columns that Statement to Tally reads. */
export function missingInBooksCsv(rows: BankRow[]): string | null {
  const l = rows.filter((r) => r.status === 'bank').flatMap((r) => r.bank);
  if (!l.length) return null;
  return toCsv(
    ['Date', 'Narration', 'Chq/Ref No', 'Withdrawal', 'Deposit'],
    l.map((e) => [
      e.date.split('-').reverse().join('/'),
      e.text,
      e.ref,
      e.amount < 0 ? minorToText(-e.amount) : '',
      e.amount > 0 ? minorToText(e.amount) : '',
    ]),
  );
}
