'use client';
import { Activity } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, usePages } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Empty,
  Loaded,
  More,
  PageHeader,
  sayJob,
  Segmented,
  Status,
  Table,
  Td,
  useToast,
  when,
} from '@accountskit/ui';
import { useAdmin } from '@/components/admin-shell';
import type { Job } from '@/components/jobs';

const STATES = [
  ['', 'All'],
  ['dead', 'Failed'],
  ['queued', 'Pending'],
  ['running', 'Running'],
  ['succeeded', 'Completed'],
] as const;
type State = (typeof STATES)[number][0];
const NONE: Record<State, [string, string]> = {
  '': ['No jobs yet', 'The worker creates its first maintenance job within a minute of starting.'],
  dead: ['No failed jobs', 'A job that fails after its last attempt waits here until someone retries it.'],
  queued: ['Nothing is waiting', 'Jobs appear here between being created and being started.'],
  running: ['Nothing is running now', 'Most jobs finish within seconds.'],
  succeeded: ['Nothing has finished yet', 'Completed jobs are listed here.'],
};
function JobList() {
  const { can } = useAdmin();
  const asked = useSearchParams().get('status');
  const [status, setStatus] = useState<State>(() => STATES.find(([k]) => k === asked)?.[0] ?? '');
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');
  const list = usePages<Job>(`/admin/jobs${status && `?status=${status}`}`);
  const toast = useToast();
  return (
    <>
      <PageHeader
        title="Jobs"
        description="Work done in the background: clearing deleted files, billing events and syncs."
        actions={
          <Button size="sm" variant="secondary" onClick={() => void list.refresh()}>
            Refresh
          </Button>
        }
      />
      <div className="mb-4 max-w-full overflow-x-auto">
        <Segmented label="Status" value={status} options={STATES} onChange={setStatus} />
      </div>
      {failed && (
        <div className="mb-4">
          <Alert tone="danger" title="The job was not queued">
            {failed}
          </Alert>
        </div>
      )}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Activity} title={NONE[status][0]}>
              {NONE[status][1]}
            </Empty>
          ) : (
            <>
              <Table
                label="Jobs"
                head={['Job', 'Status', { label: 'Attempts', numeric: true }, 'Created', 'Finished', '']}
              >
                {items.map((j) => (
                  <tr key={j.id}>
                    <Td>
                      <span className="font-semibold text-ink">{sayJob(j.type)}</span>
                      {j.lastError && (
                        <span className="mt-0.5 block max-w-md font-mono text-caption break-words text-muted">
                          {j.lastError}
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Status value={j.status} />
                    </Td>
                    <Td numeric>
                      {j.attempts} of {j.maxAttempts}
                    </Td>
                    <Td className="whitespace-nowrap">{when(j.createdAt)}</Td>
                    <Td className="whitespace-nowrap">{j.finishedAt && when(j.finishedAt)}</Td>
                    <Td className="text-right">
                      {j.status === 'dead' && can('admin.ops.manage') && (
                        <Button
                          size="sm"
                          variant="secondary"
                          busy={busy === j.id}
                          aria-label={`Retry: ${sayJob(j.type)}`}
                          onClick={async () => {
                            setFailed('');
                            setBusy(j.id);
                            try {
                              await api('POST', `/admin/jobs/${j.id}/retry`);
                              await list.refresh();
                              toast('Job queued again');
                            } catch (e) {
                              setFailed((e as Error).message);
                            } finally {
                              setBusy('');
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
export default function Jobs() {
  return (
    <Suspense>
      <JobList />
    </Suspense>
  );
}
