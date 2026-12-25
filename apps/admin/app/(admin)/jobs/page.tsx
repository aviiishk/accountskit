'use client';
import { Activity } from 'lucide-react';
import { useState } from 'react';
import { api, usePages } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Empty,
  Loaded,
  MiniSelect,
  More,
  PageHeader,
  Status,
  Table,
  Td,
  useToast,
  when,
} from '@accountskit/ui';
import { useAdmin } from '@/components/admin-shell';

interface Job {
  id: string;
  type: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: string;
}
export default function Jobs() {
  const { can } = useAdmin();
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState('');
  const list = usePages<Job>(`/admin/jobs${status && `?status=${status}`}`);
  const toast = useToast();
  return (
    <>
      <PageHeader
        title="Jobs"
        description="Background work: scheduled maintenance, billing events and syncs."
        actions={
          <>
            <MiniSelect label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any status</option>
              <option value="dead">Failed</option>
              <option value="queued">Pending</option>
              <option value="running">Running</option>
              <option value="succeeded">Completed</option>
            </MiniSelect>
            <Button size="sm" variant="secondary" className="h-11!" onClick={() => void list.refresh()}>
              Refresh
            </Button>
          </>
        }
      />
      {failed && (
        <div className="mb-4">
          <Alert tone="danger">{failed}</Alert>
        </div>
      )}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Activity} title="No jobs here">
              The worker creates its first maintenance job within a minute of starting.
            </Empty>
          ) : (
            <>
              <Table
                label="Jobs"
                head={['Type', 'Status', { label: 'Attempts', numeric: true }, 'Last error', 'Created', '']}
              >
                {items.map((j) => (
                  <tr key={j.id}>
                    <Td className="font-mono text-[13px]">{j.type}</Td>
                    <Td>
                      <Status value={j.status} />
                    </Td>
                    <Td numeric>
                      {j.attempts} of {j.maxAttempts}
                    </Td>
                    <Td className="font-mono text-caption">{j.lastError}</Td>
                    <Td className="whitespace-nowrap">{when(j.createdAt)}</Td>
                    <Td className="text-right">
                      {j.status === 'dead' && can('admin.ops.manage') && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            setFailed('');
                            try {
                              await api('POST', `/admin/jobs/${j.id}/retry`);
                              await list.refresh();
                              toast('Job queued again');
                            } catch (e) {
                              setFailed((e as Error).message);
                            }
                          }}
                        >
                          Retry
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </Table>
              <More more={list.more} busy={list.loadingMore} />
            </>
          )
        }
      </Loaded>
    </>
  );
}
