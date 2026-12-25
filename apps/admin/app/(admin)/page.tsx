'use client';
import { useApi } from '@accountskit/auth/client';
import { Badge, Button, Card, Loaded, PageHeader, Stat, Status, when } from '@accountskit/ui';

interface Data {
  users: { total: number; suspended: number; new7d: number } | null;
  workspaces: { total: number; suspended: number; companies: number; toolInstallations: number } | null;
  subscriptions: { plan: string; status: string; total: number }[] | null;
  ops: {
    queued: number;
    running: number;
    dead: number;
    oldestSeconds: number | null;
    integrations: number;
    integrationsFailing: number;
    launches24h: number;
  } | null;
  activity:
    { id: string; occurredAt: string; action: string; result: string; actorEmail: string | null }[] | null;
}
export default function Overview() {
  const { data, error, mutate, isValidating } = useApi<Data>('/admin/overview');
  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Counted from the live database when this page loads. Time windows are rolling and end now."
        actions={
          <Button size="sm" variant="secondary" busy={isValidating} onClick={() => void mutate()}>
            Refresh
          </Button>
        }
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(d) => (
          <div className="space-y-8">
            <section
              aria-label="Platform totals"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {d.users && (
                <Stat
                  label="Users"
                  value={d.users.total}
                  note={`${d.users.new7d} new in 7 days, ${d.users.suspended} suspended`}
                />
              )}
              {d.workspaces && (
                <>
                  <Stat
                    label="Workspaces"
                    value={d.workspaces.total}
                    note={`${d.workspaces.suspended} suspended`}
                  />
                  <Stat label="Active companies" value={d.workspaces.companies} />
                  <Stat label="Tool installations" value={d.workspaces.toolInstallations} />
                </>
              )}
            </section>
            {d.ops && (
              <section>
                <h2 className="mb-3 text-md font-semibold">Operations</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Stat label="Tool launches, 24 hours" value={d.ops.launches24h} />
                  <Stat
                    label="Jobs waiting"
                    value={d.ops.queued}
                    note={
                      d.ops.oldestSeconds !== null
                        ? `Oldest ready job: ${d.ops.oldestSeconds} s`
                        : 'Nothing overdue'
                    }
                  />
                  <Stat
                    label="Failed jobs"
                    value={d.ops.dead}
                    note={
                      d.ops.dead ? (
                        <Badge tone="danger">Needs attention</Badge>
                      ) : (
                        <Badge tone="success">Healthy</Badge>
                      )
                    }
                  />
                  <Stat
                    label="Integrations failing"
                    value={`${d.ops.integrationsFailing} of ${d.ops.integrations}`}
                  />
                </div>
              </section>
            )}
            <div className="grid gap-5 lg:grid-cols-2">
              {d.subscriptions && (
                <Card>
                  <h2 className="mb-3 text-md font-semibold">Subscriptions</h2>
                  {d.subscriptions.length ? (
                    <ul>
                      {d.subscriptions.map((s) => (
                        <li
                          key={s.plan + s.status}
                          className="flex items-center justify-between gap-3 border-b border-hairline-soft py-2.5 text-sm last:border-0"
                        >
                          <span className="flex items-center gap-2">
                            {s.plan} <Status value={s.status} />
                          </span>
                          <b className="tnum">{s.total}</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">None yet.</p>
                  )}
                </Card>
              )}
              {d.activity && (
                <Card>
                  <h2 className="mb-3 text-md font-semibold">Recent admin activity</h2>
                  {d.activity.length ? (
                    <ul>
                      {d.activity.map((a) => (
                        <li key={a.id} className="border-b border-hairline-soft py-2.5 text-sm last:border-0">
                          <span className="font-mono text-[13px]">{a.action}</span>
                          <span className="block text-caption text-muted">
                            {a.actorEmail ?? 'System'} · {when(a.occurredAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">None yet.</p>
                  )}
                </Card>
              )}
            </div>
            <p className="text-caption text-muted">
              API error rates come from the hosting provider&apos;s logs and are not shown here until
              monitoring is set up.
            </p>
          </div>
        )}
      </Loaded>
    </>
  );
}
