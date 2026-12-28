'use client';
import { Blocks, SearchX } from 'lucide-react';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import type { InvoiceItem, Tool, WorkpaperItem } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import { Alert, Button, ButtonLink, cx, Empty, Loaded, PageHeader, SearchBar } from '@accountskit/ui';
import { CardSkeleton, ToolCard } from '@/components/tool-card';
import { useWorkspace } from '@/components/workspace';
import { FILTERS, GROUPS, TOOL_FACTS, whatIsOpen, type Filter } from '@/lib/tools';

const LIMIT = 100; // the most that one request returns
/**
 * What is still open in each tool, in words, for the company that is chosen. Undefined while it is not known, or if this
 * person may not see it.
 */
function useOpenWork() {
  const { ws, company, can } = useWorkspace();
  const books = company && can('documents.read') ? `/workspaces/${ws.id}/companies/${company.id}` : null;
  const papers = useApi<{ items: WorkpaperItem[] }>(books && `${books}/workpapers?limit=${LIMIT}`);
  const invoices = useApi<{ items: InvoiceItem[] }>(
    books && `${books}/invoices?status=review&limit=${LIMIT}`,
  );
  const failed = !!(papers.error || invoices.error);
  if (!papers.data || !invoices.data) return { failed };
  const work = new Map<string, string>();
  const waiting = papers.data.items.filter((p) => p.status === 'open');
  for (const [slug, list] of Object.entries(Object.groupBy(waiting, (p) => p.tool)))
    work.set(
      slug,
      list.length === 1
        ? (whatIsOpen(list[0]!) ?? 'One result to finish')
        : `${list.length} results are open`,
    );
  const bills = invoices.data.items.length;
  if (bills)
    work.set(
      'invoice-to-accounting',
      bills === 1
        ? 'One invoice to review'
        : `${bills}${bills === LIMIT ? ' or more' : ''} invoices to review`,
    );
  return { failed: false, work };
}

/** Every word must be found somewhere, so "gst purchase" finds what holds both. */
function matches(t: Tool, words: string[]) {
  const f = TOOL_FACTS[t.slug];
  const labels = [
    ...GROUPS.filter(([key]) => key === f?.group).map(([, title]) => title),
    ...FILTERS.filter(([key]) => f?.filters.includes(key)).map(([, title]) => title),
  ];
  const text = [
    ...[t.name, t.category, t.description, ...labels],
    ...(f ? [f.about, f.line, f.reads, f.gives, f.words] : []),
  ]
    .join(' ')
    .toLowerCase();
  return words.every((w) => text.includes(w));
}

export default function Tools() {
  const { ws } = useWorkspace();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const { data, error, mutate } = useApi<Tool[]>(`/workspaces/${ws.id}/tools`);
  const { work, failed } = useOpenWork();
  const reset = () => {
    setQ('');
    setFilter('all');
  };
  const order = Object.keys(TOOL_FACTS);
  const place = (t: Tool) => (order.includes(t.slug) ? order.indexOf(t.slug) : order.length);
  const tools = data?.toSorted((a, b) => place(a) - place(b));
  const noneAllowed = !!tools?.length && tools.every((t) => t.state === 'no_permission');
  const card = (t: Tool) => (
    <ToolCard key={t.slug} tool={t} work={work?.get(t.slug) ?? null} explained={noneAllowed} />
  );
  const usable = tools?.filter((t) => t.state === 'available') ?? [];
  return (
    <div className="@container">
      <PageHeader
        title="My Tools"
        description="Your accounting workspace. Find the right tool and get your work done."
        actions={
          !!tools?.length && (
            <ul aria-label="Your tools in numbers" className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
              <Count n={tools.length}>{tools.length === 1 ? 'tool' : 'tools'}</Count>
              <Count n={usable.length}>available</Count>
              {work && <Count n={usable.filter((t) => work.has(t.slug)).length}>with open work</Count>}
              {failed && <li className="text-warning-deep">Open work could not be loaded</li>}
            </ul>
          )
        }
      />
      <Loaded
        data={tools}
        error={error}
        retry={mutate}
        loading={
          <div role="status" className="grid gap-4 @min-[52rem]:grid-cols-2 @min-[80rem]:grid-cols-3">
            <span className="sr-only">Loading your tools</span>
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        }
      >
        {(tools) => {
          if (!tools.length)
            return (
              <Empty
                icon={Blocks}
                title="No tools yet"
                action={
                  <ButtonLink href="/" size="sm" variant="secondary">
                    Go to Overview
                  </ButtonLink>
                }
              >
                No tool has been released for {ws.name}. New ones appear here by themselves.
              </Empty>
            );
          const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
          const inFilter = (t: Tool, f: Filter) => f === 'all' || !!TOOL_FACTS[t.slug]?.filters.includes(f);
          const found = tools.filter((t) => matches(t, words));
          const shown = found.filter((t) => inFilter(t, filter));
          const name = FILTERS.find(([key]) => key === filter)![1];
          const narrowed = filter !== 'all' || words.length > 0;
          return (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <div className="flex min-w-0 flex-1 basis-72 @min-[64rem]:max-w-sm">
                  <SearchBar
                    label="Search tools"
                    placeholder="Search tools, tasks or accounting workflows..."
                    value={q}
                    onChange={setQ}
                  />
                </div>
                <Filters value={filter} onChange={setFilter} />
              </div>
              {noneAllowed && (
                <div className="mt-4">
                  <Alert title="Your role does not allow you to open tools">
                    An owner or admin of {ws.name} can change it.
                  </Alert>
                </div>
              )}
              <p role="status" className="sr-only">
                {narrowed ? `${shown.length} of ${tools.length} tools` : ''}
              </p>
              {!narrowed ? (
                <Groups>
                  {[...GROUPS, ['other', 'Other tools', `Also part of ${ws.name}.`] as const].map(
                    ([key, title, text]) => {
                      const list = tools.filter((t) => (TOOL_FACTS[t.slug]?.group ?? 'other') === key);
                      return (
                        list.length > 0 && (
                          <Group key={key} {...{ title, text }} size={list.length}>
                            {list.map(card)}
                          </Group>
                        )
                      );
                    },
                  )}
                </Groups>
              ) : shown.length ? (
                <section aria-labelledby="found">
                  <h2 id="found" className="mb-3 pt-5 text-md font-bold">
                    {words.length ? 'Found' : name}
                    <span className="tnum ml-2 text-sm font-normal text-muted">
                      {shown.length} of {tools.length}
                      {words.length > 0 && filter !== 'all' && `, in ${name}`}
                    </span>
                  </h2>
                  <ul className="grid gap-4 @min-[52rem]:grid-cols-2 @min-[80rem]:grid-cols-3">
                    {shown.map(card)}
                  </ul>
                </section>
              ) : (
                <div className="pt-4">
                  {words.length ? (
                    <Empty
                      icon={SearchX}
                      title={`No tool found for “${q.trim()}”`}
                      action={
                        <div className="flex flex-wrap justify-center gap-2">
                          {found.length > 0 && (
                            <Button size="sm" variant="secondary" onClick={() => setFilter('all')}>
                              Search in all tools ({found.length})
                            </Button>
                          )}
                          <Button size="sm" variant="secondary" onClick={reset}>
                            Show all tools
                          </Button>
                        </div>
                      }
                    >
                      {filter === 'all'
                        ? 'Try a task or a file that you have, such as bank statement, GSTR-2B or ledger.'
                        : `Nothing in ${name} matches it.`}
                    </Empty>
                  ) : (
                    <Empty
                      icon={Blocks}
                      title={`No tools in ${name}`}
                      action={
                        <Button size="sm" variant="secondary" onClick={reset}>
                          Show all tools
                        </Button>
                      }
                    >
                      None of the tools of {ws.name} belongs here.
                    </Empty>
                  )}
                </div>
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

const Count = ({ n, children }: { n: number; children: string }) => (
  <li className="text-muted">
    <b className="tnum font-bold text-ink">{n}</b> {children}
  </li>
);

/** One choice. On a phone the row can be pushed sideways, on its own. */
function Filters({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-label="Kind of work"
      className="-mx-4 flex min-w-0 gap-2 px-4 py-0.5 [scrollbar-width:none] max-md:w-[calc(100%+2rem)] max-md:overflow-x-auto md:mx-0 md:flex-wrap md:px-0"
    >
      {FILTERS.map(([key, title]) => (
        <label
          key={key}
          className={cx(
            'relative inline-flex h-(--control-sm) shrink-0 cursor-pointer items-center rounded-sm border px-3 text-[13px] font-semibold transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
            key === value
              ? 'border-primary bg-primary-light text-primary-pressed'
              : 'border-hairline bg-canvas text-body hover:border-muted-soft hover:text-ink',
          )}
        >
          <input
            type="radio"
            name={id}
            checked={key === value}
            onChange={() => onChange(key)}
            className="sr-only"
          />
          {title}
        </label>
      ))}
    </div>
  );
}

/**
 * On a usual screen two groups stand side by side, each one a column of cards, and their cards share the same rows. A group
 * of three therefore leaves no hole. On a very wide screen each group is a row of three.
 */
const Groups = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-4 @min-[52rem]:grid-cols-2 @min-[80rem]:grid-cols-1">{children}</div>
);
function Group({
  title,
  text,
  size,
  children,
}: {
  title: string;
  text: string;
  size: number;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      style={{ '--span': size + 1, '--cards': size } as CSSProperties}
      className="grid min-w-0 gap-4 @min-[52rem]:row-[span_var(--span)] @min-[52rem]:grid-rows-subgrid @min-[80rem]:row-auto @min-[80rem]:grid-rows-none"
    >
      <div className="self-end pt-5">
        <h2 id={id} className="text-md font-bold">
          {title}
        </h2>
        <p className="mt-0.5 text-[13px] text-muted">{text}</p>
      </div>
      <ul className="grid min-w-0 gap-4 @min-[52rem]:row-[span_var(--cards)] @min-[52rem]:grid-rows-subgrid @min-[80rem]:row-auto @min-[80rem]:grid-cols-3 @min-[80rem]:grid-rows-none">
        {children}
      </ul>
    </section>
  );
}
