'use client';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { Point, Trends } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  cx,
  Loaded,
  Num,
  PageHeader,
  Panel,
  StatCell,
  StatStrip,
  Status,
  Timeline,
} from '@accountskit/ui';
import { BarTrend, dayBars } from '@accountskit/ui/charts';
import { Segmented } from '@accountskit/ui/motion';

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
    lastFinishedAt: string | null;
  } | null;
  activity:
    { id: string; occurredAt: string; action: string; result: string; actorEmail: string | null }[] | null;
}

const PERIODS = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['91', '13 weeks'],
] as const;
type Period = (typeof PERIODS)[number][0];

const length = (seconds: number) =>
  seconds < 90
    ? `${Math.round(seconds)} s`
    : seconds < 5400
      ? `${Math.round(seconds / 60)} min`
      : seconds < 129_600
        ? `${Math.round(seconds / 3600)} h`
        : `${Math.round(seconds / 86_400)} days`;

function Signal({ ok, name, children }: { ok: boolean; name: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 bg-canvas p-4 md:p-5">
      <span
        className={cx('mt-1.5 size-2.5 shrink-0 rounded-full', ok ? 'bg-success' : 'bg-destructive')}
        aria-hidden
      />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">
          {name}: {ok ? 'fine' : 'needs attention'}
        </p>
        <p className="mt-0.5 text-caption text-muted">{children}</p>
      </div>
    </div>
  );
}
/** Every signal is read from the database. The worker adds a job each hour, so a longer silence means it is not running. */
function Health({ ops }: { ops: NonNullable<Data['ops']> }) {
  const [now] = useState(() => Date.now());
  const silent = ops.lastFinishedAt ? (now - Date.parse(ops.lastFinishedAt)) / 1000 : null;
  return (
    <section
      aria-label="System health"
      className="grid gap-px overflow-hidden rounded-md border border-hairline bg-hairline shadow-card sm:grid-cols-2 xl:grid-cols-4"
    >
      <Signal ok={silent !== null && silent < 2 * 3600} name="Worker">
        {silent === null ? 'No job has finished yet' : `Last finished a job ${length(silent)} ago`}
      </Signal>
      <Signal ok={(ops.oldestSeconds ?? 0) < 300} name="Queue">
        {ops.queued} waiting, {ops.running} running
        {ops.oldestSeconds !== null && `, oldest due for ${length(ops.oldestSeconds)}`}
      </Signal>
      <Signal ok={!ops.dead} name="Failed jobs">
        {ops.dead ? (
          <Link href="/jobs" className="font-semibold text-primary underline">
            {ops.dead} to look at
          </Link>
        ) : (
          'None'
        )}
      </Signal>
      <Signal ok={!ops.integrationsFailing} name="Integrations">
        {ops.integrations ? `${ops.integrationsFailing} of ${ops.integrations} failing` : 'None connected'}
      </Signal>
    </section>
  );
}

function Growth() {
  const [period, setPeriod] = useState<Period>('30');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error, mutate } = useApi<Trends>(`/admin/trends?days=${period}&tz=${encodeURIComponent(tz)}`);
  const chart = (title: string, unit: [string, string], points: Point[] | undefined) => (
    <Panel key={title} title={title}>
      <p className="mb-4 min-h-9 text-metric font-bold text-ink">
        {points && <Num>{points.reduce((n, p) => n + p.total, 0)}</Num>}
      </p>
      <BarTrend
        name={title}
        unit={unit}
        data={points && dayBars(points)}
        empty="None in this period."
        height={150}
      />
    </Panel>
  );
  return (
    <section aria-label="Growth">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-md font-semibold">Growth</h2>
        <Segmented label="Period" value={period} options={PERIODS} onChange={setPeriod} />
      </div>
      {error ? (
        <div className="space-y-3">
          <Alert tone="danger" title="This did not load">
            {error.message}
          </Alert>
          <Button size="sm" variant="secondary" onClick={() => void mutate()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="grid gap-5 lg:auto-cols-fr lg:grid-flow-col">
          {data?.users !== null && chart('New users', ['user', 'users'], data?.users)}
          {data?.workspaces !== null &&
            chart('New workspaces', ['workspace', 'workspaces'], data?.workspaces)}
          {data?.launches !== null && chart('Tools opened', ['time', 'times'], data?.launches)}
        </div>
      )}
    </section>
  );
}

export default function Overview() {
  const { data, error, mutate, isValidating } = useApi<Data>('/admin/overview');
  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Counted from the live database when this page loads."
        actions={
          <Button size="sm" variant="secondary" busy={isValidating} onClick={() => void mutate()}>
            Refresh
          </Button>
        }
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {(d) => (
          <div className="space-y-6">
            {d.ops && <Health ops={d.ops} />}
            {(d.users || d.workspaces || d.ops) && (
              <StatStrip label="Platform totals">
                {d.users && (
                  <StatCell
                    label="Users"
                    value={d.users.total}
                    note={`${d.users.new7d} new in 7 days, ${d.users.suspended} suspended`}
                    href="/users"
                  />
                )}
                {d.workspaces && (
                  <StatCell
                    label="Workspaces"
                    value={d.workspaces.total}
                    note={`${d.workspaces.suspended} suspended`}
                    href="/workspaces"
                  />
                )}
                {d.workspaces && <StatCell label="Active companies" value={d.workspaces.companies} />}
                {d.workspaces && (
                  <StatCell label="Tool installations" value={d.workspaces.toolInstallations} />
                )}
                {d.ops && (
                  <StatCell label="Tools opened" value={d.ops.launches24h} note="In the last 24 hours" />
                )}
              </StatStrip>
            )}
            {(d.users || d.workspaces || d.ops) && <Growth />}
            <div className="grid items-start gap-5 lg:grid-cols-2">
              {d.activity && (
                <Panel title="Recent staff activity">
                  {d.activity.length ? (
                    <Timeline
                      items={d.activity.map((a) => ({
                        key: a.id,
                        at: a.occurredAt,
                        icon: ShieldCheck,
                        title: <span className="font-mono text-[13px]">{a.action}</span>,
                        detail: a.actorEmail ?? 'System',
                      }))}
                    />
                  ) : (
                    <p className="text-sm text-muted">None yet.</p>
                  )}
                  <Link
                    href="/audit"
                    className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                  >
                    Audit log <ArrowRight size={16} aria-hidden />
                  </Link>
                </Panel>
              )}
              {d.subscriptions && (
                <Panel title="Subscriptions" note="Workspaces by plan and status">
                  {d.subscriptions.length ? (
                    <ul>
                      {d.subscriptions.map((s) => (
                        <li
                          key={s.plan + s.status}
                          className="flex items-center justify-between gap-3 border-b border-hairline-soft py-3 text-sm last:border-0"
                        >
                          <span className="flex items-center gap-2.5 text-ink">
                            {s.plan} <Status value={s.status} />
                          </span>
                          <b className="tnum text-ink">{s.total.toLocaleString('en-IN')}</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">None yet.</p>
                  )}
                </Panel>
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
