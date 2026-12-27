import {
  bankCsv,
  bankStatement,
  bankStatementCsv,
  checkRegister,
  checkTds,
  cleanRegisterCsv,
  duplicatesCsv,
  duplicateTotals,
  findDuplicates,
  gstCsv,
  gstSuppliersCsv,
  gstTotals,
  ledgerFindingsCsv,
  ledgerPlanCsv,
  ledgersAfterCsv,
  ledgerTotals,
  missingInBooksCsv,
  partyBridge,
  partyCsv,
  partyStatementCsv,
  planLedgers,
  reconcileBank,
  reconcileGst,
  reconcileParty,
  registerChangesCsv,
  registerFindingsCsv,
  registerTotals,
  reviewTrial,
  tdsMonthsCsv,
  tdsPayeesCsv,
  tdsPaymentsCsv,
  tdsTotals,
  taxYearName,
  trialBalanceCsv,
  trialFindingsCsv,
  trialTotals,
  withoutDuplicatesCsv,
  type GstDoc,
} from '@accountskit/accounting';
import { WORKPAPER_DATA } from '@accountskit/contracts';
import type {
  createWorkpaper,
  ExportFile,
  InvoiceRegister,
  Page,
  registerQuery,
  updateWorkpaper,
  WorkpaperData,
  WorkpaperDetail,
  WorkpaperItem,
  workpaperQuery,
  WorkpaperTool,
} from '@accountskit/contracts';
import { one, rows, type Db } from '@accountskit/database';
import type { z } from 'zod';
import { audit, requireCompany, type Actor } from './access.ts';
import { AppError, notFound } from './errors.ts';
import { decodeCursor, toPage } from './paging.ts';
import { requireTool } from './tools.ts';

interface Kind<T extends WorkpaperTool> {
  /** Figures for the list. The server calculates them, so nobody can send wrong ones. */
  summary(d: WorkpaperData[T]): Record<string, number | string>;
  files(d: WorkpaperData[T], day: string): ExportFile[];
}
const CSV = 'text/csv;charset=utf-8';
const csvFile = (name: string, day: string, content: string): ExportFile => ({
  name: `${name}-${day}.csv`,
  type: CSV,
  content,
});
const KINDS: { [T in WorkpaperTool]: Kind<T> } = {
  'gst-reconciliation': {
    summary: (d) => {
      const t = gstTotals(reconcileGst(d.books.docs, d.portal.docs, d));
      const all = Object.values(t);
      return {
        period: d.period,
        matched: t.match.count,
        open: all.reduce((n, x) => n + x.count, 0) - t.match.count,
        difference: all.reduce((n, x) => n + x.books - x.portal, 0),
      };
    },
    files: (d, day) => {
      const pairs = reconcileGst(d.books.docs, d.portal.docs, d);
      return [
        { name: `gst-reconciliation-${d.period}-${day}.csv`, type: CSV, content: gstCsv(pairs, d.notes) },
        { name: `gst-suppliers-${d.period}-${day}.csv`, type: CSV, content: gstSuppliersCsv(pairs) },
      ];
    },
  },
  'bank-reconciliation': {
    summary: (d) => {
      const list = reconcileBank(d);
      const matched = list.filter((r) => r.status === 'match').length;
      return {
        account: d.account,
        from: d.from,
        to: d.to,
        matched,
        open: list.length - matched,
        difference: bankStatement(d, list).difference,
      };
    },
    files: (d, day) => {
      const list = reconcileBank(d);
      const missing = missingInBooksCsv(list);
      const file = (name: string, content: string) => ({
        name: `${name}-${d.to}-${day}.csv`,
        type: CSV,
        content,
      });
      return [
        file('bank-reconciliation', bankStatementCsv(d, list, d.account, d.to)),
        file('bank-entries', bankCsv(list, d.notes)),
        ...(missing ? [file('bank-not-in-books', missing)] : []),
      ];
    },
  },
  'tds-assistant': {
    summary: (d) => {
      const { expected, deducted, open } = tdsTotals(checkTds(d));
      return { year: d.year, expected, deducted, open, payments: d.payments.length };
    },
    files: (d, day) => {
      const list = checkTds(d);
      const file = (name: string, content: string) => ({
        name: `${name}-${taxYearName(d.year)}-${day}.csv`,
        type: CSV,
        content,
      });
      return [
        file('tds-payees', tdsPayeesCsv(list, d.notes)),
        file('tds-payments', tdsPaymentsCsv(list)),
        file('tds-months', tdsMonthsCsv(d.payments)),
      ];
    },
  },
  'ledger-cleanup': {
    summary: (d) => ({ source: d.source, ...ledgerTotals(d, planLedgers(d)) }),
    files: (d, day) => {
      const rows = planLedgers(d);
      const file = (name: string, content: string) => ({ name: `${name}-${day}.csv`, type: CSV, content });
      return [
        file('ledger-plan', ledgerPlanCsv(rows)),
        file('ledger-findings', ledgerFindingsCsv(rows)),
        file('ledgers-after', ledgersAfterCsv(d)),
      ];
    },
  },
  'party-reconciliation': {
    summary: (d) => {
      const list = reconcileParty(d);
      const b = partyBridge(d, list);
      const matched = list.filter((r) => r.status === 'match').length;
      return {
        party: d.party,
        from: d.from,
        to: d.to,
        ours: b.ours,
        theirs: b.theirs,
        difference: b.difference,
        open: list.length - matched,
      };
    },
    files: (d, day) => {
      const list = reconcileParty(d);
      return [
        csvFile('party-reconciliation', day, partyStatementCsv(partyBridge(d, list), d.party, d.from, d.to)),
        csvFile('party-entries', day, partyCsv(list, d.notes)),
      ];
    },
  },
  'duplicate-invoices': {
    summary: (d) => ({
      source: d.source,
      side: d.side,
      ...duplicateTotals(d.docs, findDuplicates(d.docs, d.days), d.choices),
    }),
    files: (d, day) => {
      const list = findDuplicates(d.docs, d.days);
      return [
        csvFile('duplicate-invoices', day, duplicatesCsv(list, d.choices)),
        csvFile('invoices-without-duplicates', day, withoutDuplicatesCsv(d.docs, list, d.choices)),
      ];
    },
  },
  'trial-balance': {
    summary: (d) => {
      const { ledgers, debit, credit, difference } = trialTotals(d.lines);
      const open = reviewTrial(d.lines).filter((f) => !d.notes[f.key]?.action).length;
      return { asOf: d.asOf, ledgers, debit, credit, difference, open };
    },
    files: (d, day) => [
      csvFile('trial-balance-review', day, trialFindingsCsv(reviewTrial(d.lines), d.notes)),
      csvFile('trial-balance-grouped', day, trialBalanceCsv(d.lines)),
    ],
  },
  'register-analyzer': {
    summary: (d) => {
      const t = registerTotals(checkRegister(d));
      return {
        side: d.side,
        from: d.from,
        to: d.to,
        invoices: t.all.count,
        taxable: t.all.taxable,
        open: t.open,
        corrected: t.corrected,
      };
    },
    files: (d, day) => {
      const list = checkRegister(d);
      return [
        csvFile(`${d.side}-register-checked`, day, cleanRegisterCsv(list)),
        csvFile('register-findings', day, registerFindingsCsv(list, d.accepted)),
        csvFile('register-changes', day, registerChangesCsv(list)),
      ];
    },
  },
};
const kind = (tool: WorkpaperTool) => KINDS[tool] as Kind<WorkpaperTool>;

interface Stored {
  id: string;
  tool: WorkpaperTool;
  title: string;
  status: WorkpaperItem['status'];
  version: number;
  data: WorkpaperData[WorkpaperTool];
}
const COLUMNS = 'w.id, w.tool, w.title, w.status, w.version, w.data';
/** Reads the paper, and for a change locks it and asks whether the tool may be used. */
async function load(db: Db, ws: string, company: string, id: string, change?: { version: number | null }) {
  await requireCompany(db, ws, company, 'documents.read');
  const r = await one<Stored>(
    db,
    `select ${COLUMNS} from ak.workpapers w where w.workspace_id = $1 and w.company_id = $2 and w.id = $3 and w.status <> 'deleted'`,
    [ws, company, id],
  );
  if (!r) throw notFound();
  if (!change) return r;
  await requireTool(db, ws, r.tool, company);
  const now = await one<Stored>(db, `select ${COLUMNS} from ak.workpapers w where w.id = $1 for update`, [
    id,
  ]);
  if (!now) throw notFound();
  if (change.version !== null && now.version !== change.version)
    throw new AppError(
      409,
      'WORKPAPER_CHANGED',
      'Someone else changed this in the meantime. Load it again before you save.',
    );
  return now;
}
async function record(
  db: Db,
  actor: Actor,
  at: { ws: string; company: string; id: string; tool: string },
  action: WorkpaperDetail['events'][number]['action'],
) {
  await db.query(
    'insert into ak.workpaper_events (workspace_id, workpaper_id, actor_id, action) values ($1, $2, $3, $4)',
    [at.ws, at.id, actor.id, action],
  );
  // Saving happens often and says little; the paper's own history has it.
  if (action !== 'changed')
    await audit(db, {
      action: `workpaper.${action}`,
      targetType: 'workpaper',
      targetId: at.id,
      workspaceId: at.ws,
      companyId: at.company,
      metadata: { tool: at.tool },
    });
}

export async function listWorkpapers(
  db: Db,
  ws: string,
  company: string,
  q: z.output<typeof workpaperQuery>,
): Promise<Page<WorkpaperItem>> {
  await requireCompany(db, ws, company, 'documents.read');
  return toPage(
    await rows<WorkpaperItem & { cursorTime: string }>(
      db,
      `select w.id, w.tool, w.title, w.status, w.summary, w.created_at as "createdAt", w.updated_at as "updatedAt",
         coalesce(p.full_name, p.email, 'A former member') as "updatedBy", w.created_at::text as "cursorTime"
       from ak.workpapers w left join ak.profiles p on p.id = w.updated_by
       where w.workspace_id = $1 and w.company_id = $2 and ($3::text is null or w.tool = $3) and w.status <> 'deleted'
         and ($4::timestamptz is null or (w.created_at, w.id) < ($4::timestamptz, $5::uuid))
       order by w.created_at desc, w.id desc limit $6`,
      [ws, company, q.tool ?? null, ...decodeCursor(q.cursor), q.limit + 1],
    ),
    q.limit,
  );
}
export async function getWorkpaper(
  db: Db,
  ws: string,
  company: string,
  id: string,
): Promise<WorkpaperDetail> {
  const r = await load(db, ws, company, id);
  const events = await rows<WorkpaperDetail['events'][number]>(
    db,
    `select e.id, e.action, coalesce(p.full_name, p.email, 'A former member') as actor, e.occurred_at as at
     from ak.workpaper_events e left join ak.profiles p on p.id = e.actor_id where e.workpaper_id = $1 order by e.occurred_at desc, e.id limit 50`,
    [id],
  );
  return { ...r, events };
}
export async function addWorkpaper(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  b: z.output<typeof createWorkpaper>,
): Promise<{ id: string }> {
  await requireTool(db, ws, b.tool, company);
  const { id } = (await one<{ id: string }>(
    db,
    `insert into ak.workpapers (workspace_id, company_id, tool, title, summary, data, created_by, updated_by)
     values ($1, $2, $3, $4, $5, $6, $7, $7) returning id`,
    [
      ws,
      company,
      b.tool,
      b.title,
      JSON.stringify(kind(b.tool).summary(b.data)),
      JSON.stringify(b.data),
      actor.id,
    ],
  ))!;
  await record(db, actor, { ws, company, id, tool: b.tool }, 'created');
  return { id };
}
const finished = () =>
  new AppError(409, 'WORKPAPER_DONE', 'This is marked as finished. Open it again before you change it.');

export async function saveWorkpaper(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  id: string,
  b: z.output<typeof updateWorkpaper>,
): Promise<{ version: number }> {
  const old = await load(db, ws, company, id, { version: b.version });
  if (old.status !== 'open') throw finished();
  const whole = WORKPAPER_DATA[old.tool].safeParse({ ...old.data, ...b.data });
  if (!whole.success)
    throw new AppError(400, 'VALIDATION_FAILED', whole.error.issues[0]?.message ?? 'Check what you entered.');
  const r = await one<{ version: number }>(
    db,
    'update ak.workpapers set title = $2, summary = $3, data = $4, updated_by = $5 where id = $1 returning version',
    [
      id,
      b.title ?? old.title,
      JSON.stringify(kind(old.tool).summary(whole.data)),
      JSON.stringify(whole.data),
      actor.id,
    ],
  );
  await record(db, actor, { ws, company, id, tool: old.tool }, 'changed');
  return { version: r!.version };
}
/** Finished, open again, or gone from the list. A deleted paper stays in the database with its history. */
export async function moveWorkpaper(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  id: string,
  to: 'done' | 'open' | 'deleted',
  version: number | null,
) {
  const old = await load(db, ws, company, id, { version });
  if (old.status === to) return;
  if (to === 'deleted' && old.status === 'done') throw finished();
  // First the event: nobody can add one to a paper that they no longer see.
  await record(
    db,
    actor,
    { ws, company, id, tool: old.tool },
    to === 'done' ? 'finished' : to === 'open' ? 'reopened' : 'deleted',
  );
  await db.query('update ak.workpapers set status = $2, updated_by = $3 where id = $1', [id, to, actor.id]);
}
export async function exportWorkpaper(
  db: Db,
  actor: Actor,
  ws: string,
  company: string,
  id: string,
): Promise<{ files: ExportFile[] }> {
  const r = await load(db, ws, company, id, { version: null });
  const { day } = (await one<{ day: string }>(
    db,
    'select (now() at time zone timezone)::date::text as day from ak.companies where id = $1',
    [company],
  ))!;
  await record(db, actor, { ws, company, id, tool: r.tool }, 'exported');
  return { files: kind(r.tool).files(r.data, day) };
}

/** Approved purchase invoices of these days, to compare with GSTR-2B. */
export async function invoiceRegister(
  db: Db,
  ws: string,
  company: string,
  q: z.output<typeof registerQuery>,
): Promise<InvoiceRegister> {
  await requireCompany(db, ws, company, 'documents.read');
  const found = await rows<GstDoc & { approved: boolean }>(
    db,
    `select coalesce(supplier_gstin, '') as gstin, supplier_name as name, 'invoice' as kind, invoice_number as number, invoice_date::text as date,
       taxable, igst, cgst, sgst, cess, total, status <> 'review' as approved
     from ak.invoices where workspace_id = $1 and company_id = $2 and status <> 'deleted' and invoice_date between $3 and $4
     order by invoice_date, created_at, id limit 10001`,
    [ws, company, q.from, q.to],
  );
  if (found.length > 10_000)
    throw new AppError(422, 'TOO_MANY', 'These are more than 10,000 invoices. Choose fewer days.');
  const approved = found.filter((f) => f.approved);
  return {
    docs: approved.filter((f) => q.all || f.gstin.length === 15).map(({ approved: _a, ...d }) => d),
    unregistered: approved.filter((f) => f.gstin.length !== 15).length,
    waiting: found.length - approved.length,
  };
}
