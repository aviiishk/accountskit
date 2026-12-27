/**
 * What the demonstrations on the website show. The files are made up; everything that is found in them comes from the
 * tools' own code, which runs once, when the site is built. tests/unit/website-demos.test.ts guards the story they tell.
 */
import {
  bankStatement,
  checkRegister,
  checkTds,
  DEFAULT_LEDGERS,
  differenceHints,
  findDuplicates,
  guessLayout,
  invoiceEntries,
  invoiceVoucher,
  INVOICE_LIST_COLUMNS,
  LEDGER_COLUMNS,
  LEDGER_LIST_COLUMNS,
  ledgersAfter,
  parseCsv,
  partyBridge,
  planLedgers,
  readInvoiceList,
  readLedgers,
  readPartyLedger,
  readRegisterLines,
  reconcileBank,
  reconcileGst,
  reconcileParty,
  registerColumns,
  reviewTrial,
  tallyVouchers,
  TDS_RULES,
  trialGroups,
  trialTotals,
  type BankEntry,
  type GstDoc,
  type InvoiceData,
  type Ledger,
  type TdsPayment,
  type Wanted,
} from '@accountskit/accounting';
import {
  DUPLICATES,
  PARTY_OURS,
  PARTY_THEIRS,
  REGISTER,
  SAMPLE_GSTIN,
  TRIAL,
} from '@accountskit/accounting/samples';

const paise = (rupees: number) => Math.round(rupees * 100);
function open<K extends string>(text: string, wanted: Wanted<K>[]) {
  const rows = parseCsv(text);
  return [rows, guessLayout(rows, wanted)] as const;
}
const format = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Paise as rupees with two places, without a sign. */
export const rs = (minor: number) => format.format(Math.abs(minor) / 100);
export const day = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });

// 02
export const INVOICE: InvoiceData = {
  supplierName: 'Sahyadri Stationers',
  supplierGstin: SAMPLE_GSTIN.sahyadri,
  buyerGstin: SAMPLE_GSTIN.own,
  invoiceNumber: 'SS/26-27/0148',
  invoiceDate: '2026-11-02',
  dueDate: null,
  placeOfSupply: '27',
  currency: 'INR',
  lines: [
    ['Copier paper, A4', '40', '285', 11_400],
    ['Box files', '50', '62', 3_100],
    ['Stapler pins', '60', '20', 1_200],
  ].map(([description, quantity, unitPrice, amount]) => ({
    description: String(description),
    hsn: null,
    quantity: String(quantity),
    unit: null,
    unitPrice: String(unitPrice),
    amount: paise(Number(amount)),
    gstRate: '18',
    ledger: 'Printing and Stationery',
  })),
  taxable: paise(15_700),
  cgst: paise(1_413),
  sgst: paise(1_413),
  igst: 0,
  cess: 0,
  roundOff: 0,
  total: paise(18_526),
  supplierLedger: null,
  purchaseLedger: null,
  note: null,
};
export const INVOICE_ENTRIES = invoiceEntries(INVOICE, DEFAULT_LEDGERS);
/** The voucher as Tally imports it. */
export const VOUCHER_XML = tallyVouchers([invoiceVoucher('demo-0148', INVOICE, DEFAULT_LEDGERS)]);

// 03
const doc = (name: string, gstin: string, number: string, date: string, taxable: number, tax: number) => {
  const here = gstin.startsWith('27'); // the same state as the buyer
  return {
    gstin,
    name,
    kind: 'invoice',
    number,
    date,
    taxable: paise(taxable),
    igst: here ? 0 : paise(tax),
    cgst: here ? paise(tax / 2) : 0,
    sgst: here ? paise(tax / 2) : 0,
    cess: 0,
    total: paise(taxable + tax),
  } satisfies GstDoc;
};
export const GST = reconcileGst(
  [
    doc('Sahyadri Stationers', SAMPLE_GSTIN.sahyadri, 'SS/26-27/0148', '2026-11-02', 15_700, 2_826),
    doc('Lotus Pharmacy', SAMPLE_GSTIN.lotus, 'LP 318', '2026-11-12', 2_700, 486),
    doc('Godavari Transport Co', SAMPLE_GSTIN.godavari, 'GT-1902', '2026-11-03', 36_000, 6_480),
    doc('Nandi Packaging', SAMPLE_GSTIN.nandi, '771', '2026-11-06', 55_000, 9_900),
  ],
  [
    doc('Sahyadri Stationers', SAMPLE_GSTIN.sahyadri, 'ss 26-27 0148', '2026-11-02', 15_700, 2_826),
    doc('Lotus Pharmacy', SAMPLE_GSTIN.lotus, 'LP/318', '2026-11-12', 2_700, 324),
    doc('Godavari Transport Co', SAMPLE_GSTIN.godavari, 'GT-1902', '2026-11-03', 36_000, 6_480),
    doc('Kaveri Textiles', SAMPLE_GSTIN.kaveri, 'KT/2204', '2026-11-19', 18_000, 3_240),
  ],
  { tolerance: 100, confirmed: [], rejected: [] },
);

// 04
const entry = (date: string, text: string, ref: string, amount: number): BankEntry => ({
  date,
  text,
  ref,
  amount: paise(amount),
});
const BANK_DATA = {
  days: 5,
  groups: [],
  rejected: [] as [string, string][],
  books: {
    opening: paise(3_12_400),
    entries: [
      entry('2026-11-04', 'Kaveri Textiles', 'UTR 5512044', 1_18_000),
      entry('2026-11-11', 'Rent, November', '004120', -45_000),
      entry('2026-11-28', 'Godavari Transport Co', '004123', -42_480),
      entry('2026-11-30', 'Lotus Pharmacy, cheque', '771204', 26_550),
    ],
  },
  bank: {
    opening: paise(3_12_400),
    entries: [
      entry('2026-11-04', 'NEFT CR KAVERI TEXTILES', 'UTR 5512044', 1_18_000),
      entry('2026-11-12', 'CHQ PAID 004120', '004120', -45_000),
      entry('2026-11-18', 'SMS CHGS INCL GST', '', -17.7),
      entry('2026-11-30', 'INT PD 01-09 TO 30-11', '', 1_842),
    ],
  },
};
export const BANK_ROWS = reconcileBank(BANK_DATA);
export const BANK = bankStatement(BANK_DATA, BANK_ROWS);

// 05
const bill = (date: string, number: string, amount: number): TdsPayment => ({
  date,
  name: 'Godavari Transport Co',
  pan: 'AAFCG5520K',
  nature: 'Freight',
  number,
  amount: paise(amount),
  tds: 0,
});
export const TDS = checkTds({
  rules: TDS_RULES,
  payments: [
    bill('2026-04-14', 'GT-1611', 21_500),
    bill('2026-05-19', 'GT-1688', 18_200),
    bill('2026-06-22', 'GT-1744', 26_800),
    bill('2026-07-16', 'GT-1790', 24_300),
    bill('2026-08-12', 'GT-1833', 28_400),
  ],
  choices: { 'AAFCG5520K|freight': { kind: 'contract', rate: null } },
})[0]!;
export const TDS_LIMIT = TDS_RULES.contract.year!;

// 06
const ledger = (name: string, closing: number, group = 'Sundry Creditors', gstin = ''): Ledger => ({
  name,
  group,
  main: group,
  gstin,
  pan: '',
  opening: 0,
  closing: paise(closing),
  moved: true,
});
const LEDGER_LIST = [
  ledger('Rao Traders', -84_300, 'Sundry Creditors', SAMPLE_GSTIN.sahyadri),
  ledger('M/s RAO TRADERS', -12_650),
  ledger('Rao Trader', 6_200),
];
const first = planLedgers({ ledgers: LEDGER_LIST, sided: true, plans: {} });
const PLANS = Object.fromEntries(
  first.filter((r) => r.suggestion?.do === 'merge').map((r) => [r.ledger.name, r.suggestion!]),
);
export const LEDGERS = first;
export const LEDGER_AFTER = ledgersAfter({ ledgers: LEDGER_LIST, sided: true, plans: PLANS });

// 07
export const PARTY_DATA = {
  ours: readPartyLedger(...open(PARTY_OURS, LEDGER_COLUMNS), false),
  theirs: readPartyLedger(...open(PARTY_THEIRS, LEDGER_COLUMNS), true),
  days: 7,
  tolerance: 0,
  groups: [],
  rejected: [],
};
export const PARTY_ROWS = reconcileParty(PARTY_DATA);
export const PARTY = partyBridge(PARTY_DATA, PARTY_ROWS);

// 08
export const PAIRS = findDuplicates(readInvoiceList(...open(DUPLICATES, INVOICE_LIST_COLUMNS)).docs, 3);

// 09
const TRIAL_LINES = readLedgers(...open(TRIAL, LEDGER_LIST_COLUMNS)).ledgers;
export const TRIAL_TOTALS = trialTotals(TRIAL_LINES);
export const TRIAL_GROUPS = trialGroups(TRIAL_LINES);
export const TRIAL_FOUND = reviewTrial(TRIAL_LINES);
export const TRIAL_HINTS = differenceHints(TRIAL_LINES, TRIAL_TOTALS.difference);

// 10
export const REGISTER_ROWS = checkRegister({
  side: 'sales',
  gstin: SAMPLE_GSTIN.own,
  from: '2026-11-01',
  to: '2026-11-30',
  tolerance: 100,
  docs: readRegisterLines(...open(REGISTER, registerColumns('sales')), 'sales').docs,
  fixes: {},
  accepted: {},
});
