import { toCsv } from './csv.ts';
import { TALLY_GROUPS, type Ledger } from './ledgers.ts';
import { formatMinor, minorToText, sumMinor } from './money.ts';

/**
 * Reads a trial balance the way a reviewer does: does it balance, what is each part, and which ledgers would one ask
 * about. An unusual balance is a question and not an error, so every finding says what might explain it.
 */
export type TrialLine = Pick<Ledger, 'name' | 'group' | 'main' | 'opening' | 'closing'>;
export type TrialPart = 'asset' | 'liability' | 'income' | 'expense' | 'other';
export const TRIAL_PARTS: Record<TrialPart, string> = {
  asset: 'Assets',
  liability: 'Liabilities and capital',
  income: 'Income',
  expense: 'Expenses',
  other: 'Not grouped',
};
export const TRIAL_FINDINGS = {
  suspense: 'Suspense with a balance',
  cash: 'Cash below zero',
  side: 'Balance on the unusual side',
  still: 'No movement this year',
  same: 'Same balance in two ledgers',
  group: 'Group not known',
} as const;
export type TrialFindingKind = keyof typeof TRIAL_FINDINGS;
export interface TrialFinding {
  key: string;
  kind: TrialFindingKind;
  line: TrialLine;
  /** What the figures show. */
  text: string;
  /** What may well explain it. */
  maybe: string;
}
export const TRIAL_ACTIONS = {
  explained: 'Explained, no change needed',
  correct: 'Needs a correction in the books',
  ask: 'Ask the client',
} as const;
export type TrialAction = keyof typeof TRIAL_ACTIONS;
export type TrialNotes = Record<string, { action: TrialAction | null; text: string }>;

export const trialPart = (l: Pick<TrialLine, 'main'>): TrialPart => TALLY_GROUPS[l.main] ?? 'other';
const side = (n: number) => (n > 0 ? 'debit' : 'credit');
const amountOf = (n: number) => `${formatMinor(Math.abs(n))} ${n > 0 ? 'Dr' : 'Cr'}`;

export function trialTotals(lines: TrialLine[]) {
  const closing = lines.map((l) => l.closing ?? 0);
  const debit = sumMinor(closing.filter((n) => n > 0));
  const credit = -sumMinor(closing.filter((n) => n < 0));
  const parts = Object.fromEntries(
    (Object.keys(TRIAL_PARTS) as TrialPart[]).map((p) => [
      p,
      sumMinor(lines.filter((l) => trialPart(l) === p).map((l) => l.closing ?? 0)),
    ]),
  ) as Record<TrialPart, number>;
  return {
    ledgers: lines.length,
    debit,
    credit,
    difference: debit - credit,
    parts,
    /** Income less expenses, as the books stand. Closing stock and year-end entries are not in it. */
    surplus: -(parts.income + parts.expense),
  };
}
export interface TrialGroup {
  name: string;
  part: TrialPart;
  total: number;
  lines: TrialLine[];
}
export function trialGroups(lines: TrialLine[]): TrialGroup[] {
  const order = Object.keys(TRIAL_PARTS);
  return [...Map.groupBy(lines, (l) => l.main || l.group || 'No group')]
    .map(([name, list]) => ({
      name,
      part: trialPart(list[0]!),
      total: sumMinor(list.map((l) => l.closing ?? 0)),
      lines: [...list].sort((a, b) => Math.abs(b.closing ?? 0) - Math.abs(a.closing ?? 0)),
    }))
    .sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || Math.abs(b.total) - Math.abs(a.total));
}

/** What usually causes a difference of this size. These are places to look, not an answer. */
export function differenceHints(lines: TrialLine[], difference: number): string[] {
  const d = Math.abs(difference);
  if (!d) return [];
  const out: string[] = [];
  const names = (l: TrialLine[]) =>
    l
      .slice(0, 3)
      .map((x) => x.name)
      .join(', ');
  const half =
    d % 2 === 0 ? lines.filter((l) => l.closing !== null && l.closing * Math.sign(difference) === d / 2) : [];
  if (half.length)
    out.push(`Half of it is the balance of ${names(half)}. On the other side, the two columns would agree.`);
  const whole = lines.filter((l) => Math.abs(l.closing ?? 0) === d);
  if (whole.length)
    out.push(
      `It is exactly the balance of ${names(whole)}. Is it in the list twice, or is its counterpart missing?`,
    );
  if (d % 900 === 0)
    out.push(
      'It can be divided by 9. That happens when two figures of an amount are swapped, such as 54 for 45.',
    );
  if (!out.length)
    out.push(
      'No single ledger explains it. Check that the list is complete and that no group total was left in.',
    );
  return out;
}

const UNUSUAL: Record<string, [side: 'debit' | 'credit', text: string, maybe: string]> = {
  'Sundry Debtors': [
    'credit',
    'A customer usually owes you, but here the balance is a credit.',
    'An advance, a credit note, or a receipt booked for the wrong customer.',
  ],
  'Sundry Creditors': [
    'debit',
    'You usually owe a supplier, but here the balance is a debit.',
    'An advance to the supplier, or a bill that has not been entered yet.',
  ],
  'Bank Accounts': [
    'credit',
    'The books say the account is overdrawn.',
    'Cheques that are not presented yet, an overdraft, or a receipt that is missing.',
  ],
  'Fixed Assets': [
    'credit',
    'An asset with a credit balance.',
    'Depreciation in a ledger of its own, or a sale booked against the wrong asset.',
  ],
  'Stock-in-Hand': ['credit', 'Stock below zero.', 'Sales entered before their purchases.'],
  'Sales Accounts': [
    'debit',
    'A sales ledger with a debit balance.',
    'A ledger for returns, or a purchase booked here.',
  ],
  'Purchase Accounts': [
    'credit',
    'A purchase ledger with a credit balance.',
    'A ledger for returns, or a sale booked here.',
  ],
  'Direct Expenses': [
    'credit',
    'An expense with a credit balance.',
    'A refund, a reversal, or an entry on the wrong side.',
  ],
  'Indirect Expenses': [
    'credit',
    'An expense with a credit balance.',
    'A refund, a reversal, or an entry on the wrong side.',
  ],
  'Direct Incomes': [
    'debit',
    'An income with a debit balance.',
    'A reversal, or an entry on the wrong side.',
  ],
  'Indirect Incomes': [
    'debit',
    'An income with a debit balance.',
    'A reversal, or an entry on the wrong side.',
  ],
  'Capital Account': [
    'debit',
    'Capital with a debit balance.',
    'Drawings, or losses that are larger than the capital.',
  ],
  'Loans (Liability)': [
    'debit',
    'A loan you took shows a debit balance.',
    'More was paid back than was booked as received, or interest is not entered yet.',
  ],
  'Secured Loans': [
    'debit',
    'A loan you took shows a debit balance.',
    'More was paid back than was booked as received, or interest is not entered yet.',
  ],
  'Unsecured Loans': [
    'debit',
    'A loan you took shows a debit balance.',
    'More was paid back than was booked as received, or interest is not entered yet.',
  ],
};
export function reviewTrial(lines: TrialLine[]): TrialFinding[] {
  const out: TrialFinding[] = [];
  const add = (kind: TrialFindingKind, line: TrialLine, text: string, maybe: string) =>
    out.push({ key: `${kind}|${line.name.toLowerCase()}`, kind, line, text, maybe });
  // A round balance stands in many ledgers by chance. One with paise in it does not.
  const twins = Map.groupBy(
    lines.filter((l) => l.closing && l.closing % 100_00 !== 0),
    (l) => `${l.main}|${l.closing}`,
  );
  for (const l of lines) {
    const n = l.closing;
    if (!n) continue;
    const odd = UNUSUAL[l.main];
    if (l.main === 'Suspense A/c' || /\bsuspense\b/i.test(l.name))
      add(
        'suspense',
        l,
        `${amountOf(n)} waits to be put where it belongs.`,
        'Receipts and payments that nobody could name when they were entered.',
      );
    else if (l.main === 'Cash-in-Hand') {
      if (n < 0)
        add(
          'cash',
          l,
          'There cannot be less than no cash in the box.',
          'A receipt or a withdrawal that is not entered, or a payment entered twice or on an earlier day.',
        );
    } else if (odd && side(n) === odd[0]) add('side', l, odd[1], odd[2]);
    if (!l.main)
      add(
        'group',
        l,
        l.group ? `“${l.group}” is a group of your own.` : 'The list gives no group for it.',
        'It is left out of assets, liabilities, income and expenses until the group is known.',
      );
    if (
      l.opening !== null &&
      l.opening === n &&
      ['Sundry Debtors', 'Sundry Creditors', 'Loans & Advances (Asset)'].includes(l.main)
    )
      add(
        'still',
        l,
        'The balance is the same as at the start.',
        'An old balance that may no longer be payable or recoverable, or simply no business this year.',
      );
    const twin = (twins.get(`${l.main}|${n}`) ?? []).filter((x) => x !== l);
    if (twin.length && n % 100_00 !== 0)
      add(
        'same',
        l,
        `${twin[0]!.name} has exactly the same balance.`,
        'One party under two names, or a coincidence.',
      );
  }
  const kinds = Object.keys(TRIAL_FINDINGS);
  return out.sort(
    (a, b) =>
      kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
      Math.abs(b.line.closing ?? 0) - Math.abs(a.line.closing ?? 0),
  );
}

export function trialFindingsCsv(found: TrialFinding[], notes: TrialNotes): string {
  return toCsv(
    [
      'Finding',
      'Ledger',
      'Group',
      'Debit',
      'Credit',
      'What the figures show',
      'What may explain it',
      'Decision',
      'Note',
    ],
    found.map((f) => [
      TRIAL_FINDINGS[f.kind],
      f.line.name,
      f.line.group,
      ...sides(f.line.closing),
      f.text,
      f.maybe,
      notes[f.key]?.action ? TRIAL_ACTIONS[notes[f.key]!.action!] : '',
      notes[f.key]?.text ?? '',
    ]),
  );
}
const sides = (n: number | null): [string, string] => [
  n && n > 0 ? minorToText(n) : '',
  n && n < 0 ? minorToText(-n) : '',
];
export function trialBalanceCsv(lines: TrialLine[]): string {
  const t = trialTotals(lines);
  return toCsv(
    ['Part', 'Group', 'Ledger', 'Debit', 'Credit'],
    [
      ...trialGroups(lines).flatMap((g) =>
        g.lines.map((l) => [TRIAL_PARTS[g.part], g.name, l.name, ...sides(l.closing)]),
      ),
      ['', '', 'Total', minorToText(t.debit), minorToText(t.credit)],
    ],
  );
}
