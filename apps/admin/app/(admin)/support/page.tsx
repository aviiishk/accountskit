'use client';
import { Eye, LifeBuoy } from 'lucide-react';
import { useState } from 'react';
import type { FileItem } from '@accountskit/contracts';
import { api, RequestError, useApi, useForm, usePages } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Dialog,
  Empty,
  Input,
  Loaded,
  More,
  PageHeader,
  Panel,
  size,
  Status,
  Table,
  Td,
  Textarea,
  useToast,
  when,
} from '@accountskit/ui';
import { useAdmin } from '@/components/admin-shell';

const KIND: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
  'text/csv': 'CSV',
  'text/plain': 'Text',
  'text/xml': 'XML',
  'application/xml': 'XML',
  'image/png': 'PNG picture',
  'image/jpeg': 'JPG picture',
};
interface Request {
  id: string;
  workspaceId: string;
  workspace: string | null;
  operator: string | null;
  mine: boolean;
  reason: string;
  minutes: number;
  approvedBy: string | null;
  expiresAt: string | null;
  createdAt: string;
  state: string;
}
const ABOUT =
  'Time-limited and read-only: the names of a workspace’s documents, never their content. A second person approves it, and the owners are told.';
const STEPS: [string, string][] = [
  ['Ask, with a reason', 'The reason and the ticket are recorded, and the customer sees them.'],
  ['A second person approves', 'Nobody can approve their own request.'],
  [
    'The owners are told',
    'They get a notification when access starts, and see each view in their activity log.',
  ],
  ['It ends by itself', 'After the minutes that were asked for, or earlier if either side ends it.'],
];
function Steps() {
  return (
    <Panel title="How support access works">
      <ol className="grid gap-x-8 sm:grid-cols-2">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="flex gap-4 border-t border-hairline-soft py-3.5 text-sm">
            <span className="tnum text-lg leading-6 font-bold text-primary">{i + 1}</span>
            <span>
              <b className="block font-semibold text-ink">{title}</b>
              {text}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
const end = (r: Request) => (r.state === 'active' ? 'End' : r.mine ? 'Withdraw' : 'Refuse');

export default function Support() {
  const { can } = useAdmin();
  const { data, error, mutate } = useApi<Request[]>('/admin/support/requests');
  const [asking, setAsking] = useState(false);
  const [viewing, setViewing] = useState<Request | null>(null);
  const [failed, setFailed] = useState('');
  const toast = useToast();
  const f = useForm(async (d) => {
    await api('POST', '/admin/support/requests', {
      workspaceId: d.get('workspaceId'),
      reason: d.get('reason'),
      minutes: Number(d.get('minutes')),
    }).catch((e: RequestError) => {
      if (e.code !== 'INVALID_REFERENCE') throw e;
      throw new RequestError(e.status, e.code, e.message, { workspaceId: 'No workspace has this ID.' });
    });
    await mutate();
    setAsking(false);
    toast('Request sent for approval');
  });
  const act = async (path: string, done: string) => {
    setFailed('');
    try {
      await api('POST', path);
      await mutate();
      toast(done);
    } catch (e) {
      setFailed((e as Error).message);
    }
  };
  if (error?.code === 'SUPPORT_ACCESS_DISABLED')
    return (
      <>
        <PageHeader title="Support access" description={ABOUT} />
        <div className="space-y-5">
          <Empty icon={LifeBuoy} title="Switched off">
            {error.message}
          </Empty>
          <Steps />
        </div>
      </>
    );
  if (viewing) return <Viewer r={viewing} close={() => setViewing(null)} />;
  return (
    <>
      <PageHeader
        title="Support access"
        description={ABOUT}
        actions={
          can('admin.support_access.request') && (
            <Button size="sm" onClick={() => setAsking(true)}>
              Request access
            </Button>
          )
        }
      />
      {failed && (
        <div className="mb-4">
          <Alert tone="danger">{failed}</Alert>
        </div>
      )}
      <Loaded {...{ data, error }} retry={mutate}>
        {(list) =>
          list.length === 0 ? (
            <div className="space-y-5">
              <Empty icon={LifeBuoy} title="No requests">
                Most questions can be answered from the workspace&apos;s own page, without any access.
              </Empty>
              <Steps />
            </div>
          ) : (
            <Table label="Support access requests" head={['Workspace', 'Operator', 'Reason', 'State', '']}>
              {list.map((r) => (
                <tr key={r.id}>
                  <Td className="font-semibold text-ink">{r.workspace ?? r.workspaceId}</Td>
                  <Td>
                    {r.operator ?? 'Staff'}
                    <span className="block text-caption text-muted">
                      {when(r.createdAt)}, {r.minutes} min
                    </span>
                  </Td>
                  <Td className="max-w-64 break-words md:min-w-52">{r.reason}</Td>
                  <Td>
                    <Status value={r.state} />
                    {r.state === 'active' && r.expiresAt && (
                      <span className="mt-1 block text-caption text-muted">until {when(r.expiresAt)}</span>
                    )}
                  </Td>
                  <Td>
                    <div className="flex items-center md:justify-end md:max-xl:flex-col md:max-xl:items-end">
                      {r.state === 'requested' && !r.mine && can('admin.support_access.approve') && (
                        <Button
                          size="sm"
                          aria-label={`Approve access to ${r.workspace ?? r.workspaceId}`}
                          onClick={() =>
                            void act(`/admin/support/requests/${r.id}/approve`, 'Access approved')
                          }
                        >
                          Approve
                        </Button>
                      )}
                      {r.state === 'active' && r.mine && (
                        <Button
                          size="sm"
                          aria-label={`Open the documents of ${r.workspace ?? r.workspaceId}`}
                          onClick={() => setViewing(r)}
                        >
                          Open
                        </Button>
                      )}
                      {(r.state === 'active' || r.state === 'requested') &&
                        (r.mine || can('admin.support_access.approve')) && (
                          <Button
                            size="sm"
                            variant="tertiary"
                            aria-label={`${end(r)} access to ${r.workspace ?? r.workspaceId}`}
                            onClick={() =>
                              void act(
                                `/admin/support/requests/${r.id}/revoke`,
                                r.state === 'active' ? 'Access ended' : 'Request closed',
                              )
                            }
                          >
                            {end(r)}
                          </Button>
                        )}
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          )
        }
      </Loaded>
      <Dialog open={asking} onClose={() => setAsking(false)} title="Request support access">
        <form method="post" onSubmit={f.onSubmit} className="space-y-5">
          {f.message && <Alert tone="danger">{f.message}</Alert>}
          <Input
            label="Workspace ID"
            name="workspaceId"
            required
            pattern="[0-9a-fA-F\-]{36}"
            hint="From the workspace's page."
            error={f.fields.workspaceId}
          />
          <Textarea
            label="Reason and ticket"
            name="reason"
            required
            minLength={10}
            maxLength={500}
            hint="The customer sees this."
            error={f.fields.reason}
          />
          <Input
            label="Minutes"
            name="minutes"
            type="number"
            min={5}
            max={240}
            defaultValue={30}
            required
            error={f.fields.minutes}
          />
          <div className="flex justify-end">
            <Button type="submit" busy={f.busy}>
              Send request
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
function Viewer({ r, close }: { r: Request; close: () => void }) {
  const list = usePages<FileItem>(`/admin/support/workspaces/${r.workspaceId}/documents`);
  return (
    <>
      <div
        role="status"
        className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-warning bg-warning-pale px-4 py-2 text-sm text-warning-deep"
      >
        <span className="flex items-center gap-2 font-semibold">
          <Eye size={18} className="shrink-0" aria-hidden />
          Support mode: {r.workspace}. Read-only until {when(r.expiresAt!)}. Each view is recorded.
        </span>
        <Button size="sm" variant="tertiary" onClick={close}>
          Leave support mode
        </Button>
      </div>
      <PageHeader title="Documents" />
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={LifeBuoy} title="No documents" />
          ) : (
            <>
              <Table label="Documents" head={['Name', 'Type', { label: 'Size', numeric: true }, 'Added']}>
                {items.map((d) => (
                  <tr key={d.id}>
                    <Td className="font-semibold text-ink">{d.name}</Td>
                    <Td>{KIND[d.mimeType] ?? d.mimeType}</Td>
                    <Td numeric>{size(d.sizeBytes)}</Td>
                    <Td>{when(d.createdAt)}</Td>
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
