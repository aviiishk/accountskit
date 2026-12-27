'use client';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Building2, Check, Rocket } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Billing, Overview, Tool, Usage } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  ButtonLink,
  cx,
  Empty,
  Loaded,
  Meter,
  Num,
  PageHeader,
  Panel,
  Ranking,
  Segmented,
  size,
  Skeleton,
  StatCell,
  StatStrip,
  Status,
  Table,
  Td,
  ToolIcon,
  when,
} from '@accountskit/ui';
import { BarTrend, dayBars } from '@accountskit/ui/charts';
import { useWorkspace } from '@/components/workspace';

const PERIODS = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['91', '13 weeks'],
] as const;
type Period = (typeof PERIODS)[number][0];

/** The change is said in words as well, so that the arrow's direction is not the only sign. */
function Change({ now, before, period }: { now: number; before: number; period: string }) {
  if (now === before) return <>Same as the {period} before</>;
  const Icon = now > before ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon size={14} aria-hidden />
      {Math.abs(now - before).toLocaleString('en-IN')} {now > before ? 'more' : 'fewer'} than the {period}{' '}
      before
    </span>
  );
}

function useUsage(period: Period) {
  const { ws } = useWorkspace();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useApi<Usage>(`/workspaces/${ws.id}/usage?days=${period}&tz=${encodeURIComponent(tz)}`);
}

/** How often tools were opened: over time, and for which company. Two views of one figure, so one panel. */
function ToolUse() {
  const { can } = useWorkspace();
  const [period, setPeriod] = useState<Period>('30');
  const { data, error, mutate } = useUsage(period);
  const name = PERIODS.find(([k]) => k === period)![1];
  const top = data?.companies.slice(0, 5) ?? [];
  const rest = data ? data.companies.slice(5).reduce((n, c) => n + c.total, 0) : 0;
  return (
    <Panel
      title="Tool use"
      note="How often tools were opened"
      actions={<Segmented label="Period" value={period} options={PERIODS} onChange={setPeriod} />}
    >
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
        <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            <div className="mb-3 flex min-h-9 flex-wrap items-baseline gap-x-3">
              {data ? (
                <>
                  <p className="text-metric font-bold text-ink">
                    <Num>{data.total}</Num>
                  </p>
                  <p className="text-caption text-muted">
                    <Change now={data.total} before={data.previous} period={name} />
                  </p>
                </>
              ) : (
                <Skeleton className="h-9 w-40" />
              )}
            </div>
            <BarTrend
              name="Tools opened"
              unit={['time', 'times']}
              data={data && dayBars(data.daily)}
              empty="No tool was opened in this period."
              height={200}
            />
          </div>
          <section
            aria-label="By company"
            className="border-hairline max-xl:border-t max-xl:pt-5 xl:border-l xl:pl-8"
          >
            <h3 className="mb-4 text-sm font-semibold">By company</h3>
            {data ? (
              top.length ? (
                <Ranking
                  rows={[
                    ...top.map((c) => ({
                      key: c.id ?? 'none',
                      label: c.name ?? 'Without a company',
                      value: c.total,
                    })),
                    ...(rest
                      ? [{ key: 'rest', label: `${data.companies.length - 5} others`, value: rest }]
                      : []),
                  ]}
                />
              ) : (
                <p className="text-sm text-muted">Nothing in this period.</p>
              )
            ) : (
              <Skeleton className="h-32" />
            )}
            {can('company.read') && data && <More href="/companies">All companies</More>}
          </section>
        </div>
      )}
    </Panel>
  );
}
const More = ({ href, children }: { href: string; children: string }) => (
  <Link
    href={href}
    className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary hover:underline max-md:min-h-11"
  >
    {children} <ArrowRight size={16} aria-hidden />
  </Link>
);

/** The reason most people come here, so it stands first. */
function QuickStart({ tools, usable }: { tools: Tool[]; usable: Tool[] }) {
  const { company } = useWorkspace();
  return (
    <Panel title="Open a tool" note={company ? `For ${company.name}` : 'Choose a company first'}>
      <ul className="-mx-2 grid grid-cols-1 gap-0.5 sm:grid-cols-2 xl:grid-cols-1">
        {tools.slice(0, 6).map((t) => {
          const open = usable.includes(t);
          return (
            <li key={t.slug}>
              <Link
                href={open ? `/tools/${t.slug}` : company ? '/tools' : '/companies'}
                className="group flex min-h-11 items-center gap-3 rounded-sm px-2 py-1.5 transition-colors duration-150 hover:bg-surface-sunken"
              >
                <span
                  className={cx(
                    'grid size-8 shrink-0 place-items-center rounded-sm',
                    open ? 'bg-primary-light text-primary' : 'bg-surface-sunken text-muted',
                  )}
                >
                  <ToolIcon name={t.iconKey} size={17} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{t.name}</span>
                {open ? (
                  <ArrowRight
                    size={16}
                    className="shrink-0 text-muted-soft transition-[translate,color] duration-200 ease-ak group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                ) : t.state === 'available' ? (
                  <span className="text-caption text-muted">Needs a company</span>
                ) : (
                  <Status value={t.state} />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {tools.length > 6 && <More href="/tools">All tools</More>}
    </Panel>
  );
}

/** Shown until the workspace has been used once. Each step is read from real data, not ticked by hand. */
function Setup({ overview, tool }: { overview: Overview; tool: Tool | undefined }) {
  const { company, can } = useWorkspace();
  const steps = [
    {
      done: !!company,
      title: 'Add a company',
      text: 'Tools run for one company at a time.',
      href: '/companies',
    },
    ...(tool
      ? [
          {
            done: overview.recentLaunches.length > 0,
            title: `Open ${tool.name}`,
            text: 'Try it with last month’s statement. The file stays on your computer.',
            href: `/tools/${tool.slug}`,
          },
        ]
      : []),
    ...(can('workspace.members.invite')
      ? [
          {
            done: (overview.members ?? 1) > 1,
            title: 'Invite a colleague',
            text: 'Choose a role and the companies they may see.',
            href: '/members',
          },
        ]
      : []),
  ];
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  if (!next) return null;
  return (
    <Panel title="Set up your workspace" note={`${done} of ${steps.length} done`}>
      <Meter label="Setup progress" value={done} max={steps.length} />
      <ol className="mt-4 grid gap-x-6 gap-y-3 md:auto-cols-fr md:grid-flow-col">
        {steps.map((s) => (
          <li key={s.title} className="flex gap-3">
            <span
              className={cx(
                'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full',
                s.done
                  ? 'bg-primary text-white'
                  : s === next
                    ? 'border-2 border-primary'
                    : 'border-2 border-hairline',
              )}
            >
              {s.done && <Check size={14} strokeWidth={3} className="ak-draw" aria-hidden />}
            </span>
            <div className="text-sm">
              {s.done ? (
                <p className="text-muted">
                  {s.title}
                  <span className="sr-only"> (done)</span>
                </p>
              ) : (
                <>
                  <Link
                    href={s.href}
                    className="inline-flex min-h-6 items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    {s.title} <ArrowRight size={15} aria-hidden />
                  </Link>
                  <p className="text-muted">{s.text}</p>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** The last tools opened, as a table: many entries differ only in the time or the person. */
function Recent({ launches }: { launches: Overview['recentLaunches'] }) {
  const { can } = useWorkspace();
  if (!launches.length)
    return (
      <Empty icon={Rocket} title="Nothing yet">
        Open a tool and it appears here.
      </Empty>
    );
  return (
    <section aria-label="Recent tool use">
      <div className="mb-2.5 flex items-center justify-between gap-4">
        <h2 className="text-[15px] font-semibold">Recent tool use</h2>
        {can('audit.read') && (
          <Link
            href="/activity"
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary hover:underline max-md:min-h-11"
          >
            Full activity log <ArrowRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      <Table label="Recent tool use" head={['Tool', 'Company', 'Opened by', 'When']}>
        {launches.map((r, i) => (
          <tr key={`${r.at}${i}`}>
            <Td className="font-semibold text-ink">{r.tool}</Td>
            <Td>{r.company}</Td>
            <Td>{r.user}</Td>
            <Td className="tnum whitespace-nowrap text-muted">{when(r.at)}</Td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

const TODAY = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Home() {
  const { me, ws, company, can } = useWorkspace();
  const on = ws.status === 'active';
  const o = useApi<Overview>(on ? `/workspaces/${ws.id}/overview` : null);
  const tools = useApi<Tool[]>(can('tools.read') ? `/workspaces/${ws.id}/tools` : null);
  const billing = useApi<Billing>(can('billing.read') ? `/workspaces/${ws.id}/billing` : null);
  if (!on) return null;
  const usable = tools.data?.filter((t) => t.state === 'available' && (company || !t.companyScoped)) ?? [];
  return (
    <>
      <PageHeader
        title={me.user.fullName ? `Hello, ${me.user.fullName.split(' ')[0]}` : 'Overview'}
        description={TODAY.format(new Date())}
        actions={
          usable[0] && (
            <ButtonLink href={usable.length > 1 ? '/tools' : `/tools/${usable[0].slug}`} size="sm">
              {usable.length > 1 ? 'Choose a tool' : 'Open your tool'} <ArrowRight size={16} aria-hidden />
            </ButtonLink>
          )
        }
      />
      {!company && !can('company.create') && (
        <div className="mb-5">
          <Empty icon={Building2} title="No company yet">
            Tools run for one company at a time. Ask an admin to add one or to give you access.
          </Empty>
        </div>
      )}
      <Loaded data={o.data} error={o.error} retry={o.mutate}>
        {(d) => (
          <div className="space-y-4">
            {can('company.create') && (
              <Setup overview={d} tool={tools.data?.find((t) => t.state === 'available')} />
            )}
            <StatStrip label="Summary">
              <StatCell label="Active tools" value={d.toolsEnabled} href="/tools" />
              {d.members !== null && <StatCell label="Members" value={d.members} href="/members" />}
              <StatCell
                label="Documents"
                value={d.documents}
                note={
                  d.storage && (
                    <span className="block space-y-1.5">
                      <Meter
                        label="Document storage"
                        value={d.storage.usedBytes}
                        max={d.storage.limitBytes}
                      />
                      <span className="block">
                        {size(d.storage.usedBytes)} of{' '}
                        {(d.storage.limitBytes / 1024 ** 3).toLocaleString('en-IN')} GB
                      </span>
                    </span>
                  )
                }
              />
              <StatCell
                label="Integrations"
                value={d.integrations.total}
                note={
                  d.integrations.failing
                    ? `${d.integrations.failing} failing`
                    : d.integrations.total
                      ? 'All healthy'
                      : 'None connected'
                }
              />
              {billing.data?.plan && (
                <StatCell
                  label="Plan"
                  value={billing.data.plan.name}
                  note={billing.data.status && <Status value={billing.data.status} />}
                />
              )}
            </StatStrip>
            <div className="grid items-stretch gap-4 has-[details[open]]:items-start xl:grid-cols-[minmax(0,1fr)_340px]">
              {tools.data && (
                <div className="flex min-w-0 xl:order-last [&>*]:flex-1">
                  <QuickStart tools={tools.data} usable={usable} />
                </div>
              )}
              {can('tools.read') && <ToolUse />}
            </div>
            <Recent launches={d.recentLaunches} />
          </div>
        )}
      </Loaded>
    </>
  );
}
