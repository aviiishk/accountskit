'use client';
import { Plug } from 'lucide-react';
import Link from 'next/link';
import { useApi } from '@accountskit/auth/client';
import { PageHeader, Status, Table, Td, Loaded, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

interface Integration {
  id: string;
  provider: string;
  status: string;
  company: string | null;
  lastSyncedAt: string | null;
  lastRun: { status: string; ok: number; failed: number; errorCode: string | null } | null;
}
/** Moving data by file, which works today: what each tool reads, and what it gives back. */
const BY_FILE: [slug: string, name: string, reads: string, gives: string, tally?: true][] = [
  [
    'statement-to-tally',
    'Statement to Tally',
    'Bank statement: PDF, scan, Excel or CSV',
    'Ledgers and vouchers as Tally XML, Excel or CSV',
    true,
  ],
  [
    'invoice-to-accounting',
    'Invoice to Accounting',
    'Purchase invoices: PDF, scan or photo',
    'Ledgers and vouchers as Tally XML, or CSV',
    true,
  ],
  [
    'gst-reconciliation',
    'GST Reconciliation Assistant',
    'GSTR-2B from the portal: JSON or Excel. Purchase register: Excel or CSV',
    'Every document with its result, and a list by supplier, as CSV',
  ],
  [
    'bank-reconciliation',
    'Bank Reconciliation',
    'Bank statement and bank ledger: Excel or CSV',
    'Reconciliation statement and all entries, as CSV',
  ],
  [
    'tds-assistant',
    'TDS Assistant',
    'Payments or bills: Excel or CSV',
    'Payees, payments and due dates, as CSV',
  ],
  [
    'ledger-cleanup',
    'Ledger Cleanup Assistant',
    'List of ledgers: Excel, CSV, or Tally XML',
    'The plan, step by step, as CSV',
  ],
  [
    'party-reconciliation',
    'Party Ledger Reconciliation',
    'Your ledger and theirs: Excel or CSV',
    'Reconciliation between both balances, as CSV',
  ],
  [
    'duplicate-invoices',
    'Duplicate Invoice Detector',
    'Purchase or sales register: Excel or CSV',
    'The register without duplicates, as CSV',
  ],
  [
    'trial-balance',
    'Trial Balance Analyzer',
    'Trial balance: Excel, CSV, or Tally XML',
    'Questions with your answers, as CSV',
  ],
  [
    'register-analyzer',
    'Sales & Purchase Register Analyzer',
    'Sales or purchase register: Excel or CSV',
    'The corrected register and the findings, as CSV',
  ],
];
function NoneYet() {
  return (
    <>
      <div className="mb-6 flex gap-4 rounded-md border border-hairline bg-canvas p-5">
        <Plug size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted" aria-hidden />
        <div className="max-w-2xl text-sm">
          <h2 className="font-semibold text-ink">No direct connection is available yet</h2>
          <p className="mt-1 text-pretty text-muted">
            AccountsKit does not read from or write to Tally or a bank by itself. When a connection is
            released, you set it up here and see its last sync. Until then, data moves as files.
          </p>
        </div>
      </div>
      <h2 className="mb-2.5 text-[15px] font-semibold">What goes in and what comes out</h2>
      <Table label="Files that the tools read and give" head={['Tool', 'Reads', 'Gives back']}>
        {BY_FILE.map(([slug, name, reads, gives, tally]) => (
          <tr key={slug}>
            <Td>
              <Link href={`/tools/${slug}`} className="font-semibold text-primary hover:underline">
                {name}
              </Link>
            </Td>
            <Td>{reads}</Td>
            <Td>
              {gives}
              {tally && <span className="block text-caption text-muted">Tally Prime imports it</span>}
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
export default function Integrations() {
  const { ws } = useWorkspace();
  const { data, error, mutate } = useApi<Integration[]>(`/workspaces/${ws.id}/integrations`);
  return (
    <>
      <PageHeader title="Integrations" description="How data gets into this workspace and out of it." />
      <Loaded {...{ data, error }} retry={mutate}>
        {(list) =>
          list.length === 0 ? (
            <NoneYet />
          ) : (
            <Table
              label="Integrations"
              head={['System', 'Company', 'Status', 'Last sync', { label: 'Records', numeric: true }]}
            >
              {list.map((i) => (
                <tr key={i.id}>
                  <Td className="font-semibold text-ink">{i.provider}</Td>
                  <Td>{i.company ?? 'Whole workspace'}</Td>
                  <Td>
                    <Status value={i.lastRun?.status === 'running' ? 'syncing' : i.status} />
                    {i.lastRun?.errorCode && (
                      <span className="ml-2 text-caption text-muted">{i.lastRun.errorCode}</span>
                    )}
                  </Td>
                  <Td>{i.lastSyncedAt ? when(i.lastSyncedAt) : 'Never'}</Td>
                  <Td numeric>
                    {i.lastRun?.ok ?? 0}
                    {i.lastRun?.failed ? `, ${i.lastRun.failed} failed` : ''}
                  </Td>
                </tr>
              ))}
            </Table>
          )
        }
      </Loaded>
    </>
  );
}
