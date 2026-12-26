import { toCsv } from './csv.ts';
import { isGstin } from './gst.ts';
import { minorToText, sumMinor } from './money.ts';
import { FileProblem, missingColumns, parseAmount, type Layout, type Rows, type Wanted } from './sheet.ts';
import { readPan } from './tds.ts';

/**
 * Goes through a list of ledgers and points at what usually needs cleaning up: the same party twice, a ledger in the
 * wrong group, balances on the unusual side, ledgers that nobody uses. It only suggests. A person decides, and the plan
 * is carried out by hand in the accounting program.
 */
export interface Ledger {
  name: string;
  group: string;
  /** The group of Tally that it belongs to in the end, in Tally's own spelling. Empty when it is not known. */
  main: string;
  gstin: string;
  pan: string;
  /** Paise, a credit is negative. Null when the list does not say. */
  opening: number | null;
  closing: number | null;
  /** Whether it had entries in the time of the list. */
  moved: boolean | null;
}
type Nature = 'asset' | 'liability' | 'expense' | 'income' | 'other';
/** The groups that every company in Tally has. */
export const TALLY_GROUPS: Record<string, Nature> = {
  'Bank Accounts': 'asset',
  'Bank OD A/c': 'liability',
  'Branch / Divisions': 'other',
  'Capital Account': 'liability',
  'Cash-in-Hand': 'asset',
  'Current Assets': 'asset',
  'Current Liabilities': 'liability',
  'Deposits (Asset)': 'asset',
  'Direct Expenses': 'expense',
  'Direct Incomes': 'income',
  'Duties & Taxes': 'liability',
  'Fixed Assets': 'asset',
  'Indirect Expenses': 'expense',
  'Indirect Incomes': 'income',
  Investments: 'asset',
  'Loans & Advances (Asset)': 'asset',
  'Loans (Liability)': 'liability',
  'Misc. Expenses (ASSET)': 'asset',
  Provisions: 'liability',
  'Purchase Accounts': 'expense',
  'Reserves & Surplus': 'liability',
  'Sales Accounts': 'income',
  'Secured Loans': 'liability',
  'Stock-in-Hand': 'asset',
  'Sundry Creditors': 'liability',
  'Sundry Debtors': 'asset',
  'Suspense A/c': 'other',
  'Unsecured Loans': 'liability',
};
const letters = (s: string) =>
  s
    .toLowerCase()
    .replaceAll('&', 'and')
    .replace(/[^\p{L}\p{N}]/gu, '');
const BY_LETTERS = new Map(
  [
    ...Object.keys(TALLY_GROUPS).map((g) => [g, g]),
    ['Expenses (Direct)', 'Direct Expenses'],
    ['Expenses (Indirect)', 'Indirect Expenses'],
    ['Income (Direct)', 'Direct Incomes'],
    ['Income (Indirect)', 'Indirect Incomes'],
    ['Direct Income', 'Direct Incomes'],
    ['Indirect Income', 'Indirect Incomes'],
    ['Bank OCC A/c', 'Bank OD A/c'],
    ['Retained Earnings', 'Reserves & Surplus'],
    ['Suspense Account', 'Suspense A/c'],
    ['Branch Divisions', 'Branch / Divisions'],
  ].map(([a, b]) => [letters(a!), b!]),
);
export const tallyGroup = (text: string) => BY_LETTERS.get(letters(text)) ?? '';

// ---- reading

export type LedgerListColumn =
  'name' | 'group' | 'main' | 'gstin' | 'pan' | 'opening' | 'debit' | 'credit' | 'closing';
export const LEDGER_LIST_COLUMNS: Wanted<LedgerListColumn>[] = [
  {
    key: 'name',
    label: 'Ledger',
    required: true,
    names: [
      /^(ledger|account|name of (the )?ledger|ledger name|account name|particulars|name)$/,
      /ledger|particulars|account|party/,
    ],
  },
  {
    key: 'group',
    label: 'Group',
    names: [/^(group|group name|under|under group|parent|parent group|ledger group)$/, /group|under/],
  },
  { key: 'main', label: 'Main group, for groups of your own', names: [/^(main|primary|tally) group$/] },
  { key: 'gstin', label: 'GSTIN', names: [/gstin|gst (registration )?(no|number)/] },
  { key: 'pan', label: 'PAN', names: [/^pan( no| number)?$|pan of|pan\/it/, /\bpan\b/] },
  { key: 'opening', label: 'Opening balance', names: [/^opening( balance)?$/, /opening/] },
  { key: 'debit', label: 'Debit', names: [/^(debit|dr)( amount| total)?$/, /\bdebit\b/] },
  { key: 'credit', label: 'Credit', names: [/^(credit|cr)( amount| total)?$/, /\bcredit\b/] },
  {
    key: 'closing',
    label: 'Closing balance',
    names: [/^(closing( balance)?|balance|current balance)$/, /closing|balance/],
  },
];
export interface LedgerList {
  ledgers: Ledger[];
  /** The balances say which ones are credits. */
  sided: boolean;
  /** Rows of groups, which are not ledgers. */
  groups: number;
  problems: { row: number; message: string }[];
}
export function readLedgers(rows: Rows, layout: Layout<LedgerListColumn>): LedgerList {
  const missing = missingColumns(layout, LEDGER_LIST_COLUMNS);
  if (missing.length)
    throw new FileProblem(`Choose the column for: ${missing.map((m) => m.label).join(', ')}.`);
  const { columns } = layout;
  const has = (k: LedgerListColumn) => columns[k] !== undefined;
  const out: LedgerList = { ledgers: [], sided: false, groups: 0, problems: [] };
  const twoSides = has('debit') && has('credit');
  /** Debit and credit are the two sides of the balance, not what was booked in the meantime. */
  const balanceInTwo = twoSides && !has('closing') && !has('opening');
  const heads = (rows[layout.header] ?? []).filter((h) => /^(debit|dr)\b/i.test(h.trim()));
  if (twoSides && heads.length > 1)
    out.problems.push({
      row: layout.header + 1,
      message: 'several columns are called Debit and Credit. Check that the right ones are chosen.',
    });
  out.sided = balanceInTwo;
  const seen = new Set<string>();
  const open: { ledger: Ledger; row: number; sum: number }[] = [];
  rows.slice(layout.header + 1).forEach((r, i) => {
    const row = layout.header + 2 + i;
    const cell = (k: LedgerListColumn) => (has(k) ? (r[columns[k]!] ?? '').trim() : '');
    const name = cell('name').slice(0, 200);
    if (!name || /^(grand |sub ?)?totals?$/i.test(name)) return;
    const problem = (message: string) => void out.problems.push({ row, message });
    if (!has('group') && tallyGroup(name)) {
      out.groups++;
      return;
    }
    if (seen.has(name.toLowerCase()))
      return problem(`${name.slice(0, 60)} is in the list twice. Only the first one is used.`);
    const amount = (k: LedgerListColumn) => {
      const text = cell(k);
      if ((k === 'opening' || k === 'closing') && /[-(]\s*[\d₹]|\d\s*\(?(dr|cr)\b/i.test(text))
        out.sided = true;
      return has(k) ? parseAmount(text) : 0;
    };
    const [opening, debit, credit, closing] = [
      amount('opening'),
      amount('debit'),
      amount('credit'),
      amount('closing'),
    ];
    if (opening === null || debit === null || credit === null || closing === null)
      return problem(`${name.slice(0, 60)}: an amount is not a number.`);
    seen.add(name.toLowerCase());
    const sum = opening + Math.abs(debit) - Math.abs(credit);
    const gstin = cell('gstin').toUpperCase().replace(/\s/g, '').slice(0, 20);
    const group = cell('group').slice(0, 120);
    const ledger: Ledger = {
      name,
      group,
      main: tallyGroup(group) || tallyGroup(cell('main')),
      gstin,
      pan: readPan(cell('pan')) || readPan(gstin),
      opening: has('opening') ? opening : null,
      closing: has('closing') ? closing : twoSides ? sum : null,
      moved: twoSides && !balanceInTwo ? debit !== 0 || credit !== 0 : null,
    };
    out.ledgers.push(ledger);
    if (has('opening') && twoSides && has('closing')) open.push({ ledger, row, sum });
  });
  if (out.sided)
    for (const { ledger, row, sum } of open)
      if (sum !== ledger.closing)
        out.problems.push({
          row,
          message: `${ledger.name.slice(0, 60)}: opening balance, debit and credit do not give the closing balance.`,
        });
  if (!out.ledgers.length) throw new FileProblem('No ledger was found in this file.');
  return out;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) =>
  s
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec: string, hex: string, name: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ''; // Tally marks "Primary" with a control sign
    })
    .trim();
/** The list of accounts that Tally exports as XML, as a table. Groups of the company are followed up to Tally's own. */
export function tallyMasters(xml: string): Rows {
  const masters = (tag: string) =>
    [...xml.matchAll(new RegExp(`<${tag}\\s[^>]*?NAME="([^"]*)"[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))].map(
      (m) => ({ name: plain(m[1]!), body: m[2]! }),
    );
  const child = (body: string, tag: string) =>
    plain(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'i').exec(body)?.[1] ?? '');
  const parents = new Map(masters('GROUP').map((g) => [letters(g.name), child(g.body, 'PARENT')]));
  const main = (group: string) => {
    let g = group;
    for (let i = 0; i < 20 && g; i++) {
      const own = tallyGroup(g);
      if (own) return own;
      g = parents.get(letters(g)) ?? '';
    }
    return '';
  };
  /** Tally writes a debit with a minus. */
  const balance = (text: string) => {
    const n = text ? parseAmount(text) : null;
    return n === null ? text : `${minorToText(Math.abs(n))}${n ? (n < 0 ? ' Dr' : ' Cr') : ''}`;
  };
  const ledgers = masters('LEDGER');
  if (!ledgers.length) throw new FileProblem('This XML file has no ledgers. Export the list of accounts.');
  const closing = ledgers.some((l) => child(l.body, 'CLOSINGBALANCE'));
  return [
    [
      'Ledger',
      'Group',
      'Main group',
      'GSTIN',
      'PAN',
      'Opening balance',
      ...(closing ? ['Closing balance'] : []),
    ],
    ...ledgers.map(({ name, body }) => {
      const parent = child(body, 'PARENT');
      return [
        name,
        parent,
        main(parent),
        child(body, 'PARTYGSTIN') || child(body, 'GSTIN'),
        child(body, 'INCOMETAXNUMBER'),
        balance(child(body, 'OPENINGBALANCE')),
        ...(closing ? [balance(child(body, 'CLOSINGBALANCE'))] : []),
      ];
    }),
  ];
}

// ---- what looks wrong

export const LEDGER_FINDINGS = {
  same: 'Same name twice',
  similar: 'Looks like another ledger',
  group: 'Unusual group',
  name: 'Stray signs in the name',
  balance: 'Balance on the unusual side',
  suspense: 'Suspense account with a balance',
  gstin: 'GSTIN is not valid',
  unused: 'Not used',
} as const;
export type LedgerFindingKind = keyof typeof LEDGER_FINDINGS;
export interface LedgerFinding {
  kind: LedgerFindingKind;
  /** One sentence for the person who decides. */
  text: string;
}
export interface LedgerPlan {
  do: 'keep' | 'merge' | 'change' | 'delete';
  /** The ledger that stays, or the new name. */
  to: string | null;
  group: string | null;
  note: string;
}
export const LEDGER_STEPS: Record<LedgerPlan['do'], string> = {
  change: 'Rename or move',
  merge: 'Merge into another ledger',
  delete: 'Delete',
  keep: 'Leave as it is',
};
export type LedgerStatus = 'open' | 'blocked' | 'planned' | 'keep' | 'fine';
export const LEDGER_STATUS_NAMES: Record<LedgerStatus, string> = {
  open: 'To check',
  blocked: 'Not possible',
  planned: 'Planned',
  keep: 'Stays as it is',
  fine: 'Nothing found',
};
export interface LedgerRow {
  ledger: Ledger;
  status: LedgerStatus;
  findings: LedgerFinding[];
  suggestion: LedgerPlan | null;
  /** The suggestion does not need a second look. */
  sure: boolean;
  plan: LedgerPlan | null;
  /** Why the plan cannot be carried out, or what to think of before. */
  warning: string;
}

const LONG: Record<string, string> = {
  private: 'pvt',
  limited: 'ltd',
  company: 'co',
  corporation: 'corp',
  brothers: 'bros',
};
const LEGAL = new Set(['pvt', 'ltd', 'llp', 'co', 'corp', 'inc', 'opc']);
const wordsOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/^\W*(m\/s|messrs)\b\.?/, ' ')
    .replace(/\ba\/c\b|\baccounts?$/g, ' ')
    .replace(/(\p{L})\.(?=\p{L}\b)/gu, '$1') // A.B. Rao, Pvt.Ltd
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && w !== 'and')
    .map((w) => LONG[w] ?? w);
/** One letter more, less or different, or two neighbours the other way round. */
function oneSlip(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, from: number) => x.slice(from);
  return (
    rest(a, i + 1) === rest(b, i + 1) ||
    rest(a, i + 1) === rest(b, i) ||
    rest(a, i) === rest(b, i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2))
  );
}
const place = (l: Ledger) => l.main || letters(l.group);
const PARTIES = new Set(['Sundry Debtors', 'Sundry Creditors']);

/** For each ledger, the better ledgers that seem to be the same one. */
function findTwins(ledgers: Ledger[]) {
  const all = ledgers.map((ledger) => {
    const words = wordsOf(ledger.name);
    return { ledger, words, core: words.filter((w) => !LEGAL.has(w)) };
  });
  type Item = (typeof all)[number];
  const weight = ({ ledger: l }: Item) => [
    l.gstin ? 1 : 0,
    l.moved ? 1 : 0,
    Math.abs(l.closing ?? l.opening ?? 0),
    cleanName(l.name) === l.name ? 1 : 0,
    l.name.length,
  ];
  const better = (a: Item, b: Item) => {
    const [x, y] = [weight(a), weight(b)];
    const i = x.findIndex((v, k) => v !== y[k]);
    return i < 0 ? a.ledger.name < b.ledger.name : x[i]! > y[i]!;
  };
  const twins = new Map<Ledger, Map<Ledger, { sure: boolean; why: string }>>();
  const differ = (a: string, b: string) => a !== '' && b !== '' && a !== b;
  const pair = (a: Item, b: Item, why: string, sure: boolean, mixed = true) => {
    const [x, y] = [a.ledger, b.ledger];
    if (x === y || differ(x.gstin, y.gstin) || differ(x.pan, y.pan)) return;
    const sameGroup = place(x) === place(y);
    if (!sameGroup && !mixed) return;
    const [weak, strong] = better(a, b) ? [y, x] : [x, y];
    const list = twins.get(weak) ?? new Map<Ledger, { sure: boolean; why: string }>();
    twins.set(weak, list);
    if (!list.has(strong)) list.set(strong, { sure: sure && sameGroup, why });
  };
  const bucket = (key: (i: Item) => string[], found: (a: Item, b: Item) => void) => {
    const by = new Map<string, Item[]>();
    for (const i of all)
      for (const k of new Set(key(i))) {
        const list = by.get(k);
        if (list) list.push(i);
        else by.set(k, [i]);
      }
    for (const list of by.values()) {
      if (list.length < 2) continue;
      // Everything is compared with the best one only, so a long list of equals stays short.
      const best = list.reduce((a, b) => (better(b, a) ? b : a));
      for (const i of list) if (i !== best) found(i, best);
    }
  };
  const some = (s: string) => (s ? [s] : []);
  bucket(
    (i) => some(i.words.join('')),
    (a, b) => pair(a, b, 'The names are the same except for signs, spaces or short forms.', true),
  );
  bucket(
    (i) => some(isGstin(i.ledger.gstin) ? i.ledger.gstin : ''),
    (a, b) => pair(a, b, 'Both have the same GSTIN.', false, false),
  );
  bucket(
    (i) => some(i.core.join('')),
    (a, b) => pair(a, b, 'Only the legal form, such as Pvt Ltd, is different.', false, false),
  );
  bucket(
    (i) => (i.core.length > 1 ? [[...i.core].sort().join(' ')] : []),
    (a, b) => pair(a, b, 'The same words in another order.', false, false),
  );
  // Leaving one letter out of one word brings names together that differ by one slip.
  const slips = new Map<string, Item[]>();
  for (const i of all)
    i.core.forEach((w, n) => {
      if (w.length < 4 || w.length > 40 || /\d/.test(w)) return;
      const rest = [...i.core.slice(0, n), '*', ...i.core.slice(n + 1)].join(' ');
      const forms = new Set([w, ...Array.from(w, (_, c) => w.slice(0, c) + w.slice(c + 1))]);
      for (const f of forms) {
        const k = `${rest} ${f}`;
        const list = slips.get(k);
        if (!list) slips.set(k, [i]);
        else if (list.length < 50) list.push(i);
      }
    });
  for (const list of slips.values())
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) {
        const [x, y] = [list[a]!, list[b]!];
        const n = x.core.findIndex((w, k) => w !== y.core[k]);
        const [v, w] = [x.core[n], y.core[n]];
        if (v && w && Math.max(v.length, w.length) >= 5 && oneSlip(v, w))
          pair(x, y, 'The names differ by one letter.', false, false);
      }
  return twins;
}

/** Without signs that were typed or scanned by mistake. */
export function cleanName(name: string): string {
  return (
    name
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s'"`‘’“”.,;:*~_|\-–—]+/, '')
      .replace(/[\s'"`‘’“”,;:*~_|\-–—]+$/, '') || name
  );
}

const set = (words: string) => new Set(words.split(' '));
const FILLER = set(
  'charges charge expenses expense exp fees fee paid cost costs of for on the to general misc miscellaneous sundry office factory shop godown staff vehicle head branch other local monthly',
);
const EXPENSE = set(
  'rent salary salaries wages electricity power telephone mobile internet broadband printing stationery postage courier travel travelling traveling conveyance freight cartage insurance audit legal professional repair repairs maintenance advertisement advertising fuel petrol diesel welfare bonus depreciation bank interest commission brokerage discount water cleaning housekeeping security subscription software hosting packing loading unloading entertainment refreshment tea donation penalty late filing round rounding off bad debts debt written',
);
const RECEIVED = set('received income earned');
const ASSET = set(
  'furniture fixture fixtures computer computers laptop laptops machinery machine machines plant vehicle vehicles car truck building land equipment equipments air conditioner conditioners printer printers mobile phone office factory',
);
const CASH = set('cash petty in hand office main counter');
const SALE = set(
  'sale sales purchase purchases gst igst cgst local interstate inter intra state within outside export exports import imports exempt exempted nil rated zero taxable goods return returns b2b b2c at',
);
const natureOf = (main: string) => TALLY_GROUPS[main];
/** The group where a ledger of this name usually is. Null when it may be right, or nobody can tell from the name. */
export function betterGroup(name: string, main: string): string | null {
  const nature = natureOf(main);
  if (!nature || main === 'Suspense A/c' || nature === 'other') return null;
  const words = wordsOf(name).filter((w) => !/^\d+$/.test(w));
  if (!words.length) return null;
  const only = (...sets: Set<string>[]) => words.every((w) => sets.some((s) => s.has(w)));
  const any = (s: Set<string>) => words.some((w) => s.has(w));
  const one = (r: RegExp) => words.some((w) => r.test(w));
  const result = nature === 'expense' || nature === 'income';
  const party = PARTIES.has(main);

  if (words[0]!.startsWith('sale') && only(SALE)) return main === 'Sales Accounts' ? null : 'Sales Accounts';
  if (words[0]!.startsWith('purchase') && only(SALE))
    return main === 'Purchase Accounts' ? null : 'Purchase Accounts';
  if (words.includes('cash') && only(CASH)) return main === 'Cash-in-Hand' ? null : 'Cash-in-Hand';
  if (one(/^(cgst|sgst|igst|utgst|gst|tds|tcs)$/) && !any(FILLER) && !any(EXPENSE) && !one(/^consult/))
    return result || party ? 'Duties & Taxes' : null;
  // What is still to be paid or received is no longer an expense or an income.
  if (one(/^(payable|outstanding)$/)) return result ? 'Current Liabilities' : null;
  if (one(/^(receivable|prepaid)$/)) return result ? 'Current Assets' : null;
  if (any(RECEIVED) && only(EXPENSE, FILLER, RECEIVED))
    return nature === 'income' ? null : 'Indirect Incomes';
  if (any(EXPENSE) && only(EXPENSE, FILLER)) {
    if (nature === 'expense' || main === 'Misc. Expenses (ASSET)') return null;
    // Rent, interest, commission and discounts are also received.
    if (nature === 'income' && one(/^(rent|interest|commission|brokerage|discount|round|rounding)$/))
      return null;
    return 'Indirect Expenses';
  }
  if (any(ASSET) && only(ASSET) && !words.every((w) => w === 'office' || w === 'factory' || w === 'mobile'))
    return result ? 'Fixed Assets' : null;
  if (one(/^bank$/) && result && !any(EXPENSE_WITHOUT_BANK) && !any(FILLER) && !any(RECEIVED))
    return 'Bank Accounts';
  if (one(/^(capital|drawings?)$/) && words.length <= 4 && (result || party)) return 'Capital Account';
  return null;
}
const EXPENSE_WITHOUT_BANK = new Set([...EXPENSE].filter((w) => w !== 'bank'));

function oddBalance(l: Ledger): string {
  const c = l.closing;
  if (!c || /return|discount|depreciation|round|rebate/i.test(l.name)) return '';
  if (l.main === 'Cash-in-Hand' && c < 0)
    return 'Cash is below zero. A receipt is missing, or a payment was entered twice.';
  if (l.main === 'Sundry Debtors' && c < 0)
    return 'You owe this customer: an advance, or a receipt without its bill.';
  if (l.main === 'Sundry Creditors' && c > 0)
    return 'This supplier owes you: an advance, or a payment without its bill.';
  const nature = natureOf(l.main);
  if (nature === 'expense' && c < 0) return 'An expense with a credit balance.';
  if (nature === 'income' && c > 0) return 'An income with a debit balance.';
  return '';
}
/** Tally makes these itself, and they cannot be deleted. */
const OWN = new Set(['cash', 'profitandlossac', 'profitandloss']);

const id = (name: string) => name.toLowerCase();
const planned = (d: Pick<LedgerCheck, 'plans'>, name: string) =>
  Object.hasOwn(d.plans, name) ? d.plans[name] : undefined;
/** The newest list already has the new name and the new group. */
const carriedOut = (l: Ledger, p: LedgerPlan | undefined) =>
  p?.do === 'change' && (!p.to || p.to === l.name) && (!p.group || letters(p.group) === letters(l.group));
/** What is planned for a ledger and not done yet. */
const planFor = (d: Pick<LedgerCheck, 'plans'>, l: Ledger) => {
  const p = planned(d, l.name);
  return carriedOut(l, p) ? undefined : p;
};
export interface LedgerCheck {
  ledgers: Ledger[];
  sided: boolean;
  plans: Record<string, LedgerPlan>;
}
/** Only the findings. They follow from the list alone, so they are not calculated again after each decision. */
export function findLedgerProblems(
  ledgers: Ledger[],
  sided: boolean,
): Pick<LedgerRow, 'ledger' | 'findings' | 'suggestion' | 'sure'>[] {
  const twins = findTwins(ledgers);
  return ledgers.map((l) => {
    const findings: LedgerFinding[] = [];
    const add = (kind: LedgerFindingKind, text: string) => void findings.push({ kind, text });
    const near = [...(twins.get(l) ?? [])].sort((a, b) => Number(b[1].sure) - Number(a[1].sure));
    for (const [other, { sure, why }] of near.slice(0, 3)) {
      const both =
        PARTIES.has(l.main) && PARTIES.has(other.main) && l.main !== other.main
          ? ' One is a customer and the other a supplier.'
          : '';
      add(sure ? 'same' : 'similar', `${other.name}: ${why}${both}`);
    }
    const group = betterGroup(l.name, l.main);
    if (group) add('group', `It is in ${l.group || l.main}. A name like this is usually in ${group}.`);
    const clean = cleanName(l.name);
    if (clean !== l.name) add('name', `Without them: ${clean}`);
    if (l.gstin && !isGstin(l.gstin)) add('gstin', `Check ${l.gstin} for a typing mistake.`);
    const suspense = l.main === 'Suspense A/c' || /\bsuspense\b/i.test(l.name);
    if (suspense && l.closing)
      add('suspense', 'Find out what these entries are, and book them where they belong.');
    const odd = sided && !suspense && !group ? oddBalance(l) : '';
    if (odd) add('balance', odd);
    const unused = l.moved === false && !l.closing && !l.opening && !OWN.has(letters(l.name));
    if (unused) add('unused', 'No balance, and no entries in the time of this list.');

    const plan = (p: Partial<LedgerPlan> & Pick<LedgerPlan, 'do'>): LedgerPlan => ({
      to: null,
      group: null,
      note: '',
      ...p,
    });
    const first = near[0];
    const suggestion = first?.[1].sure
      ? plan({ do: 'merge', to: first[0].name })
      : unused
        ? plan({ do: 'delete' })
        : first
          ? plan({ do: 'merge', to: first[0].name })
          : group || clean !== l.name
            ? plan({ do: 'change', to: clean !== l.name ? clean : null, group })
            : null;
    const sure = suggestion?.do === 'merge' ? first![1].sure : suggestion?.do === 'change' && !group;
    return { ledger: l, findings, suggestion, sure };
  });
}

/** Whether the plans fit together. A plan that is not possible is left out, and the others are checked again. */
function checkPlans(d: LedgerCheck) {
  const { ledgers } = d;
  const by = new Map(ledgers.map((l) => [id(l.name), l]));
  const blocked = new Map<string, string>();
  const planOf = (l: Ledger) => (blocked.has(l.name) ? undefined : planFor(d, l));
  for (const l of ledgers)
    if (planFor(d, l)?.do === 'delete') {
      if (l.closing || l.opening || l.moved)
        blocked.set(l.name, 'It has a balance or entries. Merge it, or move them first.');
      else if (OWN.has(letters(l.name))) blocked.set(l.name, 'Tally needs this ledger.');
    }
  /** Where the entries of a ledger end up. */
  const end = (l: Ledger): Ledger | string => {
    let at = l;
    for (const seen = new Set<Ledger>(); ;) {
      const p = planOf(at);
      if (p?.do === 'delete') return at === l ? l : `${at.name} is going to be deleted.`;
      if (p?.do !== 'merge') return at;
      seen.add(at);
      const next = by.get(id(p.to ?? ''));
      if (!next) return `${p.to || 'The other ledger'} is not in this list.`;
      if (seen.has(next)) return 'These ledgers are merged into each other. One of them has to stay.';
      at = next;
    }
  };
  for (let again = true; again;) {
    again = false;
    const block = (l: Ledger, why: string) => {
      blocked.set(l.name, why);
      again = true;
    };
    for (const l of ledgers) {
      if (planOf(l)?.do !== 'merge') continue;
      const to = end(l);
      if (typeof to === 'string') block(l, to);
    }
    if (again) continue;
    const names = new Map<string, Ledger[]>();
    for (const l of ledgers) {
      const p = planOf(l);
      if (p?.do === 'merge' || p?.do === 'delete') continue;
      const name = id((p?.do === 'change' && p.to) || l.name);
      names.set(name, [...(names.get(name) ?? []), l]);
    }
    for (const list of names.values())
      if (list.length > 1)
        for (const l of list)
          if (planOf(l)?.do === 'change' && planOf(l)!.to && !again)
            block(l, `There is already a ledger called ${planOf(l)!.to}. Merge the two instead.`);
  }
  return { blocked, end: (l: Ledger) => end(l) as Ledger, planOf };
}
const differentParty = (a: Ledger, b: Ledger) =>
  (a.gstin !== '' && b.gstin !== '' && a.gstin !== b.gstin && 'They have different GSTINs.') ||
  (place(a) !== place(b) &&
    `They are in different groups: ${a.group || 'not known'} and ${b.group || 'not known'}.`) ||
  '';

export function planLedgers(d: LedgerCheck, found = findLedgerProblems(d.ledgers, d.sided)): LedgerRow[] {
  const { blocked, end } = checkPlans(d);
  const rows = found.map((f): LedgerRow => {
    const plan = planFor(d, f.ledger) ?? null;
    const no = blocked.get(f.ledger.name);
    const warning =
      no ??
      (plan?.do === 'merge'
        ? differentParty(f.ledger, end(f.ledger))
        : plan?.do === 'delete' && f.ledger.moved === null
          ? 'The list does not say whether it has entries.'
          : '');
    return {
      ...f,
      plan,
      warning,
      status: no
        ? 'blocked'
        : plan
          ? plan.do === 'keep'
            ? 'keep'
            : 'planned'
          : f.findings.length
            ? 'open'
            : 'fine',
    };
  });
  const order: LedgerStatus[] = ['blocked', 'open', 'planned', 'keep', 'fine'];
  const kinds = Object.keys(LEDGER_FINDINGS);
  const first = (r: LedgerRow) => (r.findings[0] ? kinds.indexOf(r.findings[0].kind) : 99);
  const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;
  return rows.sort(
    (a, b) =>
      order.indexOf(a.status) - order.indexOf(b.status) ||
      first(a) - first(b) ||
      compare(a.ledger.name, b.ledger.name),
  );
}
export interface LedgerAfter {
  name: string;
  group: string;
  gstin: string;
  closing: number | null;
  /** The ledgers that were merged into it. */
  from: string[];
}
/** The list as it should look when the plan has been carried out. Merging never changes the sum of all balances. */
export function ledgersAfter(d: LedgerCheck): LedgerAfter[] {
  const { end, planOf } = checkPlans(d);
  const after = new Map<Ledger, LedgerAfter & { parts: (number | null)[] }>();
  for (const l of d.ledgers) {
    const p = planOf(l);
    if (p?.do === 'merge' || p?.do === 'delete') continue;
    after.set(l, {
      name: (p?.do === 'change' && p.to) || l.name,
      group: (p?.do === 'change' && p.group) || l.group,
      gstin: l.gstin,
      closing: l.closing,
      from: [],
      parts: [l.closing],
    });
  }
  for (const l of d.ledgers) {
    if (planOf(l)?.do !== 'merge') continue;
    const to = after.get(end(l))!;
    to.from.push(l.name);
    to.gstin ||= l.gstin;
    to.parts.push(l.closing);
  }
  return [...after.values()].map(({ parts, ...a }) => ({
    ...a,
    // Amounts that do not say which side they are on cannot be added up.
    closing:
      parts.length === 1
        ? a.closing
        : parts.includes(null) || (!d.sided && parts.filter(Boolean).length > 1)
          ? null
          : sumMinor(parts as number[]),
  }));
}
export function ledgerTotals(d: LedgerCheck, rows: LedgerRow[]) {
  const count = (s: LedgerStatus) => rows.filter((r) => r.status === s).length;
  const gone = rows.filter(
    (r) => r.status === 'planned' && (r.plan!.do === 'merge' || r.plan!.do === 'delete'),
  ).length;
  const names = new Map(d.ledgers.map((l) => [l.name, l]));
  return {
    ledgers: rows.length,
    open: count('open') + count('blocked'),
    planned: count('planned'),
    after: rows.length - gone,
    /** Plans for ledgers that the newest list does not have any more, or has as planned. */
    done: Object.entries(d.plans).filter(([n, p]) => {
      const l = names.get(n);
      return l ? carriedOut(l, p) : p.do !== 'keep';
    }).length,
  };
}

// ---- files

const money = (n: number | null) => (n === null ? '' : minorToText(n));
/** What to do in the accounting program, in an order that works: first names and groups, then merging, then deleting. */
export function ledgerPlanCsv(rows: LedgerRow[]): string {
  const order: LedgerPlan['do'][] = ['change', 'merge', 'delete'];
  const list = rows
    .filter((r) => r.status === 'planned')
    .sort((a, b) => order.indexOf(a.plan!.do) - order.indexOf(b.plan!.do));
  return toCsv(
    [
      'What to do',
      'Ledger',
      'Group',
      'GSTIN',
      'Balance (credit with minus)',
      'New name',
      'New group',
      'Merge into',
      'What was found',
      'Think of',
      'Note',
    ],
    list.map(({ ledger: l, plan, findings, warning }) => {
      const p = plan!;
      return [
        p.do === 'change'
          ? p.to && p.group
            ? 'Rename and move'
            : p.to
              ? 'Rename'
              : 'Move'
          : p.do === 'merge'
            ? 'Merge'
            : 'Delete',
        l.name,
        l.group,
        l.gstin,
        money(l.closing),
        p.do === 'change' ? p.to : '',
        p.group,
        p.do === 'merge' ? p.to : '',
        findings.map((f) => `${LEDGER_FINDINGS[f.kind]}. ${f.text}`).join(' '),
        warning,
        p.note,
      ];
    }),
  );
}
export const ledgersAfterCsv = (d: LedgerCheck) =>
  toCsv(
    ['Ledger', 'Group', 'GSTIN', 'Closing balance (credit with minus)', 'Merged from'],
    ledgersAfter(d).map((l) => [l.name, l.group, l.gstin, money(l.closing), l.from.join('; ')]),
  );
/** What is still open, for somebody who works with the list and not in AccountsKit. */
export const ledgerFindingsCsv = (rows: LedgerRow[]) =>
  toCsv(
    ['Result', 'Ledger', 'Group', 'GSTIN', 'Balance (credit with minus)', 'What was found', 'Note'],
    rows
      .filter((r) => r.findings.length || r.plan)
      .map((r) => [
        LEDGER_STATUS_NAMES[r.status],
        r.ledger.name,
        r.ledger.group,
        r.ledger.gstin,
        money(r.ledger.closing),
        [
          ...r.findings.map((f) => `${LEDGER_FINDINGS[f.kind]}. ${f.text}`),
          ...(r.warning ? [r.warning] : []),
        ].join(' '),
        r.plan?.note ?? '',
      ]),
  );
