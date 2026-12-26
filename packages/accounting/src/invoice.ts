import { GST_STATES, isGstin } from './gst.ts';
import { formatMinor, percentOf, sumMinor, timesPrice, toScaled } from './money.ts';
import type { Entry, TallyLedger, TallyVoucher } from './tally.ts';

export interface InvoiceLine {
  description: string;
  hsn: string | null;
  /** Decimals as text, at most 4 places: "2.5". */
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  /** Before tax, after any discount. Negative for a discount that stands on a line of its own. */
  amount: number;
  /** Per cent, all GST together: "18". */
  gstRate: string | null;
  /** Where this line is booked. Null: the invoice's purchase ledger. */
  ledger: string | null;
}
/** A purchase invoice. All amounts are whole paise. */
export interface InvoiceData {
  supplierName: string;
  supplierGstin: string | null;
  buyerGstin: string | null;
  invoiceNumber: string;
  invoiceDate: string | null;
  dueDate: string | null;
  placeOfSupply: string | null;
  currency: string;
  lines: InvoiceLine[];
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  roundOff: number;
  total: number;
  supplierLedger: string | null;
  purchaseLedger: string | null;
  note: string | null;
}
export interface LedgerSettings {
  purchaseLedger: string;
  cgstLedger: string;
  sgstLedger: string;
  igstLedger: string;
  cessLedger: string;
  roundOffLedger: string;
  /** The company's own GSTIN, to tell buyer and supplier apart. */
  companyGstin: string | null;
  /** The company's name in Tally. Null: whichever company is open. */
  tallyCompany: string | null;
}
export const DEFAULT_LEDGERS: LedgerSettings = {
  purchaseLedger: 'Purchases',
  cgstLedger: 'Input CGST',
  sgstLedger: 'Input SGST',
  igstLedger: 'Input IGST',
  cessLedger: 'Input Cess',
  roundOffLedger: 'Round Off',
  companyGstin: null,
  tallyCompany: null,
};

export interface Issue {
  code: string;
  /** An error must be corrected. A warning asks the person to look. */
  level: 'error' | 'warning';
  /** The field, or `lines.2.amount`. */
  field: string;
  message: string;
}
const RUPEE = 100;

/** What is wrong or doubtful. These are checks of arithmetic and form; they are not a judgement on GST compliance. */
export function checkInvoice(
  d: InvoiceData,
  context: { today: string; currency: string; companyGstin?: string | null },
): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue['level'], code: string, field: string, message: string) =>
    issues.push({ code, level, field, message });
  const error = add.bind(null, 'error');
  const warn = add.bind(null, 'warning');

  if (!d.supplierName.trim()) error('SUPPLIER_MISSING', 'supplierName', 'Enter the supplier.');
  if (!d.invoiceNumber.trim()) error('NUMBER_MISSING', 'invoiceNumber', 'Enter the invoice number.');
  else if (d.supplierGstin && d.invoiceNumber.trim().length > 16)
    warn('NUMBER_LONG', 'invoiceNumber', 'GST invoice numbers have at most 16 characters. Check this one.');
  if (!d.invoiceDate) error('DATE_MISSING', 'invoiceDate', 'Enter the invoice date.');
  else if (d.invoiceDate > context.today)
    warn('DATE_FUTURE', 'invoiceDate', 'The invoice date is in the future.');
  if (d.invoiceDate && d.dueDate && d.dueDate < d.invoiceDate)
    warn('DUE_BEFORE_DATE', 'dueDate', 'The due date is before the invoice date.');
  if (d.currency !== context.currency)
    error(
      'CURRENCY',
      'currency',
      `The books are in ${context.currency}. Enter the amounts in ${context.currency}, then change the currency here.`,
    );
  for (const [field, who] of [
    ['supplierGstin', "supplier's"],
    ['buyerGstin', "buyer's"],
  ] as const)
    if (d[field] && !isGstin(d[field]))
      error('GSTIN_INVALID', field, `The ${who} GSTIN has a wrong character. Correct it, or leave it empty.`);
  if (d.supplierGstin && d.supplierGstin === (context.companyGstin ?? d.buyerGstin))
    error('OWN_GSTIN', 'supplierGstin', "This is the buyer's own GSTIN, not the supplier's.");
  if (context.companyGstin && d.buyerGstin && d.buyerGstin !== context.companyGstin)
    warn('OTHER_BUYER', 'buyerGstin', 'This invoice is made out to a different GSTIN than your company has.');

  // ---- arithmetic
  if (!d.lines.length) error('NO_LINES', 'lines', 'Add at least one line.');
  d.lines.forEach((l, i) => {
    if (!l.description.trim())
      error('LINE_DESCRIPTION', `lines.${i}.description`, `Line ${i + 1} needs a description.`);
    if (l.quantity === null || l.unitPrice === null) return;
    const product = timesPrice(l.quantity, l.unitPrice);
    if (product !== null && Math.abs(product - l.amount) > 1)
      warn(
        'LINE_PRODUCT',
        `lines.${i}.amount`,
        `Line ${i + 1}: quantity x price is ${formatMinor(product)}, not ${formatMinor(l.amount)}. That is right only with a discount.`,
      );
  });
  const lines = sumMinor(d.lines.map((l) => l.amount));
  if (d.lines.length && lines !== d.taxable)
    error(
      'LINES_SUM',
      'taxable',
      `The lines add up to ${formatMinor(lines)}, but the amount before tax is ${formatMinor(d.taxable)}.`,
    );
  const sum = d.taxable + d.cgst + d.sgst + d.igst + d.cess + d.roundOff;
  if (d.total <= 0) error('TOTAL_MISSING', 'total', 'Enter the invoice total.');
  else if (sum !== d.total)
    error(
      'TOTAL_SUM',
      'total',
      `Amount before tax, taxes and round-off add up to ${formatMinor(sum)}, but the total is ${formatMinor(d.total)}.`,
    );
  if (Math.abs(d.roundOff) >= RUPEE)
    warn('ROUND_OFF', 'roundOff', 'The round-off is a rupee or more. Check the amounts.');

  // ---- GST: form only
  for (const field of ['cgst', 'sgst', 'igst', 'cess'] as const)
    if (d[field] < 0) error('NEGATIVE_TAX', field, 'A tax cannot be negative on a purchase invoice.');
  if (d.igst && (d.cgst || d.sgst))
    error('BOTH_KINDS', 'igst', 'An invoice has either IGST, or CGST and SGST. Not both.');
  if (Math.abs(d.cgst - d.sgst) > 1) error('HALVES', 'sgst', 'CGST and SGST must be equal.');
  const tax = d.cgst + d.sgst + d.igst;
  if (tax && !d.supplierGstin)
    warn('TAX_WITHOUT_GSTIN', 'supplierGstin', 'GST is charged, but there is no supplier GSTIN.');
  const from = d.supplierGstin && isGstin(d.supplierGstin) ? d.supplierGstin.slice(0, 2) : null;
  const to = d.placeOfSupply ?? (d.buyerGstin && isGstin(d.buyerGstin) ? d.buyerGstin.slice(0, 2) : null);
  if (tax && from && to && (from === to) === Boolean(d.igst))
    warn(
      'STATES',
      d.igst ? 'igst' : 'cgst',
      from === to
        ? `Supplier and place of supply are both in ${GST_STATES[from]}, but IGST is charged. Check it.`
        : `The supplier is in ${GST_STATES[from]} and the place of supply is ${GST_STATES[to]}, but CGST and SGST are charged. Check it.`,
    );
  if (d.lines.length && d.lines.every((l) => l.gstRate !== null)) {
    const byRate = new Map<string, number>();
    for (const l of d.lines) byRate.set(l.gstRate!, (byRate.get(l.gstRate!) ?? 0) + l.amount);
    const expected = sumMinor([...byRate].map(([rate, base]) => percentOf(base, rate) ?? 0));
    // Suppliers round each line or each rate, so a small difference is normal.
    if (Math.abs(expected - tax) > Math.max(RUPEE, d.lines.length * 2))
      warn(
        'TAX_RATE',
        d.igst ? 'igst' : 'cgst',
        `At the rates of the lines, GST would be ${formatMinor(expected)}. The invoice has ${formatMinor(tax)}.`,
      );
  }
  return issues;
}

/** The same supplier and number, however they are typed: "INV/001-26" and "inv 00126" are one number. */
export const numberKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const supplierKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/\b(private|pvt|limited|ltd|llp|m\/s)\b/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');

export const supplierLedgerOf = (d: InvoiceData) =>
  (d.supplierLedger?.trim() || d.supplierName.trim()).slice(0, 100);
/**
 * Debit the purchase or expense and the taxes, credit the supplier. Amounts for the same ledger are joined. The result
 * always adds up to zero when `checkInvoice` finds no error.
 */
export function invoiceEntries(d: InvoiceData, s: LedgerSettings): Entry[] {
  const debit = new Map<string, number>();
  const add = (ledger: string, amount: number) =>
    amount && debit.set(ledger, (debit.get(ledger) ?? 0) + amount);
  for (const l of d.lines) add(l.ledger?.trim() || d.purchaseLedger?.trim() || s.purchaseLedger, l.amount);
  add(s.cgstLedger, d.cgst);
  add(s.sgstLedger, d.sgst);
  add(s.igstLedger, d.igst);
  add(s.cessLedger, d.cess);
  add(s.roundOffLedger, d.roundOff);
  return [
    ...[...debit].filter(([, amount]) => amount).map(([ledger, amount]) => ({ ledger, amount })),
    { ledger: supplierLedgerOf(d), amount: -d.total, party: true, bill: d.invoiceNumber },
  ];
}
export const invoiceVoucher = (id: string, d: InvoiceData, s: LedgerSettings): TallyVoucher => ({
  id,
  type: 'Purchase',
  date: d.invoiceDate!,
  reference: d.invoiceNumber,
  narration: [`Invoice ${d.invoiceNumber} from ${d.supplierName}`, d.note?.trim()].filter(Boolean).join('. '),
  entries: invoiceEntries(d, s),
});
/** The ledgers that these invoices use. Tally skips those that it already has. */
export function invoiceLedgers(list: InvoiceData[], s: LedgerSettings): TallyLedger[] {
  const found = new Map<string, TallyLedger>();
  const taxes = [s.cgstLedger, s.sgstLedger, s.igstLedger, s.cessLedger];
  for (const d of list)
    for (const e of invoiceEntries(d, s)) {
      if (found.has(e.ledger)) continue;
      const state = d.supplierGstin ? GST_STATES[d.supplierGstin.slice(0, 2)] : null;
      found.set(
        e.ledger,
        e.party
          ? {
              name: e.ledger,
              group: 'Sundry Creditors',
              billWise: true,
              gstin: d.supplierGstin,
              state: state ?? null,
            }
          : {
              name: e.ledger,
              group: taxes.includes(e.ledger)
                ? 'Duties & Taxes'
                : e.ledger === s.roundOffLedger
                  ? 'Indirect Expenses'
                  : 'Purchase Accounts',
            },
      );
    }
  return [...found.values()];
}
export const isDecimal = (v: string) => toScaled(v, 4) !== null;
