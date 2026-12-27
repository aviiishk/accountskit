'use client';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Building2, Check } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type {
  Billing,
  InvoiceItem,
  Overview,
  Tool,
  Usage,
  WorkpaperItem,
  WorkpaperTool,
} from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import {
  cx,
  Empty,
  Loaded,
  Meter,
  Num,
  PageHeader,
  ProblemNote,
  Panel,
  Ranking,
  Segmented,
  size,
  Skeleton,
  Status,
  ToolIcon,
  when,
} from '@accountskit/ui';
import { BarTrend, dayBars } from '@accountskit/ui/charts';
import { useWorkspace } from '@/components/workspace';
import { TOOL_FACTS, whatIsOpen } from '@/lib/tools';

const NAMES: Record<WorkpaperTool, string> = {
  'gst-reconciliation': 'GST Reconciliation Assistant',
  'bank-reconciliation': 'Bank Reconciliation',
  'tds-assistant': 'TDS Assistant',
  'ledger-cleanup': 'Ledger Cleanup Assistant',
  'party-reconciliation': 'Party Ledger Reconciliation',
  'duplicate-invoices': 'Duplicate Invoice Detector',
  'trial-balance': 'Trial Balance Analyzer',
  'register-analyzer': 'Sales & Purchase Register Analyzer',
};
const ICONS: Record<WorkpaperTool, string> = {
  'gst-reconciliation': 'scale',
  'bank-reconciliation': 'landmark',
  'tds-assistant': 'calculator',
  'ledger-cleanup': 'list-checks',
  'party-reconciliation': 'handshake',
  'duplicate-invoices': 'copy',
  'trial-balance': 'columns',
  'register-analyzer': 'table',
};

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
        <ProblemNote error={error} retry={() => mutate()} />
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

/** What was begun and is not finished: the reason most people come back. */
function Desk({ papers, invoices }: { papers: WorkpaperItem[]; invoices: InvoiceItem[] }) {
  const { company } = useWorkspace();
  const [all, setAll] = useState(false);
  const shown = all ? papers : papers.slice(0, 6);
  const waiting = papers.length + (invoices.length ? 1 : 0);
  return (
    <section
      aria-labelledby="desk"
      className="overflow-hidden rounded-md border border-hairline bg-canvas shadow-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 pt-4 pb-3 md:px-6 md:pt-5">
        <h2 id="desk" className="text-md font-bold">
          Pick up where you left off
        </h2>
        <p className="text-[13px] text-muted">{company!.name}</p>
      </div>
      {!waiting ? (
        <p className="border-t border-hairline px-4 py-6 text-sm md:px-6">
          Nothing is waiting. Results that you save and do not finish are listed here.
        </p>
      ) : (
        <ul>
          {invoices.length > 0 && (
            <DeskRow
              href="/tools/invoice-to-accounting"
              icon="receipt"
              title={
                invoices.length === 1
                  ? `Invoice of ${invoices[0]!.supplierName || 'an unknown supplier'}`
                  : `${invoices.length.toLocaleString('en-IN')} invoices`
              }
              tool="Invoice to Accounting"
              open="to review and approve"
              last={when(invoices[0]!.createdAt)}
            />
          )}
          {shown.map((p) => (
            <DeskRow
              key={p.id}
              href={`/tools/${p.tool}/${p.id}`}
              icon={ICONS[p.tool]}
              title={p.title}
              tool={NAMES[p.tool]}
              open={whatIsOpen(p)}
              last={`${when(p.updatedAt)}, ${p.updatedBy}`}
            />
          ))}
        </ul>
      )}
      {papers.length > 6 && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="flex min-h-11 w-full items-center border-t border-hairline px-4 text-sm font-semibold text-primary -outline-offset-2 hover:bg-surface md:px-6"
        >
          {all ? 'Show fewer' : `Show all ${papers.length}`}
        </button>
      )}
    </section>
  );
}
function DeskRow({
  href,
  icon,
  title,
  tool,
  open,
  last,
}: {
  href: string;
  icon: string;
  title: string;
  tool: string;
  open: string | null;
  last: string;
}) {
  return (
    <li className="border-t border-hairline">
      <Link
        href={href}
        className="group grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 transition-colors duration-150 -outline-offset-2 hover:bg-surface md:grid-cols-[1.5rem_minmax(0,1.5fr)_minmax(0,1fr)_auto] md:gap-x-4 md:px-6"
      >
        <span className="text-primary max-md:self-start max-md:pt-0.5">
          <ToolIcon name={icon} size={20} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">{title}</span>
          <span className="block truncate text-caption text-muted">{tool}</span>
        </span>
        <span className="min-w-0 max-md:col-start-2 max-md:row-start-2 max-md:mt-1">
          <span
            className={cx(
              'block text-sm md:truncate',
              open ? 'font-semibold text-warning-deep' : 'text-success-deep',
            )}
          >
            {open ?? 'Nothing left to check'}
          </span>
          <span className="block truncate text-caption text-muted">{last}</span>
        </span>
        <ArrowRight
          size={17}
          className="text-muted-soft transition-[translate,color] duration-200 ease-ak group-hover:translate-x-0.5 group-hover:text-primary max-md:row-span-2 max-md:row-start-1 max-md:[grid-column-start:3]"
          aria-hidden
        />
      </Link>
    </li>
  );
}

/** The tools of this person: those used lately first, then in the order of the list. */
function StartSomething({
  id,
  tools,
  recent,
}: {
  /** It stands beside the open work on a wide screen, and under it on a small one. */
  id: string;
  tools: Tool[];
  recent: Overview['recentLaunches'];
}) {
  const { company } = useWorkspace();
  const uses = (t: Tool) => recent.filter((r) => r.slug === t.slug).length;
  const usable = tools.filter((t) => t.state === 'available' && (company || !t.companyScoped));
  const list = usable.toSorted((a, b) => uses(b) - uses(a)).slice(0, 5);
  return (
    <section aria-labelledby={id} className="rounded-md bg-ink p-4 text-white md:p-5">
      <h2 id={id} className="text-md font-bold text-white">
        Start something
      </h2>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-white/80">
          {company ? 'No tool is switched on for you.' : 'Tools need a company. Add one first.'}
        </p>
      ) : (
        <ul className="mt-2">
          {list.map((t) => (
            <li key={t.slug} className="border-t border-white/15 first:border-t-0">
              <Link
                href={`/tools/${t.slug}`}
                className="group flex min-h-14 items-center gap-3 rounded-[4px] py-2 outline-white!"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-white group-hover:underline">
                    {t.name}
                  </span>
                  <span className="block text-[13px] text-pretty text-white/75">
                    {TOOL_FACTS[t.slug]?.line ?? t.category}
                  </span>
                </span>
                <ArrowRight
                  size={17}
                  className="shrink-0 text-white/60 transition-[translate,color] duration-200 ease-ak group-hover:translate-x-0.5 group-hover:text-white"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={company ? '/tools' : '/companies'}
        className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-sm border border-white/30 text-sm font-semibold text-white outline-white! transition-colors duration-150 hover:bg-white/10"
      >
        {company ? 'All tools' : 'Go to companies'}
      </Link>
    </section>
  );
}

/** What the workspace has, in one list. Each line leads to its page. */
function Facts({ d, billing }: { d: Overview; billing: Billing | undefined }) {
  const { ws, can } = useWorkspace();
  const facts: { label: string; value: ReactNode; href: string; more?: ReactNode }[] = [
    ...(billing?.plan
      ? [
          {
            label: 'Plan',
            value: (
              <span className="inline-flex items-center gap-2">
                {billing.plan.name}
                {billing.status && billing.status !== 'active' && <Status value={billing.status} />}
              </span>
            ),
            href: '/billing',
          },
        ]
      : []),
    ...(can('company.read')
      ? [
          {
            label: 'Companies',
            value: ws.companies.filter((c) => c.status === 'active').length,
            href: '/companies',
          },
        ]
      : []),
    ...(d.members !== null ? [{ label: 'Members', value: d.members, href: '/members' }] : []),
    ...(can('documents.read')
      ? [
          {
            label: 'Documents',
            value: d.documents,
            href: '/documents',
            more: d.storage && (
              <>
                <Meter label="Document storage" value={d.storage.usedBytes} max={d.storage.limitBytes} />
                <p className="mt-1 text-caption text-muted">
                  {size(d.storage.usedBytes)} of {(d.storage.limitBytes / 1024 ** 3).toLocaleString('en-IN')}{' '}
                  GB used
                </p>
              </>
            ),
          },
        ]
      : []),
    ...(can('integrations.read')
      ? [
          {
            label: 'Integrations',
            value: d.integrations.failing ? (
              <span className="text-[#b91c1c]">{d.integrations.failing} failing</span>
            ) : (
              d.integrations.total || 'None'
            ),
            href: '/integrations',
          },
        ]
      : []),
  ];
  return (
    <section aria-labelledby="facts">
      <h2 id="facts" className="mb-1 text-[15px] font-semibold">
        {ws.name}
      </h2>
      <ul>
        {facts.map((f) => (
          <li key={f.label} className="border-t border-hairline py-1.5 first:border-t-0">
            <Link
              href={f.href}
              className="tnum flex min-h-9 items-center justify-between gap-3 text-sm hover:underline"
            >
              {f.label}
              <span className="font-semibold text-ink">{f.value}</span>
            </Link>
            {f.more && <div className="pb-1.5">{f.more}</div>}
          </li>
        ))}
      </ul>
    </section>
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
            text:
              tool.slug === 'statement-to-tally'
                ? 'Try it with last month’s statement. The file stays on your computer.'
                : 'Try it with last month’s files.',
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

/** Who opened what, most recent first. Opened again and again, it is still one line, with the last time. */
function Recent({ launches }: { launches: Overview['recentLaunches'] }) {
  const { can } = useWorkspace();
  if (!launches.length) return null;
  const seen = new Set<string>();
  const lines = launches.filter((r) => {
    const key = [r.user, r.slug, r.company].join('|');
    return !seen.has(key) && seen.add(key);
  });
  return (
    <section aria-label="Recent tool use">
      <div className="mb-1 flex items-center justify-between gap-4">
        <h2 className="text-[15px] font-semibold">Recent tool use</h2>
        {can('audit.read') && (
          <Link
            href="/activity"
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary hover:underline max-md:min-h-11"
          >
            Activity log <ArrowRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      <ul className="border-t border-hairline">
        {lines.slice(0, 6).map((r, i) => (
          <li
            key={`${r.at}${i}`}
            className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-hairline py-2.5 text-sm"
          >
            <span className="min-w-0">
              {r.user ?? 'Someone'} opened <b className="font-semibold text-ink">{r.tool}</b>
              {r.company && ` for ${r.company}`}
            </span>
            <span className="tnum text-[13px] whitespace-nowrap text-muted">{when(r.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const TODAY = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Home() {
  const { me, ws, company, can } = useWorkspace();
  const on = ws.status === 'active';
  const o = useApi<Overview>(on ? `/workspaces/${ws.id}/overview` : null);
  const tools = useApi<Tool[]>(on && can('tools.read') ? `/workspaces/${ws.id}/tools` : null);
  const billing = useApi<Billing>(on && can('billing.read') ? `/workspaces/${ws.id}/billing` : null);
  const books =
    on && company && can('documents.read') ? `/workspaces/${ws.id}/companies/${company.id}` : null;
  const papers = useApi<{ items: WorkpaperItem[] }>(books && `${books}/workpapers?limit=100`);
  const invoices = useApi<{ items: InvoiceItem[] }>(books && `${books}/invoices?status=review&limit=100`);
  if (!on) return null;
  const open = papers.data?.items
    .filter((p) => p.status === 'open')
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const waiting = open && open.length + (invoices.data?.items.length ?? 0);
  return (
    <>
      <PageHeader
        title={me.user.fullName ? `Hello, ${me.user.fullName.split(' ')[0]}` : 'Overview'}
        description={
          <>
            {TODAY.format(new Date())}.{' '}
            {waiting === undefined || !company
              ? null
              : waiting
                ? `${waiting === 1 ? 'One thing is' : `${waiting.toLocaleString('en-IN')} things are`} still open in the books of ${company.name}.`
                : `Nothing is open in the books of ${company.name}.`}
          </>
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
          <>
            {can('company.create') && (
              <div className="mb-5 empty:hidden">
                <Setup overview={d} tool={tools.data?.find((t) => t.state === 'available')} />
              </div>
            )}
            <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-6">
                {books && (
                  <Loaded data={open} error={papers.error} retry={papers.mutate}>
                    {(list) => <Desk papers={list} invoices={invoices.data?.items ?? []} />}
                  </Loaded>
                )}
                {tools.data && (
                  <div className="lg:hidden">
                    <StartSomething id="start-small" tools={tools.data} recent={d.recentLaunches} />
                  </div>
                )}
                {can('tools.read') && <ToolUse />}
                <Recent launches={d.recentLaunches} />
              </div>
              <div className="min-w-0 space-y-6">
                {tools.data && (
                  <div className="max-lg:hidden">
                    <StartSomething id="start" tools={tools.data} recent={d.recentLaunches} />
                  </div>
                )}
                <Facts d={d} billing={billing.data} />
              </div>
            </div>
          </>
        )}
      </Loaded>
    </>
  );
}
