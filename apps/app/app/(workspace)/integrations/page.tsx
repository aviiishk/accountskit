'use client';
import { ArrowRight, Plug } from 'lucide-react';
import Link from 'next/link';
import { useApi } from '@accountskit/auth/client';
import { PageHeader, Panel, Status, Table, Td, Loaded, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

interface Integration {
  id: string;
  provider: string;
  status: string;
  company: string | null;
  lastSyncedAt: string | null;
  lastRun: { status: string; ok: number; failed: number; errorCode: string | null } | null;
}
/** Moving data by file, which works today. Each line is something a released tool does. */
const BY_FILE: [string, string, string][] = [
  ['Bank transactions into Tally Prime', 'Statement to Tally', '/tools/statement-to-tally'],
  ['Purchase invoices into Tally Prime', 'Invoice to Accounting', '/tools/invoice-to-accounting'],
  ['The bank ledger from your books, as Excel or CSV', 'Bank Reconciliation', '/tools/bank-reconciliation'],
  ['The list of accounts from Tally, as XML', 'Ledger Cleanup Assistant', '/tools/ledger-cleanup'],
];
function NoneYet() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section className="rounded-md border border-dashed border-hairline bg-canvas p-6 md:p-8">
        <span className="grid size-11 place-items-center rounded-sm bg-surface-sunken text-muted">
          <Plug size={22} strokeWidth={1.75} aria-hidden />
        </span>
        <h2 className="mt-4 text-md font-semibold">No integrations available yet</h2>
        <p className="mt-1.5 text-sm text-pretty text-muted">
          Direct connections to accounting systems are not released. When one is, it is set up here and shows
          its status and its last sync.
        </p>
      </section>
      <Panel title="What works today" note="Data moves by file">
        <ul className="-mx-2">
          {BY_FILE.map(([what, tool, href]) => (
            <li key={href} className="border-b border-hairline-soft last:border-0">
              <Link
                href={href}
                className="group flex min-h-14 items-center gap-4 rounded-sm px-2 py-2 transition-colors duration-150 hover:bg-surface"
              >
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-semibold text-ink">{what}</span>
                  <span className="text-muted">{tool}</span>
                </span>
                <ArrowRight
                  size={16}
                  className="shrink-0 text-muted-soft transition-[translate,color] duration-200 ease-ak group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
export default function Integrations() {
  const { ws } = useWorkspace();
  const { data, error, mutate } = useApi<Integration[]>(`/workspaces/${ws.id}/integrations`);
  return (
    <>
      <PageHeader title="Integrations" description="Connections between this workspace and other systems." />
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
