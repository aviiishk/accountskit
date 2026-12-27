'use client';
import { Check } from 'lucide-react';
import type { Billing, Overview } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import {
  Loaded,
  Meter,
  onDay,
  PageHeader,
  Panel,
  ProblemNote,
  size,
  Skeleton,
  Status,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

/** What the workspace uses now, counted by the server. Only storage has a limit. */
function Use() {
  const { ws } = useWorkspace();
  const { data, error, mutate } = useApi<Overview>(`/workspaces/${ws.id}/overview`);
  const active = ws.companies.filter((c) => c.status === 'active').length;
  if (error)
    return (
      <div className="mt-4">
        <ProblemNote error={error} retry={mutate} />
      </div>
    );
  if (!data) return <Skeleton className="mt-4 h-32 w-full" />;
  const facts: [string, number | null][] = [
    ['Companies', active],
    ['Members', data.members],
    ['Documents', data.documents],
    ['Tools switched on', data.toolsEnabled],
  ];
  return (
    <Panel title="In use now" className="mt-4">
      <dl className="tnum grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
        {facts.map(
          ([label, value]) =>
            value !== null && (
              <div key={label} className="border-l-2 border-hairline pl-3.5">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-0.5 text-lg font-bold text-ink">{value.toLocaleString('en-IN')}</dd>
              </div>
            ),
        )}
      </dl>
      {data.storage && (
        <div className="mt-6 border-t border-hairline-soft pt-4">
          <p className="mb-2 flex flex-wrap justify-between gap-x-4 text-sm">
            <span className="text-muted">Document storage</span>
            <span className="tnum text-ink">
              {size(data.storage.usedBytes)} of{' '}
              {(data.storage.limitBytes / 1024 ** 3).toLocaleString('en-IN')} GB
            </span>
          </p>
          <Meter label="Document storage" value={data.storage.usedBytes} max={data.storage.limitBytes} />
        </div>
      )}
    </Panel>
  );
}

export default function BillingPage() {
  const { ws } = useWorkspace();
  const { data, error, mutate } = useApi<Billing>(`/workspaces/${ws.id}/billing`);
  return (
    <>
      <PageHeader
        title="Billing"
        description="The plan of this workspace, what it includes and what is in use."
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(b) => (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Panel title="Current plan" actions={b.status && <Status value={b.status} />}>
              <p className="text-xl font-bold tracking-tight text-ink">{b.plan?.name ?? 'No plan'}</p>
              {b.plan && <p className="mt-1.5 text-sm text-pretty text-body">{b.plan.description}</p>}
              <dl className="mt-5 divide-y divide-hairline-soft border-t border-hairline-soft text-sm">
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-muted">Workspace</dt>
                  <dd className="min-w-0 text-right break-words text-ink">{ws.name}</dd>
                </div>
                {b.currentPeriodEnd && (
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-muted">Current period ends</dt>
                    <dd className="text-ink">{onDay(b.currentPeriodEnd)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-muted">Online payment</dt>
                  <dd className="text-ink">{b.providerConnected ? 'Set up' : 'Not set up yet'}</dd>
                </div>
              </dl>
              {!b.providerConnected && (
                <p className="mt-3 text-sm text-pretty text-muted">
                  Nothing is charged. Prices will be shown here before any payment is asked for.
                </p>
              )}
            </Panel>
            <Panel
              title="Included tools"
              note={b.entitlements.length ? `${b.entitlements.length} with this plan` : undefined}
            >
              {b.entitlements.length ? (
                <ul className="grid gap-x-8 sm:grid-cols-2">
                  {b.entitlements.map((e) => (
                    <li
                      key={e}
                      className="flex min-h-11 items-center gap-2.5 border-b border-hairline-soft text-sm text-ink"
                    >
                      <Check size={17} className="shrink-0 text-success-deep" aria-hidden />
                      {e}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">None</p>
              )}
            </Panel>
          </div>
        )}
      </Loaded>
      <Use />
    </>
  );
}
