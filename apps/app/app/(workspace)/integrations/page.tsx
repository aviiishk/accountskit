'use client';
import { Plug } from 'lucide-react';
import { useApi } from '@accountskit/auth/client';
import { Empty, PageHeader, Status, Table, Td, Loaded, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

interface Integration {
  id: string;
  provider: string;
  status: string;
  company: string | null;
  lastSyncedAt: string | null;
  lastRun: { status: string; ok: number; failed: number; errorCode: string | null } | null;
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
            <Empty icon={Plug} title="No integrations available yet">
              Direct connections to accounting systems are not released. To move bank transactions into Tally
              Prime today, export them from Statement to Tally and import the file.
            </Empty>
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
