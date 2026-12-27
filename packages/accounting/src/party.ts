import { readLedger, type BankEntry } from './bank-reconcile.ts';
import { toCsv } from './csv.ts';
import { minorToText, sumMinor } from './money.ts';
import { daysBetween, type Layout, type Rows } from './sheet.ts';
import type { LedgerColumn } from './bank-reconcile.ts';

/**
 * Compares the ledger of a customer or supplier in our books with the ledger that they keep about us. An amount above
 * zero means that the party owes us more: a sale to them, or a payment by us. Their ledger shows the same thing on the
 * other side, so its sides are turned round when it is read.
 */
export type PartyEntry = Omit<BankEntry, 'earlier'>;
export interface PartySide {
  opening: number;
  entries: PartyEntry[];
}
export interface PartyData {
  ours: PartySide;
  theirs: PartySide;
  /** How many days may lie between the two dates of one entry. */
  days: number;
  /** Differences up to this many paise count as equal. */
  tolerance: number;
  /** Entries that a person put together. */
  groups: { ours: string[]; theirs: string[] }[];
  /** Pairs that a person took apart. */
  rejected: [string, string][];
}
export type PartyStatus = 'match' | 'possible' | 'differs' | 'ours' | 'theirs';
export const PARTY_STATUS_NAMES: Record<PartyStatus, string> = {
  match: 'Agrees',
  possible: 'Possible match',
  differs: 'Amounts differ',
  ours: 'Only in our books',
  theirs: 'Only in theirs',
};
export const PARTY_ACTIONS = {
  enter: 'Enter it in our books',
  correct: 'Correct our books',
  ask: 'Ask them for a copy',
  send: 'Send them a copy',
  wait: 'On its way, look again later',
  settled: 'Settled',
} as const;
export type PartyAction = keyof typeof PARTY_ACTIONS;
export type PartyNotes = Record<string, { action: PartyAction | null; text: string }>;
export type PartyHint = 'number' | 'several' | 'far' | 'unclear' | 'tds' | 'opposite';
export const PARTY_HINTS: Record<PartyHint, string> = {
  number: 'Same document number',
  several: 'Several entries with the same sum, such as part payments',
  far: 'The dates are far apart',
  unclear: 'Another entry has the same amount',
  tds: 'The difference is a usual rate of TDS',
  opposite: 'The other side has this amount in the opposite direction',
};
export interface KeyedPartyEntry extends PartyEntry {
  key: string;
}
export interface PartyRow {
  key: string;
  status: PartyStatus;
  ours: KeyedPartyEntry[];
  theirs: KeyedPartyEntry[];
  /** What we have booked, less what they have booked. */
  difference: number;
  /** A person decided this. */
  chosen: boolean;
  hint: PartyHint | null;
}

export interface PartyTable extends PartySide {
  /** The balance that the file itself names. */
  closing: number | null;
  problems: { row: number; message: string }[];
}
/** `theirs`: the file comes from the other side, so its debit is our credit. */
export function readPartyLedger(rows: Rows, layout: Layout<LedgerColumn>, theirs: boolean): PartyTable {
  const t = readLedger(rows, layout);
  const turn = (n: number) => (theirs && n ? -n : n);
  const entries = t.entries.map((e) => ({ date: e.date, text: e.text, ref: e.ref, amount: turn(e.amount) }));
  const opening = turn(t.opening ?? 0);
  return { entries, opening, closing: t.closing, problems: t.problems };
}
/**
 * Some parties send a print of their books, others a copy of the ledger as it stands with us. More amounts agree one
 * way than the other, and that says which one this file is.
 */
export function sidesAreTurned(ours: PartyEntry[], raw: PartyEntry[]): boolean {
  const have = new Map<number, number>();
  for (const e of ours) have.set(e.amount, (have.get(e.amount) ?? 0) + 1);
  const agree = (sign: number) => {
    const left = new Map(have);
    return raw.filter((e) => {
      const n = left.get(e.amount * sign) ?? 0;
      if (n) left.set(e.amount * sign, n - 1);
      return n > 0;
    }).length;
  };
  return agree(-1) >= agree(1);
}

const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function keyed(list: PartyEntry[], side: 'O' | 'T'): KeyedPartyEntry[] {
  const seen = new Map<string, number>();
  return list.map((e) => {
    const key = `${side} ${e.date}|${e.amount}|${(slug(e.ref) || slug(e.text)).slice(0, 60)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return { ...e, key: n > 1 ? `${key}#${n}` : key };
  });
}
/** Numbers of documents. Letters in front and leading zeros differ between two sets of books, so they do not count. */
function numbersOf(e: PartyEntry): Set<string> {
  const out = new Set<string>();
  for (const [text, least] of [
    [e.ref, 2],
    [e.text, 2],
  ] as const)
    for (const word of text.split(/[\s,;:()]+/)) {
      if (!/\d/.test(word) || /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(word)) continue;
      const all = word.split(/[/\\-]+/).filter((p) => /\d/.test(p));
      // 26-27 inside a number is the financial year.
      const year = (p: string, i: number) =>
        /^(20)?\d\d$/.test(p) &&
        [all[i - 1], all[i + 1]].some(
          (x) => /^(20)?\d\d$/.test(x ?? '') && Math.abs((Number(x) % 100) - (Number(p) % 100)) === 1,
        );
      const parts = all.filter((p, i) => !year(p, i));
      const n = (parts.at(-1) ?? '').replace(/^[a-z]*0*/i, '').toLowerCase();
      if (n.length >= least) out.add(n);
    }
  return out;
}
const TDS = [0.1, 1, 2, 5, 10, 20];
/** 98,000 against 1,00,000 is what a customer pays after deducting 2% TDS. With GST in the total, the rate is lower. */
export const looksLikeTds = (a: number, b: number) => {
  const [low, high] = [Math.abs(a), Math.abs(b)].sort((x, y) => x - y) as [number, number];
  if (!low || low === high) return false;
  return [1, 1.05, 1.12, 1.18, 1.28].some((gst) =>
    TDS.some((r) => Math.abs((high / gst) * (r / 100) - (high - low)) <= 100),
  );
};
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const FAR = 120;

export function reconcileParty(d: PartyData): PartyRow[] {
  const [ours, theirs] = [keyed(d.ours.entries, 'O'), keyed(d.theirs.entries, 'T')];
  const rows: PartyRow[] = [];
  const used = new Set<string>();
  const free = (e: KeyedPartyEntry) => !used.has(e.key);
  const sum = (l: KeyedPartyEntry[]) => sumMinor(l.map((e) => e.amount));
  const add = (
    status: PartyStatus,
    o: KeyedPartyEntry[],
    t: KeyedPartyEntry[],
    hint: PartyHint | null = null,
    chosen = false,
  ) => {
    for (const e of [...o, ...t]) used.add(e.key);
    rows.push({
      key: (o[0] ?? t[0])!.key,
      status,
      ours: o,
      theirs: t,
      difference: sum(o) - sum(t),
      hint,
      chosen,
    });
  };
  const equal = (a: number, b: number) =>
    Math.sign(a) === Math.sign(b) && Math.abs(a - b) <= Math.max(0, d.tolerance);

  // ---- what a person decided
  const [oursAt, theirsAt] = [new Map(ours.map((e) => [e.key, e])), new Map(theirs.map((e) => [e.key, e]))];
  for (const g of d.groups) {
    const o = [...new Set(g.ours)].map((k) => oursAt.get(k));
    const t = [...new Set(g.theirs)].map((k) => theirsAt.get(k));
    if (!o.length || !t.length || [...o, ...t].some((e) => !e || !free(e))) continue;
    const [a, b] = [o as KeyedPartyEntry[], t as KeyedPartyEntry[]];
    add(Math.abs(sum(a) - sum(b)) <= d.tolerance ? 'match' : 'differs', a, b, null, true);
  }
  const apart = new Set(d.rejected.map(([o, t]) => `${o}\n${t}`));
  const allowed = (o: KeyedPartyEntry, t: KeyedPartyEntry) => !apart.has(`${o.key}\n${t.key}`);
  const numbers = new Map([...ours, ...theirs].map((e) => [e.key, numbersOf(e)]));
  const shared = (a: KeyedPartyEntry, b: KeyedPartyEntry) => {
    const n = numbers.get(b.key)!;
    return [...numbers.get(a.key)!].some((x) => n.has(x));
  };

  // ---- one entry on each side: first by number, then by amount and date
  interface Pair {
    o: KeyedPartyEntry;
    t: KeyedPartyEntry;
    gap: number;
    level: 4 | 3 | 2 | 1;
  }
  const pairs: Pair[] = [];
  for (const o of ours.filter(free))
    for (const t of theirs) {
      if (!free(t) || !allowed(o, t) || Math.sign(o.amount) !== Math.sign(t.amount)) continue;
      const gap = Math.abs(daysBetween(o.date, t.date));
      if (gap > FAR) continue;
      const same = equal(o.amount, t.amount);
      const number = shared(o, t);
      if (!same && !number) continue;
      // Two amounts under one number are one document only when they are of one size.
      if (
        !same &&
        Math.min(Math.abs(o.amount), Math.abs(t.amount)) * 2 <
          Math.max(Math.abs(o.amount), Math.abs(t.amount))
      )
        continue;
      pairs.push({ o, t, gap, level: same ? (number ? 4 : gap <= d.days ? 3 : 1) : 2 });
    }
  pairs.sort(
    (p, q) =>
      q.level - p.level ||
      p.gap - q.gap ||
      order(p.o.date, q.o.date) ||
      order(p.o.key, q.o.key) ||
      order(p.t.key, q.t.key),
  );
  const place = (level: number) => {
    const list = pairs.filter((p) => p.level === level);
    for (const p of list) {
      if (!free(p.o) || !free(p.t)) continue;
      const rivals = (k: 'o' | 't') =>
        list.filter((x) => x[k].key === p[k].key && free(x.o) && free(x.t)).length;
      const unclear = level !== 2 && rivals('o') !== rivals('t');
      if (level === 2) add('differs', [p.o], [p.t], looksLikeTds(p.o.amount, p.t.amount) ? 'tds' : 'number');
      else if (level === 1) add('possible', [p.o], [p.t], 'far');
      else if (unclear) add('possible', [p.o], [p.t], 'unclear');
      else add('match', [p.o], [p.t], level === 4 ? 'number' : null);
    }
  };
  place(4);
  place(3);
  place(2);

  // ---- one entry here for two, three or four there: part payments, or one payment for several invoices
  const several = (one: KeyedPartyEntry[], many: KeyedPartyEntry[], oursFirst: boolean) => {
    for (const x of one) {
      if (!free(x)) continue;
      const near = many
        .filter(
          (m) =>
            free(m) &&
            Math.sign(m.amount) === Math.sign(x.amount) &&
            Math.abs(m.amount) < Math.abs(x.amount) &&
            Math.abs(daysBetween(m.date, x.date)) <= Math.max(d.days, 31) &&
            (oursFirst ? allowed(x, m) : allowed(m, x)),
        )
        .slice(0, 24);
      const found: KeyedPartyEntry[][] = [];
      const look = (from: number, left: number, taken: KeyedPartyEntry[]) => {
        for (let i = from; i < near.length && found.length < 2; i++) {
          const rest = left - near[i]!.amount;
          if (rest === 0 && taken.length) found.push([...taken, near[i]!]);
          else if (taken.length < 3 && Math.sign(rest) === Math.sign(left))
            look(i + 1, rest, [...taken, near[i]!]);
        }
      };
      look(0, x.amount, []);
      if (found.length === 1)
        if (oursFirst) add('possible', [x], found[0]!, 'several');
        else add('possible', found[0]!, [x], 'several');
    }
  };
  several(ours, theirs, true);
  several(theirs, ours, false);
  place(1);

  // ---- the rest is on one side only
  const left = { ours: ours.filter(free), theirs: theirs.filter(free) };
  const turned = (e: KeyedPartyEntry, others: KeyedPartyEntry[]) =>
    others.some(
      (o) => o.amount === -e.amount && Math.abs(daysBetween(o.date, e.date)) <= Math.max(d.days, 7),
    );
  for (const e of left.ours) add('ours', [e], [], turned(e, left.theirs) ? 'opposite' : null);
  for (const e of left.theirs) add('theirs', [], [e], turned(e, left.ours) ? 'opposite' : null);
  const ranks: PartyStatus[] = ['differs', 'possible', 'ours', 'theirs', 'match'];
  const day = (r: PartyRow) => (r.ours[0] ?? r.theirs[0])!.date;
  return rows.sort(
    (a, b) =>
      ranks.indexOf(a.status) - ranks.indexOf(b.status) || order(day(a), day(b)) || order(a.key, b.key),
  );
}

export interface PartyBridge {
  ours: number;
  theirs: number;
  difference: number;
  opening: number;
  /** Everything between the two balances, and the entries behind each step. */
  steps: { key: 'opening' | 'ours' | 'theirs' | 'differs' | 'rounding'; amount: number; count: number }[];
}
/** From our balance to theirs. The steps always add up to the difference, because every entry stands in exactly one row. */
export function partyBridge(d: PartyData, rows: PartyRow[]): PartyBridge {
  const closing = (s: PartySide) => s.opening + sumMinor(s.entries.map((e) => e.amount));
  const [ours, theirs] = [closing(d.ours), closing(d.theirs)];
  const opening = d.ours.opening - d.theirs.opening;
  const of = (...s: PartyStatus[]) => rows.filter((r) => s.includes(r.status));
  const part = (key: PartyBridge['steps'][number]['key'], list: PartyRow[]) => ({
    key,
    amount: sumMinor(list.map((r) => r.difference)),
    count: list.length,
  });
  const rounding = of('match', 'possible').filter((r) => r.difference);
  return {
    ours,
    theirs,
    difference: ours - theirs,
    opening,
    steps: [
      { key: 'opening', amount: opening, count: opening ? 1 : 0 },
      part('ours', of('ours')),
      part('theirs', of('theirs')),
      part('differs', of('differs')),
      part('rounding', rounding),
    ],
  };
}
export const PARTY_STEP_NAMES: Record<PartyBridge['steps'][number]['key'], string> = {
  opening: 'Opening balances',
  ours: 'Only in our books',
  theirs: 'Only in their books',
  differs: 'Amounts that differ',
  rounding: 'Small differences',
};
/** What a balance means, in words. */
export const owes = (n: number, party: string) =>
  n > 0 ? `${party} owes you` : n < 0 ? `You owe ${party}` : 'Nothing is owed';

export function partyCsv(rows: PartyRow[], notes: PartyNotes): string {
  const texts = (l: KeyedPartyEntry[], k: 'date' | 'ref' | 'text') => l.map((e) => e[k]).join('; ');
  const total = (l: KeyedPartyEntry[]) => (l.length ? minorToText(sumMinor(l.map((e) => e.amount))) : '');
  return toCsv(
    [
      'Result',
      'Our date',
      'Our number',
      'Our text',
      'Our amount',
      'Their date',
      'Their number',
      'Their text',
      'Their amount',
      'Difference',
      'Remark',
      'Next step',
      'Note',
    ],
    rows.map((r) => [
      PARTY_STATUS_NAMES[r.status],
      texts(r.ours, 'date'),
      texts(r.ours, 'ref'),
      texts(r.ours, 'text'),
      total(r.ours),
      texts(r.theirs, 'date'),
      texts(r.theirs, 'ref'),
      texts(r.theirs, 'text'),
      total(r.theirs),
      minorToText(r.difference),
      r.hint ? PARTY_HINTS[r.hint] : '',
      notes[r.key]?.action ? PARTY_ACTIONS[notes[r.key]!.action!] : '',
      notes[r.key]?.text ?? '',
    ]),
  );
}
/** A page to send to the party: both balances, and what lies between them. */
export function partyStatementCsv(b: PartyBridge, party: string, from: string, to: string): string {
  return toCsv(
    ['Reconciliation', party],
    [
      ['From', from],
      ['To', to],
      ['Balance in our books', minorToText(b.ours)],
      ...b.steps
        .filter((s) => s.count)
        .map((s) => [`Less: ${PARTY_STEP_NAMES[s.key]} (${s.count})`, minorToText(-s.amount)]),
      ['Balance in their books', minorToText(b.theirs)],
      ['Above zero, the party owes us.', ''],
    ],
  );
}
