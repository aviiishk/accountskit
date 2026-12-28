import {
  checkInvoice,
  DEFAULT_LEDGERS,
  formatMinor,
  GST_STATES,
  invoiceLedgers,
  invoiceVoucher,
  minorToText,
  numberKey,
  supplierKey,
  supplierLedgerOf,
  SURE,
  tallyLedgers,
  tallyVouchers,
  toCsv,
  type InvoiceData,
  type LedgerSettings,
} from '@accountskit/accounting';
import type {
  approveInvoice,
  createInvoice,
  ExportFile,
  exportInvoices,
  InvoiceCounts,
  InvoiceDetail,
  InvoiceEvent,
  InvoiceItem,
  invoiceQuery,
  InvoiceStatus,
  Page,
  updateInvoice,
} from '@accountskit/contracts';
import { one, rows, type Db } from '@accountskit/database';
import type { z } from 'zod';
import { audit, requireCompany, type Actor } from './access.ts';
import { AppError, notFound } from './errors.ts';
import { decodeCursor, toPage } from './paging.ts';
import { requireTool } from './tools.ts';

export const INVOICE_TOOL = 'invoice-to-accounting';
type Change = InvoiceEvent['changes'][number];
type Head = Omit<InvoiceData, 'lines'>;

/** Every field of an invoice and its column. Dates travel as text, because a calendar day has no time zone. */
const COLUMN: Record<keyof Head, string> = {
  supplierName: 'supplier_name',
  supplierGstin: 'supplier_gstin',
  buyerGstin: 'buyer_gstin',
  invoiceNumber: 'invoice_number',
  invoiceDate: 'invoice_date',
  dueDate: 'due_date',
  placeOfSupply: 'place_of_supply',
  currency: 'currency',
  taxable: 'taxable',
  cgst: 'cgst',
  sgst: 'sgst',
  igst: 'igst',
  cess: 'cess',
  roundOff: 'round_off',
  total: 'total',
  supplierLedger: 'supplier_ledger',
  purchaseLedger: 'purchase_ledger',
  note: 'note',
};
const FIELDS = Object.keys(COLUMN) as (keyof Head)[];
const HEAD = FIELDS.map((f) => `i.${COLUMN[f]}${f.endsWith('Date') ? '::text' : ''} as "${f}"`).join(', ');
const headOf = (r: Head) => Object.fromEntries(FIELDS.map((f) => [f, r[f]])) as unknown as Head;

const LINES = `(select coalesce(json_agg(json_build_object('description', l.description, 'hsn', l.hsn, 'quantity', trim_scale(l.quantity)::text, 'unit', l.unit,
    'unitPrice', trim_scale(l.unit_price)::text, 'amount', l.amount, 'gstRate', trim_scale(l.gst_rate)::text, 'ledger', l.ledger) order by l.position), '[]')
  from ak.invoice_lines l where l.invoice_id = i.id) as lines`;

async function saveLines(db: Db, ws: string, invoice: string, d: InvoiceData, replace: boolean) {
  if (replace) await db.query('delete from ak.invoice_lines where invoice_id = $1', [invoice]);
  await db.query(
    `insert into ak.invoice_lines (workspace_id, invoice_id, position, description, hsn, quantity, unit, unit_price, amount, gst_rate, ledger)
     select $1, $2, n, x->>'description', x->>'hsn', (x->>'quantity')::numeric, x->>'unit', (x->>'unitPrice')::numeric, (x->>'amount')::bigint, (x->>'gstRate')::numeric, x->>'ledger'
     from jsonb_array_elements($3::jsonb) with ordinality as t (x, n)`,
    [ws, invoice, JSON.stringify(d.lines)],
  );
}
const addEvent = (
  db: Db,
  actor: Actor,
  ws: string,
  invoice: string,
  action: InvoiceEvent['action'],
  changes: Change[] = [],
) =>
  db.query(
    'insert into ak.invoice_events (workspace_id, invoice_id, actor_id, action, changes) values ($1, $2, $3, $4, $5)',
    [ws, invoice, actor.id, action, JSON.stringify(changes)],
  );

const MONEY = new Set(['taxable', 'cgst', 'sgst', 'igst', 'cess', 'roundOff', 'total', 'amount']);
const shown = (field: string, v: unknown) =>
  v === null || v === '' ? null : MONEY.has(field) ? formatMinor(v as number) : String(v);
/** Old and new value of everything that is different, for the history. */
function differences(a: InvoiceData, b: InvoiceData): Change[] {
  const list: Change[] = [];
  const compare = (path: string, field: string, from: unknown, to: unknown) => {
    if ((from ?? null) !== (to ?? null))
      list.push({ field: path, from: shown(field, from), to: shown(field, to) });
  };
  for (const f of FIELDS) compare(f, f, a[f], b[f]);
  compare('lineCount', 'lineCount', a.lines.length, b.lines.length);
  b.lines.forEach((line, n) => {
    const old = a.lines[n];
    if (old)
      for (const f of Object.keys(line) as (keyof typeof line)[])
        compare(`lines.${n}.${f}`, f, old[f], line[f]);
  });
  return list.slice(0, 100);
}

interface Stored extends Head {
  id: string;
  status: InvoiceStatus;
  version: number;
  lines: InvoiceData['lines'];
  unchecked: InvoiceDetail['unchecked'];
}
/** Locks the invoice for a change and refuses when somebody else has changed it since the page was loaded. */
async function forChange(db: Db, ws: string, company: string, id: string, version: number | null) {
  const r = await one<Stored>(
    db,
    `select i.id, i.status, i.version, i.unchecked, ${HEAD}, ${LINES} from ak.invoices i
     where i.workspace_id = $1 and i.company_id = $2 and i.id = $3 and i.status <> 'deleted' for update`,
    [ws, company, id],
  );
  if (!r) throw notFound();
  if (version !== null && r.version !== version)
    throw new AppError(
      409,
      'INVOICE_CHANGED',
      'Someone else changed this invoice in the meantime. Load it again before you save.',
    );
  return { ...r, data: { ...headOf(r), lines: r.lines } satisfies InvoiceData };
}
const locked = () =>
  new AppError(
    409,
    'INVOICE_LOCKED',
    'This invoice is approved. Open it for correction before you change it.',
  );

export async function ledgersOf(db: Db, ws: string, company: string): Promise<LedgerSettings> {
  const r = await one<{ settings: LedgerSettings | null; gstin: string | null }>(
    db,
    `select s.settings, c.gstin from ak.companies c left join ak.invoice_settings s on s.workspace_id = c.workspace_id and s.company_id = c.id
     where c.workspace_id = $1 and c.id = $2`,
    [ws, company],
  );
  const own = { ...DEFAULT_LEDGERS, ...r?.settings };
  // The GSTIN of the company counts unless this tool was given its own.
  return { ...own, companyGstin: own.companyGstin ?? r?.gstin ?? null };
}
export async function getLedgerSettings(db: Db, ws: string, company: string) {
  await requireCompany(db, ws, company, 'documents.read');
  return ledgersOf(db, ws, company);
}
export async function saveLedgerSettings(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  s: LedgerSettings,
) {
  await requireTool(db, ws, INVOICE_TOOL, company);
  // The same number as the company's own is not kept twice. Otherwise a later correction there would not reach this tool.
  await db.query(
    `insert into ak.invoice_settings (workspace_id, company_id, settings, updated_by)
     select $1, $2, case when $3::jsonb ->> 'companyGstin' = gstin then jsonb_set($3::jsonb, '{companyGstin}', 'null') else $3::jsonb end, $4
     from ak.companies where workspace_id = $1 and id = $2
     on conflict (workspace_id, company_id) do update set settings = excluded.settings, updated_by = excluded.updated_by, updated_at = now()`,
    [ws, company, JSON.stringify(s), actor.id],
  );
  await audit(db, {
    action: 'invoice.settings_changed',
    targetType: 'company',
    targetId: company,
    workspaceId: ws,
    companyId: company,
  });
}

export async function listInvoices(
  db: Db,
  ws: string,
  company: string,
  q: z.output<typeof invoiceQuery>,
): Promise<Page<InvoiceItem> & { counts: InvoiceCounts }> {
  await requireCompany(db, ws, company, 'documents.read');
  const list = toPage(
    await rows<InvoiceItem & { cursorTime: string }>(
      db,
      `select i.id, i.status, i.supplier_name as "supplierName", i.invoice_number as "invoiceNumber", i.invoice_date::text as "invoiceDate", i.currency, i.total,
        cardinality(i.unchecked) as unchecked, f.name as "fileName", i.created_at as "createdAt", i.created_at::text as "cursorTime"
      from ak.invoices i left join ak.files f on f.id = i.file_id
      where i.workspace_id = $1 and i.company_id = $2 and i.status <> 'deleted' and ($3::text is null or i.status = $3)
        and ($4::text is null or strpos(lower(i.supplier_name || ' ' || i.invoice_number || ' ' || coalesce(f.name, '')), lower($4)) > 0)
        and ($5::timestamptz is null or (i.created_at, i.id) < ($5::timestamptz, $6::uuid))
      order by i.created_at desc, i.id desc limit $7`,
      [ws, company, q.status ?? null, q.q || null, ...decodeCursor(q.cursor), q.limit + 1],
    ),
    q.limit,
  );
  const counted = await rows<{ status: InvoiceStatus; n: number }>(
    db,
    "select status, count(*) as n from ak.invoices where workspace_id = $1 and company_id = $2 and status <> 'deleted' group by status",
    [ws, company],
  );
  const counts: InvoiceCounts = { review: 0, approved: 0, exported: 0 };
  for (const c of counted) counts[c.status] = c.n;
  return { ...list, counts };
}

export async function addInvoice(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  b: z.output<typeof createInvoice>,
): Promise<{ id: string }> {
  await requireTool(db, ws, INVOICE_TOOL, company);
  if (
    b.fileId &&
    !(await one(
      db,
      "select 1 from ak.files where workspace_id = $1 and id = $2 and status = 'ready' and company_id is not distinct from $3",
      [ws, b.fileId, company],
    ))
  )
    throw new AppError(409, 'INVALID_REFERENCE', 'The document does not belong to this company.');
  const unchecked = Object.entries(b.reading).flatMap(([f, r]) => (r && r.confidence < SURE ? [f] : []));
  const columns = FIELDS.map((f) => COLUMN[f]);
  const values = [
    ws,
    company,
    b.fileId,
    JSON.stringify(b.reading),
    unchecked,
    actor.id,
    supplierKey(b.data.supplierName),
    numberKey(b.data.invoiceNumber),
    ...FIELDS.map((f) => b.data[f]),
  ];
  const { id } = (await one<{ id: string }>(
    db,
    `insert into ak.invoices (workspace_id, company_id, file_id, reading, unchecked, created_by, supplier_key, number_key, ${columns.join(', ')})
     values (${values.map((_, n) => `$${n + 1}`).join(', ')}) returning id`,
    values,
  ))!;
  await saveLines(db, ws, id, b.data, false);
  await addEvent(db, actor, ws, id, 'created');
  await audit(db, {
    action: 'invoice.created',
    targetType: 'invoice',
    targetId: id,
    workspaceId: ws,
    companyId: company,
    metadata: { fromDocument: b.fileId !== null, toCompare: unchecked.length },
  });
  return { id };
}

/**
 * The same file, or the same number from the same supplier in one financial year. The same supplier, day and total under
 * another number is only a hint: the number may have been misread.
 */
async function duplicatesOf(db: Db, company: string, id: string): Promise<InvoiceDetail['duplicates']> {
  return rows(
    db,
    `select o.id, o.invoice_number as "invoiceNumber", o.supplier_name as "supplierName", o.invoice_date::text as "invoiceDate", o.total, o.status,
       case when fo.sha256 = f.sha256 then 'file' when o.number_key = i.number_key then 'number' else 'amount' end as why
     from ak.invoices i join ak.companies c on c.id = i.company_id left join ak.files f on f.id = i.file_id
       join ak.invoices o on o.company_id = i.company_id and o.id <> i.id and o.status <> 'deleted' left join ak.files fo on fo.id = o.file_id
     where i.company_id = $1 and i.id = $2 and (fo.sha256 = f.sha256 or (
       (o.supplier_gstin = i.supplier_gstin or (o.supplier_key = i.supplier_key and i.supplier_key <> ''))
       and ((o.number_key = i.number_key and i.number_key <> '') or (o.invoice_date = i.invoice_date and o.total = i.total and i.total <> 0))
       and coalesce(extract(year from o.invoice_date - make_interval(months => c.fy_start_month - 1)) = extract(year from i.invoice_date - make_interval(months => c.fy_start_month - 1)), true)))
     order by o.created_at limit 10`,
    [company, id],
  );
}

export async function getInvoice(db: Db, ws: string, company: string, id: string): Promise<InvoiceDetail> {
  await requireCompany(db, ws, company, 'documents.read');
  type Row = Stored &
    Pick<InvoiceDetail, 'reading' | 'approvedBy' | 'approvedAt' | 'exportedAt'> & {
      fileId: string | null;
      fileName: string;
      mimeType: string;
      available: boolean;
    };
  const r = await one<Row>(
    db,
    `select i.id, i.status, i.version, i.reading, i.unchecked, ${HEAD}, ${LINES}, i.file_id as "fileId", f.name as "fileName", f.mime_type as "mimeType", f.status = 'ready' as available,
       coalesce(p.full_name, p.email) as "approvedBy", i.approved_at as "approvedAt", i.exported_at as "exportedAt"
     from ak.invoices i left join ak.files f on f.id = i.file_id left join ak.profiles p on p.id = i.approved_by
     where i.workspace_id = $1 and i.company_id = $2 and i.id = $3 and i.status <> 'deleted'`,
    [ws, company, id],
  );
  if (!r) throw notFound();
  const events = await rows<InvoiceEvent>(
    db,
    `select e.id, e.action, coalesce(p.full_name, p.email, 'A former member') as actor, e.occurred_at as at, e.changes
     from ak.invoice_events e left join ak.profiles p on p.id = e.actor_id where e.invoice_id = $1 order by e.occurred_at desc, e.id limit 100`,
    [id],
  );
  return {
    id: r.id,
    status: r.status,
    version: r.version,
    data: { ...headOf(r), lines: r.lines },
    reading: r.reading,
    unchecked: r.unchecked,
    file: r.fileId ? { id: r.fileId, name: r.fileName, mimeType: r.mimeType, available: r.available } : null,
    duplicates: await duplicatesOf(db, company, id),
    approvedBy: r.approvedBy,
    approvedAt: r.approvedAt,
    exportedAt: r.exportedAt,
    events,
  };
}

export async function saveInvoice(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  id: string,
  b: z.output<typeof updateInvoice>,
): Promise<{ version: number }> {
  await requireTool(db, ws, INVOICE_TOOL, company);
  const old = await forChange(db, ws, company, id, b.version);
  if (old.status !== 'review') throw locked();
  const unchecked = old.unchecked.filter((f) => b.unchecked.includes(f));
  const changes = differences(old.data, b.data);
  if (unchecked.length < old.unchecked.length)
    changes.push({
      field: 'compared',
      from: null,
      to: old.unchecked.filter((f) => !unchecked.includes(f)).join(', '),
    });
  if (!changes.length) return { version: old.version };
  const values = [
    id,
    unchecked,
    supplierKey(b.data.supplierName),
    numberKey(b.data.invoiceNumber),
    ...FIELDS.map((f) => b.data[f]),
  ];
  const r = await one<{ version: number }>(
    db,
    `update ak.invoices set unchecked = $2, supplier_key = $3, number_key = $4, ${FIELDS.map((f, n) => `${COLUMN[f]} = $${n + 5}`).join(', ')}
     where id = $1 returning version`,
    values,
  );
  await saveLines(db, ws, id, b.data, true);
  await addEvent(db, actor, ws, id, 'changed', changes);
  return { version: r!.version };
}

export async function approve(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  id: string,
  b: z.output<typeof approveInvoice>,
): Promise<{ version: number }> {
  await requireTool(db, ws, INVOICE_TOOL, company);
  const i = await forChange(db, ws, company, id, b.version);
  if (i.status !== 'review') throw locked();
  const c = (await one<{ currency: string; today: string }>(
    db,
    'select currency, (now() at time zone timezone)::date::text as today from ak.companies where id = $1',
    [company],
  ))!;
  const { companyGstin } = await ledgersOf(db, ws, company);
  const error = checkInvoice(i.data, { ...c, companyGstin }).find((x) => x.level === 'error');
  if (error) throw new AppError(422, 'INVOICE_HAS_ERRORS', error.message);
  if (i.unchecked.length)
    throw new AppError(
      422,
      'INVOICE_NOT_COMPARED',
      'Some fields may have been misread. Compare them with the document before you approve.',
    );
  // Two people approving the same bill at the same moment take turns, so the second one sees the first.
  await db.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`ak.invoice:${company}`]);
  const twins = (await duplicatesOf(db, company, id)).filter(
    (d) => d.status !== 'review' && d.why !== 'amount',
  );
  if (twins.length && !b.acceptDuplicate)
    throw new AppError(
      409,
      'DUPLICATE_INVOICE',
      `Invoice ${twins[0]!.invoiceNumber} from ${twins[0]!.supplierName} is already approved. Approve this one only if it is a different bill.`,
    );
  const r = await one<{ version: number }>(
    db,
    "update ak.invoices set status = 'approved', approved_by = $2, approved_at = now() where id = $1 returning version",
    [id, actor.id],
  );
  await addEvent(
    db,
    actor,
    ws,
    id,
    'approved',
    twins.length ? [{ field: 'duplicateAccepted', from: null, to: twins[0]!.invoiceNumber }] : [],
  );
  await audit(db, {
    action: 'invoice.approved',
    targetType: 'invoice',
    targetId: id,
    workspaceId: ws,
    companyId: company,
    metadata: { duplicateAccepted: twins.length > 0 },
  });
  return { version: r!.version };
}

/** Back to review. An export that was made before stays valid: exporting again replaces the same voucher in Tally. */
export async function reopen(db: Db, actor: Actor, ws: string, company: string, id: string, version: number) {
  await requireTool(db, ws, INVOICE_TOOL, company);
  const i = await forChange(db, ws, company, id, version);
  if (i.status === 'review') return;
  await db.query(
    "update ak.invoices set status = 'review', approved_by = null, approved_at = null where id = $1",
    [id],
  );
  await addEvent(db, actor, ws, id, 'reopened');
  await audit(db, {
    action: 'invoice.reopened',
    targetType: 'invoice',
    targetId: id,
    workspaceId: ws,
    companyId: company,
    metadata: { wasExported: i.status === 'exported' },
  });
}
/** The record stays in the database with its history, but nobody sees it in a list again. The document is kept. */
export async function removeInvoice(db: Db, actor: Actor, ws: string, company: string, id: string) {
  await requireTool(db, ws, INVOICE_TOOL, company);
  const i = await forChange(db, ws, company, id, null);
  if (i.status !== 'review')
    throw new AppError(409, 'INVOICE_LOCKED', 'Open the invoice for correction before you delete it.');
  await addEvent(db, actor, ws, id, 'deleted');
  await db.query("update ak.invoices set status = 'deleted' where id = $1", [id]);
  await audit(db, {
    action: 'invoice.deleted',
    targetType: 'invoice',
    targetId: id,
    workspaceId: ws,
    companyId: company,
  });
}

const text = (d: InvoiceData, f: 'supplierGstin' | 'buyerGstin' | 'dueDate') => d[f] ?? '';
export async function exportInvoiceFiles(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  b: z.output<typeof exportInvoices>,
): Promise<{ count: number; more: number; files: ExportFile[] }> {
  await requireTool(db, ws, INVOICE_TOOL, company);
  const chosen = b.ids === 'approved' ? null : [...new Set(b.ids)];
  const found = await rows<Stored>(
    db,
    `select i.id, i.status, ${HEAD}, ${LINES} from ak.invoices i where i.workspace_id = $1 and i.company_id = $2
       and (case when $3::uuid[] is null then i.status = 'approved' else i.id = any($3) and i.status in ('approved', 'exported') end)
     order by i.invoice_date, i.created_at, i.id limit 501 for update`,
    [ws, company, chosen],
  );
  if (chosen && found.length < chosen.length)
    throw new AppError(
      409,
      'NOT_APPROVED',
      'Only approved invoices can be exported. Approve the others first.',
    );
  if (!found.length) throw new AppError(409, 'NOTHING_TO_EXPORT', 'There is no approved invoice to export.');
  const list = found.slice(0, 500);
  const s = await ledgersOf(db, ws, company);
  const data = list.map((r): InvoiceData => ({ ...headOf(r), lines: r.lines }));
  const { day } = (await one<{ day: string }>(
    db,
    'select (now() at time zone timezone)::date::text as day from ak.companies where id = $1',
    [company],
  ))!;
  const XML = 'application/xml';
  const CSV = 'text/csv;charset=utf-8';
  const m = minorToText;
  const files: ExportFile[] =
    b.format === 'tally'
      ? [
          {
            name: `1-ledgers-${day}.xml`,
            type: XML,
            content: tallyLedgers(invoiceLedgers(data, s), s.tallyCompany),
          },
          {
            name: `2-purchases-${day}.xml`,
            type: XML,
            content: tallyVouchers(
              list.map((r, n) => invoiceVoucher(`accountskit-invoice-${r.id}`, data[n]!, s)),
              s.tallyCompany,
            ),
          },
        ]
      : [
          {
            name: `invoices-${day}.csv`,
            type: CSV,
            content: toCsv(
              [
                'Invoice date',
                'Invoice number',
                'Supplier',
                'Supplier GSTIN',
                'Supplier ledger',
                'Buyer GSTIN',
                'Place of supply',
                'Due date',
                'Currency',
                'Taxable',
                'CGST',
                'SGST',
                'IGST',
                'Cess',
                'Round off',
                'Total',
                'Note',
              ],
              data.map((d) => [
                d.invoiceDate,
                d.invoiceNumber,
                d.supplierName,
                text(d, 'supplierGstin'),
                supplierLedgerOf(d),
                text(d, 'buyerGstin'),
                GST_STATES[d.placeOfSupply ?? ''],
                text(d, 'dueDate'),
                d.currency,
                m(d.taxable),
                m(d.cgst),
                m(d.sgst),
                m(d.igst),
                m(d.cess),
                m(d.roundOff),
                m(d.total),
                d.note,
              ]),
            ),
          },
          {
            name: `invoice-lines-${day}.csv`,
            type: CSV,
            content: toCsv(
              [
                'Invoice date',
                'Invoice number',
                'Supplier',
                'Line',
                'Description',
                'HSN or SAC',
                'Quantity',
                'Unit',
                'Price',
                'Amount before tax',
                'GST %',
                'Ledger',
              ],
              data.flatMap((d) =>
                d.lines.map((l, n) => [
                  d.invoiceDate,
                  d.invoiceNumber,
                  d.supplierName,
                  n + 1,
                  l.description,
                  l.hsn,
                  l.quantity,
                  l.unit,
                  l.unitPrice,
                  m(l.amount),
                  l.gstRate,
                  l.ledger ?? d.purchaseLedger ?? s.purchaseLedger,
                ]),
              ),
            ),
          },
        ];
  const ids = list.map((r) => r.id);
  await db.query("update ak.invoices set status = 'exported', exported_at = now() where id = any($1)", [ids]);
  await db.query(
    "insert into ak.invoice_events (workspace_id, invoice_id, actor_id, action, changes) select $1, x, $2, 'exported', $4 from unnest($3::uuid[]) x",
    [
      ws,
      actor.id,
      ids,
      JSON.stringify([{ field: 'format', from: null, to: b.format === 'tally' ? 'Tally' : 'CSV' }]),
    ],
  );
  await audit(db, {
    action: 'invoice.exported',
    targetType: 'company',
    targetId: company,
    workspaceId: ws,
    companyId: company,
    metadata: { count: ids.length, format: b.format },
  });
  return { count: ids.length, more: found.length - list.length, files };
}
