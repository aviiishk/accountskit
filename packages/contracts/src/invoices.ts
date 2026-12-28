import { z } from 'zod';
import { id, ownGstin, page } from './schemas.ts';

const LIMIT = 100_000_000_000_000; // paise: the same as MAX_MINOR in @accountskit/accounting
const minor = z.int().min(-LIMIT).max(LIMIT);
const isoDate = z.iso
  .date()
  .refine((v) => v >= '2000-01-01' && v < '2100-01-01', 'Use a date from 2000 to 2099');
/** Empty text and null both mean "not known". */
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
/** "4.0000" and "4" are one value, so the history does not call it a change. */
const plain = (v: string | null) => v && (v.includes('.') ? v.replace(/\.?0+$/, '') : v);
const decimal = z
  .string()
  .regex(/^-?\d{1,12}(\.\d{1,4})?$/, 'Use a number with at most 4 decimals')
  .nullable()
  .transform(plain);
const gstin = optional(20).transform((v) => v?.toUpperCase().replace(/\s/g, '') ?? null);

export const invoiceLine = z.strictObject({
  description: z.string().trim().max(300),
  hsn: optional(12),
  quantity: decimal,
  unit: optional(20),
  unitPrice: decimal,
  amount: minor,
  gstRate: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,3})?$/)
    .refine((v) => Number(v) <= 100, 'Use a rate from 0 to 100')
    .nullable()
    .transform(plain),
  ledger: optional(100),
});
/** An invoice may be saved while it is incomplete. Approval is what checks it. */
export const invoiceData = z.strictObject({
  supplierName: z.string().trim().max(200),
  supplierGstin: gstin,
  buyerGstin: gstin,
  invoiceNumber: z.string().trim().max(60),
  invoiceDate: isoDate.nullable(),
  dueDate: isoDate.nullable(),
  placeOfSupply: z
    .string()
    .regex(/^\d{2}$/)
    .nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  lines: z.array(invoiceLine).max(200),
  taxable: minor,
  cgst: minor,
  sgst: minor,
  igst: minor,
  cess: minor,
  roundOff: minor,
  total: minor,
  supplierLedger: optional(100),
  purchaseLedger: optional(100),
  note: optional(500),
});
export const INVOICE_FIELDS = [
  'supplierName',
  'supplierGstin',
  'buyerGstin',
  'invoiceNumber',
  'invoiceDate',
  'dueDate',
  'placeOfSupply',
  'currency',
  'lines',
  'taxable',
  'cgst',
  'sgst',
  'igst',
  'cess',
  'roundOff',
  'total',
] as const;
const part = z.number().min(-0.1).max(1.1);
export const createInvoice = z.strictObject({
  fileId: id.nullable(),
  data: invoiceData,
  reading: z.partialRecord(
    z.enum(INVOICE_FIELDS),
    z.strictObject({
      confidence: z.number().min(0).max(1),
      page: z.int().min(0).max(100),
      box: z.tuple([part, part, part, part]),
    }),
  ),
});
export const updateInvoice = z.strictObject({
  version: z.int(),
  data: invoiceData,
  /** The doubtful fields that still have to be compared. The server never lets this list grow. */
  unchecked: z.array(z.enum(INVOICE_FIELDS)).max(20),
});
export const approveInvoice = z.strictObject({
  version: z.int(),
  acceptDuplicate: z.boolean().default(false),
});
export const reopenInvoice = z.strictObject({ version: z.int() });
export const INVOICE_STATUSES = ['review', 'approved', 'exported'] as const;
export const invoiceQuery = page.extend({
  status: z.enum(INVOICE_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});
export const exportInvoices = z.strictObject({
  /** "approved": everything that is approved and not exported yet, at most 500. */
  ids: z.array(id).min(1).max(500).or(z.literal('approved')),
  format: z.enum(['tally', 'csv']),
});
const ledger = z.string().trim().min(1).max(100);
export const ledgerSettings = z.strictObject({
  purchaseLedger: ledger,
  cgstLedger: ledger,
  sgstLedger: ledger,
  igstLedger: ledger,
  cessLedger: ledger,
  roundOffLedger: ledger,
  companyGstin: ownGstin,
  tallyCompany: optional(100),
});

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export interface InvoiceItem {
  id: string;
  status: InvoiceStatus;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string | null;
  currency: string;
  total: number;
  /** Doubtful fields that nobody has compared yet. */
  unchecked: number;
  fileName: string | null;
  createdAt: string;
}
export interface InvoiceEvent {
  id: string;
  action: 'created' | 'changed' | 'approved' | 'reopened' | 'exported' | 'deleted';
  actor: string;
  at: string;
  changes: { field: string; from: string | null; to: string | null }[];
}
export interface InvoiceDetail {
  id: string;
  status: InvoiceStatus;
  version: number;
  data: z.output<typeof invoiceData>;
  reading: z.output<typeof createInvoice>['reading'];
  unchecked: z.output<typeof updateInvoice>['unchecked'];
  file: { id: string; name: string; mimeType: string; available: boolean } | null;
  duplicates: {
    id: string;
    invoiceNumber: string;
    supplierName: string;
    invoiceDate: string | null;
    total: number;
    status: InvoiceStatus;
    /** "amount": another number, but the same supplier, day and total. The number may have been misread. */
    why: 'file' | 'number' | 'amount';
  }[];
  approvedBy: string | null;
  approvedAt: string | null;
  exportedAt: string | null;
  events: InvoiceEvent[];
}
export type InvoiceCounts = Record<InvoiceStatus, number>;
export interface ExportFile {
  name: string;
  type: string;
  content: string;
}
