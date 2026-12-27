import { z } from 'zod';
import { page } from './schemas.ts';

const LIMIT = 100_000_000_000_000; // paise: the same as MAX_MINOR in @accountskit/accounting
const amount = z.int().min(0).max(LIMIT);
const day = z.iso.date().nullable();
const text = (max: number) => z.string().trim().max(max);
const key = z.string().min(1).max(200);

const gstDoc = z.strictObject({
  gstin: z.string().length(15),
  name: text(200),
  kind: z.enum(['invoice', 'credit', 'debit']),
  number: text(60).min(1),
  date: day,
  taxable: amount,
  igst: amount,
  cgst: amount,
  sgst: amount,
  cess: amount,
  total: amount,
  itc: z.boolean().nullable().optional(),
  reason: text(200).nullable().optional(),
  reverse: z.boolean().optional(),
  filed: day.optional(),
  amended: z.boolean().optional(),
});
const pairs = z.array(z.tuple([key, key])).max(10_000);
export const gstReconciliation = z.strictObject({
  period: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
  /** Differences up to this many paise count as equal. */
  tolerance: z.int().min(0).max(100_00),
  books: z.strictObject({ source: text(200), docs: z.array(gstDoc).max(10_000) }),
  portal: z.strictObject({ source: text(200), docs: z.array(gstDoc).max(10_000) }),
  confirmed: pairs,
  rejected: pairs,
  notes: z.record(
    key,
    z.strictObject({
      action: z.enum(['ask_supplier', 'correct_books', 'later', 'no_credit', 'settled']).nullable(),
      text: text(500),
    }),
  ),
});

/** 400 crore rupees for one entry. The sum of all entries that fit in one paper stays exact in an ordinary number. */
const BANK_LIMIT = 400_000_000_000;
const bankSide = z.strictObject({
  source: text(200),
  opening: z.int().min(-LIMIT).max(LIMIT),
  entries: z
    .array(
      z.strictObject({
        date: z.iso.date(),
        text: text(300),
        ref: text(60),
        /** Above zero: money came in. */
        amount: z
          .int()
          .min(-BANK_LIMIT)
          .max(BANK_LIMIT)
          .refine((n) => n !== 0),
        earlier: z.boolean().optional(),
      }),
    )
    .max(10_000),
});
export const bankReconciliation = z
  .strictObject({
    account: text(80).min(1),
    from: z.iso.date(),
    to: z.iso.date(),
    days: z.int().min(0).max(31),
    bank: bankSide,
    books: bankSide,
    groups: z
      .array(z.strictObject({ bank: z.array(key).max(200), books: z.array(key).max(200) }))
      .max(10_000),
    rejected: pairs,
    notes: z.record(
      key,
      z.strictObject({
        action: z.enum(['enter', 'wait', 'correct', 'ask_bank', 'settled']).nullable(),
        text: text(500),
      }),
    ),
  })
  .refine((d) => d.from <= d.to, 'The first day comes after the last day.');

const rate = z.string().regex(/^\d{1,2}(\.\d{1,3})?$/, 'Enter a rate such as 10 or 0.1.');
const limit = z.int().min(0).max(LIMIT).nullable();
const tdsRule = z.strictObject({
  person: rate,
  other: rate,
  noPan: rate,
  single: limit,
  month: limit,
  year: limit,
  excess: z.boolean(),
  codePerson: text(10),
  codeOther: text(10),
});
const tdsKind = z.enum([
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
]);
const tdsPayment = z.strictObject({
  date: z.iso.date(),
  name: text(200).min(1),
  pan: z.string().regex(/^([A-Z]{5}\d{4}[A-Z])?$/),
  nature: text(120),
  number: text(60),
  amount: z.int().min(-BANK_LIMIT).max(BANK_LIMIT),
  tds: z.int().min(-BANK_LIMIT).max(BANK_LIMIT),
  deducted: day.optional(),
  deposited: day.optional(),
});
export const tdsAssistant = z
  .strictObject({
    /** The first year of a tax year: 2026 for 2026-27. The rules of the Income-tax Act 2025 begin there. */
    year: z.int().min(2026).max(2098),
    source: text(200),
    payments: z.array(tdsPayment).max(10_000),
    rules: z.record(tdsKind, tdsRule),
    /** Somebody compared the rates and limits with the law. */
    checked: z.boolean(),
    choices: z.record(key, z.strictObject({ kind: tdsKind.or(z.literal('none')), rate: rate.nullable() })),
    notes: z.record(
      key,
      z.strictObject({
        action: z.enum(['deduct', 'pay', 'ask_pan', 'correct', 'certificate', 'settled']).nullable(),
        text: text(500),
      }),
    ),
  })
  .refine(
    (d) => d.payments.every((p) => p.date >= `${d.year}-04-01` && p.date <= `${d.year + 1}-03-31`),
    'A payment lies outside the tax year.',
  );

const balance = z.int().min(-LIMIT).max(LIMIT).nullable();
const ledgerPlan = z
  .strictObject({
    do: z.enum(['keep', 'merge', 'change', 'delete']),
    /** The ledger that stays, or the new name. */
    to: text(200).min(1).nullable(),
    group: text(120).min(1).nullable(),
    note: text(500),
  })
  .refine((p) => p.do !== 'merge' || p.to, 'Choose the ledger that stays.')
  .refine((p) => p.do !== 'change' || p.to || p.group, 'Enter a new name or a new group.')
  .refine((p) => p.do === 'change' || !p.group, 'Only a ledger that stays can be moved.');
export const ledgerCleanup = z
  .strictObject({
    source: text(200),
    /** The balances in the list say which ones are credits. */
    sided: z.boolean(),
    ledgers: z
      .array(
        z.strictObject({
          name: text(200).min(1),
          group: text(120),
          main: text(40),
          gstin: text(20),
          pan: text(10),
          opening: balance,
          closing: balance,
          moved: z.boolean().nullable(),
        }),
      )
      .min(1)
      .max(10_000),
    plans: z.record(key, ledgerPlan),
  })
  .refine(
    (d) => new Set(d.ledgers.map((l) => l.name.toLowerCase())).size === d.ledgers.length,
    'A ledger is in the list twice.',
  );

const partySide = z.strictObject({
  source: text(200),
  opening: z.int().min(-LIMIT).max(LIMIT),
  /** The balance that the file itself names, without a side. */
  closing: z.int().min(-LIMIT).max(LIMIT).nullable(),
  entries: z
    .array(
      z.strictObject({
        date: z.iso.date(),
        text: text(300),
        ref: text(60),
        /** Above zero: the party owes us more. */
        amount: z
          .int()
          .min(-BANK_LIMIT)
          .max(BANK_LIMIT)
          .refine((n) => n !== 0),
      }),
    )
    .max(5_000),
});
export const partyReconciliation = z
  .strictObject({
    party: text(120).min(1),
    from: z.iso.date(),
    to: z.iso.date(),
    days: z.int().min(0).max(60),
    tolerance: z.int().min(0).max(100_00),
    ours: partySide,
    theirs: partySide,
    groups: z
      .array(z.strictObject({ ours: z.array(key).min(1).max(100), theirs: z.array(key).min(1).max(100) }))
      .max(5_000),
    rejected: pairs,
    notes: z.record(
      key,
      z.strictObject({
        action: z.enum(['enter', 'correct', 'ask', 'send', 'wait', 'settled']).nullable(),
        text: text(500),
      }),
    ),
  })
  .refine((d) => d.from <= d.to, 'The first day comes after the last day.');

const fileRow = z.int().min(1).max(2_000_000);
export const duplicateInvoices = z
  .strictObject({
    source: text(200),
    side: z.enum(['purchase', 'sales']),
    /** Equal amounts on different days are looked at up to this distance. */
    days: z.int().min(0).max(31),
    docs: z
      .array(
        z.strictObject({
          row: fileRow,
          name: text(200),
          gstin: text(20),
          number: text(60),
          date: day,
          total: z.int().min(-LIMIT).max(LIMIT),
        }),
      )
      .min(1)
      .max(10_000),
    choices: z.record(key, z.strictObject({ do: z.enum(['duplicate', 'separate']), text: text(500) })),
  })
  .refine((d) => new Set(d.docs.map((x) => x.row)).size === d.docs.length, 'A row is in the list twice.');

export const trialBalance = z
  .strictObject({
    source: text(200),
    asOf: z.iso.date(),
    lines: z
      .array(
        z.strictObject({
          name: text(200).min(1),
          group: text(120),
          main: text(40),
          opening: balance,
          closing: balance,
        }),
      )
      .min(1)
      .max(10_000),
    notes: z.record(
      z.string().min(1).max(220),
      z.strictObject({ action: z.enum(['explained', 'correct', 'ask']).nullable(), text: text(500) }),
    ),
  })
  .refine(
    (d) => new Set(d.lines.map((l) => l.name.toLowerCase())).size === d.lines.length,
    'A ledger is in the list twice.',
  );

const registerDoc = z.strictObject({
  row: fileRow,
  date: day,
  name: text(200),
  gstin: text(20),
  number: text(60),
  note: z.boolean(),
  taxable: amount,
  igst: amount,
  cgst: amount,
  sgst: amount,
  cess: amount,
  total: amount.nullable(),
});
export const registerAnalyzer = z
  .strictObject({
    source: text(200),
    side: z.enum(['sales', 'purchase']),
    /** Our own GSTIN. Without it nobody can say which kind of tax is right. */
    gstin: z.string().length(15).or(z.literal('')),
    from: z.iso.date(),
    to: z.iso.date(),
    tolerance: z.int().min(0).max(100_00),
    docs: z.array(registerDoc).min(1).max(10_000),
    /** Corrected values, by line. The values of the file stay in `docs`. */
    fixes: z.record(key, registerDoc.omit({ row: true, note: true }).partial()),
    /** Lines that stay as they are, with the reason. */
    accepted: z.record(key, text(500)),
  })
  .refine((d) => d.from <= d.to, 'The first day comes after the last day.')
  .refine((d) => new Set(d.docs.map((x) => x.row)).size === d.docs.length, 'A row is in the list twice.');

const title = text(120).min(1);
/** What each tool keeps in a working paper. A new assistant tool is one more line. */
export const WORKPAPER_DATA = {
  'gst-reconciliation': gstReconciliation,
  'bank-reconciliation': bankReconciliation,
  'tds-assistant': tdsAssistant,
  'ledger-cleanup': ledgerCleanup,
  'party-reconciliation': partyReconciliation,
  'duplicate-invoices': duplicateInvoices,
  'trial-balance': trialBalance,
  'register-analyzer': registerAnalyzer,
} as const;
export type WorkpaperTool = keyof typeof WORKPAPER_DATA;
export const WORKPAPER_TOOLS = Object.keys(WORKPAPER_DATA) as [WorkpaperTool, ...WorkpaperTool[]];
export type WorkpaperData = { [T in WorkpaperTool]: z.output<(typeof WORKPAPER_DATA)[T]> };

export const createWorkpaper = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('gst-reconciliation'), title, data: gstReconciliation }),
  z.strictObject({ tool: z.literal('bank-reconciliation'), title, data: bankReconciliation }),
  z.strictObject({ tool: z.literal('tds-assistant'), title, data: tdsAssistant }),
  z.strictObject({ tool: z.literal('ledger-cleanup'), title, data: ledgerCleanup }),
  z.strictObject({ tool: z.literal('party-reconciliation'), title, data: partyReconciliation }),
  z.strictObject({ tool: z.literal('duplicate-invoices'), title, data: duplicateInvoices }),
  z.strictObject({ tool: z.literal('trial-balance'), title, data: trialBalance }),
  z.strictObject({ tool: z.literal('register-analyzer'), title, data: registerAnalyzer }),
]);
export const updateWorkpaper = z.strictObject({
  version: z.int(),
  title: title.optional(),
  /** Only the parts that change, for example the notes without the thousands of documents beside them. */
  data: z.record(z.string().max(40), z.unknown()).default({}),
});
export const workpaperVersion = z.strictObject({ version: z.int() });
/** Without a tool, the papers of all tools. */
export const workpaperQuery = page.extend({ tool: z.enum(WORKPAPER_TOOLS).optional() });
export const registerQuery = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  /** Also invoices of suppliers without a GSTIN. */
  all: z.literal('1').optional(),
});

export type WorkpaperStatus = 'open' | 'done';
export interface WorkpaperItem {
  id: string;
  tool: WorkpaperTool;
  title: string;
  status: WorkpaperStatus;
  summary: Record<string, number | string>;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}
export interface WorkpaperDetail<T extends WorkpaperTool = WorkpaperTool> {
  id: string;
  tool: T;
  title: string;
  status: WorkpaperStatus;
  version: number;
  data: WorkpaperData[T];
  events: {
    id: string;
    action: 'created' | 'changed' | 'finished' | 'reopened' | 'exported' | 'deleted';
    actor: string;
    at: string;
  }[];
}
/** Approved invoices as a purchase register. */
export interface InvoiceRegister {
  docs: z.output<typeof gstDoc>[];
  /** Approved invoices of the same days without a supplier GSTIN. */
  unregistered: number;
  /** Invoices of the same days that nobody has approved yet. */
  waiting: number;
}
