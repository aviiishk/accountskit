import {
  formatMinor,
  parseMinor,
  toScaled,
  type InvoiceData,
  type InvoiceLine,
} from '@accountskit/accounting';

/** What stands in the form: always text, so that a half-typed amount is never turned into a number behind one's back. */
type Text<T> = { [K in keyof T]: string };
export type DraftLine = Text<InvoiceLine>;
export type Draft = Text<Omit<InvoiceData, 'lines'>> & { lines: DraftLine[] };

const MONEY = ['taxable', 'cgst', 'sgst', 'igst', 'cess', 'roundOff', 'total'] as const;
export const EMPTY_LINE: DraftLine = {
  description: '',
  hsn: '',
  quantity: '',
  unit: '',
  unitPrice: '',
  amount: '',
  gstRate: '',
  ledger: '',
};

export function toDraft(d: InvoiceData): Draft {
  const { lines, ...head } = d;
  const text = Object.fromEntries(
    Object.entries(head).map(([k, v]) => [k, typeof v === 'number' ? formatMinor(v) : (v ?? '')]),
  ) as Omit<Draft, 'lines'>;
  return {
    ...text,
    lines: lines.map((l) => ({
      ...(Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v ?? ''])) as unknown as DraftLine),
      amount: formatMinor(l.amount),
    })),
  };
}

/** The numbers of a draft, and which fields do not hold a usable value. Empty amounts count as zero. */
export function fromDraft(d: Draft): { data: InvoiceData; bad: Record<string, string> } {
  const bad: Record<string, string> = {};
  const money = (path: string, v: string) => {
    if (!v.trim()) return 0;
    const n = parseMinor(v);
    if (n === null) bad[path] = 'Write an amount such as 1,250.50.';
    return n ?? 0;
  };
  const decimal = (path: string, v: string, places: number) => {
    const t = v.replace(/[,\s%]/g, '');
    if (!t) return null;
    if (toScaled(t, places) !== null) return t.replace(/^\+/, '').replace(/\.$/, '');
    bad[path] = `Write a number with at most ${places} decimals.`;
    return null;
  };
  const none = (v: string) => v.trim() || null;
  const data: InvoiceData = {
    supplierName: d.supplierName.trim(),
    supplierGstin: none(d.supplierGstin.toUpperCase().replace(/\s/g, '')),
    buyerGstin: none(d.buyerGstin.toUpperCase().replace(/\s/g, '')),
    invoiceNumber: d.invoiceNumber.trim(),
    invoiceDate: none(d.invoiceDate),
    dueDate: none(d.dueDate),
    placeOfSupply: none(d.placeOfSupply),
    currency: d.currency,
    lines: d.lines.map((l, i) => ({
      description: l.description.trim(),
      hsn: none(l.hsn),
      quantity: decimal(`lines.${i}.quantity`, l.quantity, 4),
      unit: none(l.unit),
      unitPrice: decimal(`lines.${i}.unitPrice`, l.unitPrice, 4),
      amount: money(`lines.${i}.amount`, l.amount),
      gstRate: decimal(`lines.${i}.gstRate`, l.gstRate, 3),
      ledger: none(l.ledger),
    })),
    ...(Object.fromEntries(MONEY.map((f) => [f, money(f, d[f])])) as Record<(typeof MONEY)[number], number>),
    supplierLedger: none(d.supplierLedger),
    purchaseLedger: none(d.purchaseLedger),
    note: none(d.note),
  };
  return { data, bad };
}

const LABELS: Record<string, string> = {
  supplierName: 'Supplier',
  supplierGstin: 'Supplier GSTIN',
  buyerGstin: 'Buyer GSTIN',
  invoiceNumber: 'Invoice number',
  invoiceDate: 'Invoice date',
  dueDate: 'Due date',
  placeOfSupply: 'Place of supply',
  currency: 'Currency',
  lines: 'Lines',
  taxable: 'Amount before tax',
  cgst: 'CGST',
  sgst: 'SGST',
  igst: 'IGST',
  cess: 'Cess',
  roundOff: 'Round-off',
  total: 'Total',
  supplierLedger: 'Supplier ledger',
  purchaseLedger: 'Purchase ledger',
  note: 'Note',
  lineCount: 'Number of lines',
  description: 'description',
  hsn: 'HSN or SAC',
  quantity: 'quantity',
  unit: 'unit',
  unitPrice: 'price',
  amount: 'amount',
  gstRate: 'GST rate',
  ledger: 'ledger',
};
/** "lines.0.amount" becomes "Line 1, amount". */
export function labelOf(field: string): string {
  const m = /^lines\.(\d+)\.(\w+)$/.exec(field);
  return m ? `Line ${Number(m[1]) + 1}, ${LABELS[m[2]!] ?? m[2]}` : (LABELS[field] ?? field);
}
