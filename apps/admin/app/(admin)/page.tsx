'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { Point, Trends } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import {
  Button,
  cx,
  Loaded,
  Num,
  PageHeader,
  ProblemNote,
  Panel,
  say,
  Segmented,
  Skeleton,
  Status,
  Timeline,
  ToolIcon,
  WhenNear,
} from '@accountskit/ui';
import { BarTrend, dayBars } from '@accountskit/ui/charts';
import { SignalMark, useSignals, Verdict, type Ops } from '@/components/signals';
import { eventIcon } from '@/components/event';

export interface OverviewData {
  users: { total: number; suspended: number; new7d: number } | null;
  workspaces: { total: number; suspended: number; companies: number; toolInstallations: number } | null;
  subscriptions: { plan: string; status: string; total: number }[] | null;
  ops: Ops | null;
  activity:
    { id: string; occurredAt: string; action: string; result: string; actorEmail: string | null }[] | null;
}

const PERIODS = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['91', '13 weeks'],
] as const;
type Period = (typeof PERIODS)[number][0];
const trends = (days: Period) =>
  `/admin/trends?days=${days}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
const n = (v: number) => v.toLocaleString('en-IN');

function Health({ ops }: { ops: Ops }) {
  const signals = useSignals(ops);
  return (
    <section aria-label="System health" className="p-5 md:p-6">
      <Verdict signals={signals} />
      <dl className="mt-5 border-t border-hairline">
        {signals.map((s) => (
          <div
            key={s.key}
            className="flex flex-wrap items-baseline gap-x-4 border-b border-hairline-soft py-2.5 text-sm last:border-0 last:pb-0"
          >
            <dt className="w-26 shrink-0 font-semibold text-ink">{s.name}</dt>
            <dd className="min-w-0 flex-1 text-body">{s.found}</dd>
            <dd className="shrink-0">
              <SignalMark ok={s.ok} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
/** One line of the register: what is counted, a remark, and the figure in its own column. */
function Entry({ label, note, value, href }: { label: string; note?: string; value: number; href?: string }) {
  const inside = (
    <>
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-ink">{label}</span>
        {note && <span className="block text-caption text-muted">{note}</span>}
      </span>
      <span className="text-lg font-bold text-ink">
        <Num>{value}</Num>
      </span>
    </>
  );
  const row = 'flex items-center gap-4 border-b border-hairline-soft px-5 py-2.5 text-sm md:px-6';
  return (
    <li className="group">
      {href ? (
        <Link
          href={href}
          className={cx(
            row,
            'transition-colors duration-150 -outline-offset-2 group-last:border-0 hover:bg-surface',
          )}
        >
          {inside}
        </Link>
      ) : (
        <span className={cx(row, 'group-last:border-0')}>{inside}</span>
      )}
    </li>
  );
}
function Register({ d }: { d: OverviewData }) {
  return (
    <section aria-label="Platform totals" className="py-3 md:py-4">
      <ul>
        {d.users && (
          <Entry
            label="Users"
            note={`${n(d.users.new7d)} joined in the last 7 days, ${n(d.users.suspended)} suspended`}
            value={d.users.total}
            href="/users"
          />
        )}
        {d.workspaces && (
          <>
            <Entry
              label="Workspaces"
              note={`${n(d.workspaces.suspended)} suspended`}
              value={d.workspaces.total}
              href="/workspaces"
            />
            <Entry label="Companies" note="Not archived" value={d.workspaces.companies} />
            <Entry
              label="Tools switched on"
              note="Counted once for each workspace"
              value={d.workspaces.toolInstallations}
              href="/tools"
            />
          </>
        )}
        {d.ops && <Entry label="Tools opened" note="In the last 24 hours" value={d.ops.launches24h} />}
      </ul>
    </section>
  );
}

const SERIES = [
  ['launches', 'Tools opened', ['time', 'times']],
  ['users', 'New users', ['user', 'users']],
  ['workspaces', 'New workspaces', ['workspace', 'workspaces']],
] as const;
/** One chart, and the figures beside it choose what it draws. */
function Growth({
  growth: { data, error, mutate },
  period,
  setPeriod,
}: {
  growth: ReturnType<typeof useApi<Trends>>;
  period: Period;
  setPeriod: (p: Period) => void;
}) {
  const [wanted, setWanted] = useState<(typeof SERIES)[number][0]>('launches');
  const mine = SERIES.filter(([k]) => !data || data[k] !== null);
  const [key, name, unit] = mine.find(([k]) => k === wanted) ?? mine[0] ?? SERIES[0];
  const points = data?.[key];
  const sum = (p: Point[]) => p.reduce((t, x) => t + x.total, 0);
  return (
    <Panel
      title="Growth"
      actions={<Segmented label="Period" value={period} options={PERIODS} onChange={setPeriod} />}
    >
      {error ? (
        <ProblemNote error={error} retry={() => mutate()} />
      ) : (
        <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div
            role="radiogroup"
            aria-label="What the chart shows"
            className="grid content-start gap-1 max-lg:grid-cols-3"
          >
            {mine.map(([k, label]) => (
              <label
                key={k}
                className={cx(
                  'relative block cursor-pointer rounded-sm border-l-3 px-3 py-2.5 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-primary',
                  k === key ? 'border-primary bg-primary-light' : 'border-transparent hover:bg-surface',
                )}
              >
                <input
                  type="radio"
                  name="series"
                  checked={k === key}
                  onChange={() => setWanted(k)}
                  className="sr-only"
                />
                <span className="block text-[13px] text-body">{label}</span>
                <span className="block min-h-7 text-lg font-bold text-ink">
                  {data?.[k] ? <Num>{sum(data[k])}</Num> : <span className="text-muted">·</span>}
                </span>
              </label>
            ))}
          </div>
          <BarTrend
            name={name}
            unit={[...unit]}
            data={points ? dayBars(points) : undefined}
            empty="None in this period."
            height={230}
          />
        </div>
      )}
    </Panel>
  );
}

interface Tool {
  slug: string;
  name: string;
  iconKey: string;
  lifecycle: string;
  visibility: string;
  installations: number;
  launches7d: number;
}
/** The counting is slow with many workspaces, so it is asked for only by those who scroll to it. */
function Adoption() {
  return (
    <Panel
      title="Tools in use"
      note="Opened in the last 7 days"
      actions={<More href="/tools">Tool registry</More>}
    >
      <WhenNear waiting={<Skeleton className="h-96 w-full" />}>
        <Launches />
      </WhenNear>
    </Panel>
  );
}
function Launches() {
  const { data, error, mutate } = useApi<Tool[]>('/admin/tools');
  return (
    <Loaded {...{ data, error }} retry={mutate}>
      {(all) => {
        const tools = all
          .filter((t) => t.visibility === 'customer')
          .sort((a, b) => b.launches7d - a.launches7d);
        const top = Math.max(1, ...tools.map((t) => t.launches7d));
        return (
          <ul>
            {tools.map((t) => (
              <li
                key={t.slug}
                className="grid grid-cols-[20px_minmax(0,1fr)_64px_44px] items-center gap-x-3 border-b border-hairline-soft py-2 text-sm last:border-0"
              >
                <span className="text-muted">
                  <ToolIcon name={t.iconKey} size={18} />
                </span>
                <span className="min-w-0 truncate text-ink" title={t.name}>
                  {t.name}
                  {t.lifecycle !== 'active' && (
                    <span className="ml-1.5 text-caption text-muted">{t.lifecycle}</span>
                  )}
                </span>
                <span className="h-1.5 rounded-full bg-surface-sunken" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${(t.launches7d / top) * 100}%` }}
                  />
                </span>
                <b className="tnum text-right font-semibold text-ink">{n(t.launches7d)}</b>
              </li>
            ))}
          </ul>
        );
      }}
    </Loaded>
  );
}
function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline md:min-h-6"
    >
      {children} <ArrowRight size={15} aria-hidden />
    </Link>
  );
}

export default function Overview() {
  const { data, error, mutate, isValidating } = useApi<OverviewData>('/admin/overview');
  // Both are asked for at once. Inside the chart, the second question would wait for the first answer.
  const [period, setPeriod] = useState<Period>('30');
  const growth = useApi<Trends>(trends(period));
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
        {(d) => {
          const counted = d.users || d.workspaces || d.ops;
          return (
            <div className="space-y-5">
              {counted && (
                <div
                  className={cx(
                    'grid overflow-hidden rounded-md border border-hairline bg-canvas shadow-card max-lg:divide-y lg:divide-x divide-hairline',
                    d.ops && 'lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]',
                  )}
                >
                  {d.ops && <Health ops={d.ops} />}
                  <Register d={d} />
                </div>
              )}
              {counted && <Growth {...{ growth, period, setPeriod }} />}
              <div className="grid items-start gap-5 lg:grid-cols-2">
                {d.activity && (
                  <Panel
                    title="What staff did last"
                    note="From the audit log"
                    actions={<More href="/audit">Audit log</More>}
                  >
                    {d.activity.length ? (
                      <Timeline
                        items={d.activity.map((a) => ({
                          key: a.id,
                          at: a.occurredAt,
                          icon: eventIcon(a.action),
                          title: (
                            <>
                              {say(a.action)}
                              {a.result !== 'success' && (
                                <span className="ml-2">
                                  <Status value={a.result} />
                                </span>
                              )}
                            </>
                          ),
                          detail: a.actorEmail ?? 'System',
                        }))}
                      />
                    ) : (
                      <p className="text-sm text-muted">Nothing yet.</p>
                    )}
                  </Panel>
                )}
                <div className="space-y-5">
                  <Adoption />
                  {d.subscriptions && (
                    <Panel
                      title="Plans"
                      note="Workspaces on each plan"
                      actions={<More href="/plans">Plans</More>}
                    >
                      {d.subscriptions.length ? (
                        <ul>
                          {d.subscriptions.map((s) => (
                            <li
                              key={s.plan + s.status}
                              className="flex items-center justify-between gap-3 border-b border-hairline-soft py-2.5 text-sm last:border-0"
                            >
                              <span className="flex items-center gap-2.5 text-ink">
                                {s.plan} <Status value={s.status} />
                              </span>
                              <b className="tnum font-semibold text-ink">{n(s.total)}</b>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-muted">No workspace has a plan yet.</p>
                      )}
                    </Panel>
                  )}
                </div>
              </div>
              <p className="text-caption text-muted">
                API error rates are not shown. They come from the hosting provider&apos;s monitoring, which is
                not set up yet.
              </p>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
