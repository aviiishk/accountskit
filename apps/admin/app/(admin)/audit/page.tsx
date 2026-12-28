'use client';
import { History, X } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent, type ReactNode } from 'react';
import type { AuditItem } from '@accountskit/contracts';
import { usePages } from '@accountskit/auth/client';
import {
  Badge,
  Button,
  Code,
  Dialog,
  Empty,
  Loaded,
  More,
  PageHeader,
  say,
  Select,
  Status,
  Table,
  Td,
  when,
} from '@accountskit/ui';
import { DateRangePicker, startOf, type DateRange } from '@accountskit/ui/date-range';
import { useAdmin } from '@/components/admin-shell';
import { AREAS } from '@/components/event';

/** One person or one thing that the list is narrowed to. It is chosen from an event, so nobody has to type an ID. */
interface Only {
  param: 'actorId' | 'targetId';
  id: string;
  label: string;
}
const KIND: Record<string, string> = { file: 'document', workpaper: 'working paper' };
const kind = (t: string) => KIND[t] ?? t.replace(/_/g, ' ');
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** Values that were stored with the event. Nested ones are changes, written as from and to. */
function Context({ of }: { of: Record<string, unknown> }) {
  const words = (v: unknown): ReactNode =>
    v && typeof v === 'object' && 'to' in v
      ? `${String((v as { from?: unknown }).from ?? 'empty')} to ${String(v.to)}`
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);
  return Object.entries(of).map(([k, v]) => (
    <Fact key={k} name={k.replace(/([A-Z])/g, ' $1').toLowerCase()}>
      {words(v)}
    </Fact>
  ));
}
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 border-b border-hairline-soft py-2.5 last:border-0 sm:grid-cols-[130px_minmax(0,1fr)]">
      <dt className="text-muted first-letter:uppercase">{name}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  );
}
function Details({ a, narrow }: { a: AuditItem; narrow: (o: Only) => void }) {
  const { can } = useAdmin();
  const id = (v: string) => <span className="font-mono text-[13px] break-all">{v}</span>;
  return (
    <>
      <dl className="border-t border-hairline text-sm">
        <Fact name="When">{when(a.occurredAt)}</Fact>
        <Fact name="Who">
          {a.actorId && can('admin.users.read') ? (
            <Link href={`/users/${a.actorId}`} className="font-semibold text-primary hover:underline">
              {a.actorEmail ?? 'Deleted account'}
            </Link>
          ) : (
            (a.actorEmail ?? 'System')
          )}
          {a.actorType === 'platform' && ', as staff'}
        </Fact>
        <Fact name="Result">
          <Status value={a.result} />
        </Fact>
        {a.reason && <Fact name="Reason">{a.reason}</Fact>}
        <Fact name="Concerns">
          {kind(a.targetType)} {a.targetId && id(a.targetId)}
        </Fact>
        {a.workspaceId && (
          <Fact name="Workspace">
            {can('admin.workspaces.read') ? (
              <Link
                href={`/workspaces/${a.workspaceId}`}
                className="font-semibold text-primary hover:underline"
              >
                Open the workspace
              </Link>
            ) : (
              id(a.workspaceId)
            )}
          </Fact>
        )}
        <Context of={a.metadata} />
        <Fact name="Code">
          <Code>{a.action}</Code>
        </Fact>
        {a.requestId && <Fact name="Request ID">{id(a.requestId)}</Fact>}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        {a.actorId && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => narrow({ param: 'actorId', id: a.actorId!, label: a.actorEmail ?? a.actorId! })}
          >
            Only this person
          </Button>
        )}
        {a.targetId && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              narrow({
                param: 'targetId',
                id: a.targetId!,
                label: isId(a.targetId!) ? `one ${kind(a.targetType)}` : a.targetId!,
              })
            }
          >
            Only this {kind(a.targetType)}
          </Button>
        )}
      </div>
    </>
  );
}

function AuditLog() {
  const asked = useSearchParams();
  const [only, setOnly] = useState<Only[]>(() =>
    (['actorId', 'targetId'] as const).flatMap((param) => {
      const id = asked.get(param);
      return id ? [{ param, id, label: asked.get('name') ?? id }] : [];
    }),
  );
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<DateRange | null>(null);
  const [open, setOpen] = useState<AuditItem | null>(null);
  const q = new URLSearchParams(query);
  for (const o of only) q.set(o.param, o.id);
  const list = usePages<AuditItem>(`/admin/audit?${q}`);
  const filtered = q.size > 0;
  const filter = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget),
      q = new URLSearchParams();
    for (const k of ['action', 'result']) {
      const v = String(d.get(k) ?? '').trim();
      if (v) q.set(k, v);
    }
    if (range) {
      q.set('from', startOf(range.start).toISOString());
      q.set('to', startOf(range.end, 1).toISOString());
    }
    if (q.toString() === query)
      void list.refresh(); // asked again: whatever happened since
    else setQuery(q.toString());
  };
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Who did what, when, and with which result. Nobody can edit or delete an entry, including super admins."
      />
      <form
        method="post"
        onSubmit={filter}
        onReset={() => {
          setRange(null);
          setQuery('');
          setOnly([]);
        }}
        className="mb-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_auto]"
      >
        <Select label="About" name="action">
          <option value="">Everything</option>
          {AREAS.map(([prefix, label]) => (
            <option key={prefix} value={prefix}>
              {label}
            </option>
          ))}
        </Select>
        <Select label="Result" name="result">
          <option value="">Any</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="failure">Failed</option>
        </Select>
        <DateRangePicker label="When" value={range} onChange={setRange} />
        <div className="flex h-(--field) items-center gap-2">
          <Button type="submit" size="sm">
            Apply
          </Button>
          <Button type="reset" size="sm" variant="tertiary">
            Clear
          </Button>
        </div>
      </form>
      {only.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-2" aria-label="Narrowed to">
          {only.map((o) => (
            <li key={o.param}>
              <button
                type="button"
                onClick={() => setOnly(only.filter((x) => x !== o))}
                className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-sm bg-primary-light px-3 text-sm text-primary-pressed hover:bg-primary-disabled max-md:min-h-11"
              >
                <span className="truncate">
                  {o.param === 'actorId' ? 'Done by' : 'Concerns'} {o.label}
                </span>
                <X size={15} className="shrink-0" aria-hidden />
                <span className="sr-only">Remove this filter</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={History} title={filtered ? 'No event matches' : 'Nothing recorded yet'}>
              {filtered && 'Choose a longer period, or clear the filters.'}
            </Empty>
          ) : (
            <>
              <Table label="Audit log" head={['Event', 'Who', 'When', 'Result', '']}>
                {items.map((a) => (
                  <tr key={a.id}>
                    <Td className="max-w-md">
                      <span className="font-semibold text-ink">{say(a.action)}</span>
                      {a.reason ? (
                        <span className="mt-0.5 block break-words text-body">{a.reason}</span>
                      ) : (
                        a.targetId &&
                        !isId(a.targetId) && (
                          <span className="mt-0.5 block text-caption break-words text-muted">
                            {a.targetId}
                          </span>
                        )
                      )}
                    </Td>
                    <Td className="break-words">
                      {a.actorEmail ?? 'System'}
                      {a.actorType === 'platform' && (
                        <span className="ml-2 inline-block">
                          <Badge tone="info">Staff</Badge>
                        </span>
                      )}
                    </Td>
                    <Td className="tnum xl:whitespace-nowrap">{when(a.occurredAt)}</Td>
                    <Td>
                      {a.result === 'success' ? (
                        <span className="text-muted">Success</span>
                      ) : (
                        <Status value={a.result} />
                      )}
                    </Td>
                    <Td className="text-right">
                      <Button
                        size="sm"
                        variant="tertiary"
                        aria-label={`Details: ${say(a.action)}, ${when(a.occurredAt)}`}
                        onClick={() => setOpen(a)}
                      >
                        Details
                      </Button>
                    </Td>
                  </tr>
                ))}
              </Table>
              <More more={list.more} busy={list.loadingMore} />
            </>
          )
        }
      </Loaded>
      <Dialog open={open !== null} onClose={() => setOpen(null)} title={open ? say(open.action) : ''}>
        {open && (
          <Details
            a={open}
            narrow={(o) => {
              setOnly([...only.filter((x) => x.param !== o.param), o]);
              setOpen(null);
            }}
          />
        )}
      </Dialog>
    </>
  );
}
export default function Audit() {
  return (
    <Suspense>
      <AuditLog />
    </Suspense>
  );
}
