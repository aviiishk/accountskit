'use client';
import { History } from 'lucide-react';
import { useState } from 'react';
import {
  CUSTOMER_ROLES,
  type AuditItem,
  type CustomerRole,
  type Member,
  type Tool,
} from '@accountskit/contracts';
import { useApi, usePages } from '@accountskit/auth/client';
import {
  Badge,
  Empty,
  Loaded,
  longDay,
  More,
  PageHeader,
  say,
  MiniSelect,
  Status,
  Table,
  Td,
  timeOf,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

/** What a customer can ask the log for, by the first word of the event's code. */
const ABOUT: [prefix: string, label: string][] = [
  ['tool.', 'Tools opened or switched'],
  ['workpaper.', 'Working papers'],
  ['invoice.', 'Invoices'],
  ['document.', 'Documents'],
  ['membership.', 'Members'],
  ['invitation.', 'Invitations'],
  ['company.', 'Companies'],
  ['workspace.', 'This workspace'],
  ['support_access.', 'Access by AccountsKit staff'],
];
const roleOf = (v: unknown) => CUSTOMER_ROLES[v as CustomerRole]?.name;

/** The same thing, done again by the same person on the same day without anything else in between: one line. */
interface Line {
  last: AuditItem;
  first: AuditItem;
  times: number;
}
const same = (a: AuditItem, b: AuditItem) =>
  a.action === b.action &&
  a.actorId === b.actorId &&
  a.actorType === b.actorType &&
  a.targetId === b.targetId &&
  a.result === b.result &&
  a.reason === b.reason;
function byDay(items: AuditItem[]) {
  const days: { day: string; lines: Line[] }[] = [];
  for (const a of items) {
    const day = longDay(a.occurredAt);
    let at = days.at(-1);
    if (at?.day !== day) days.push((at = { day, lines: [] }));
    const line = at.lines.at(-1);
    if (line && same(line.last, a)) Object.assign(line, { first: a, times: line.times + 1 });
    else at.lines.push({ last: a, first: a, times: 1 });
  }
  return days;
}

export default function Activity() {
  const { ws, can } = useWorkspace();
  const [about, setAbout] = useState('');
  const [who, setWho] = useState('');
  const q = new URLSearchParams({ ...(about && { action: about }), ...(who && { actorId: who }) });
  const list = usePages<AuditItem>(`/workspaces/${ws.id}/audit${q.size ? `?${q}` : ''}`);
  const tools = useApi<Tool[]>(can('tools.read') ? `/workspaces/${ws.id}/tools` : null);
  const members = useApi<Member[]>(can('workspace.members.read') ? `/workspaces/${ws.id}/members` : null);

  /** What it was about, from what the entry itself holds. */
  const detail = ({ action, targetId, metadata: m, reason }: AuditItem) => {
    const slug = action.startsWith('tool.') ? targetId : m['tool'];
    if (slug) return tools.data?.find((t) => t.slug === slug)?.name ?? String(slug);
    if (action === 'invoice.exported') return `${m['count']} ${m['count'] === 1 ? 'invoice' : 'invoices'}`;
    if (roleOf(m['role'])) return `As ${roleOf(m['role'])}`;
    return reason;
  };
  const person = (a: AuditItem) => {
    if (a.actorType === 'platform') return <Badge tone="warning">AccountsKit staff</Badge>;
    if (a.actorType === 'system') return 'System';
    return members.data?.find((m) => m.userId === a.actorId)?.fullName ?? a.actorEmail ?? 'Former member';
  };
  return (
    <>
      <PageHeader
        title="Activity log"
        description="Changes and security events in this workspace, including anything done by AccountsKit staff. Nobody can edit it."
        actions={
          <div className="flex w-full gap-3 sm:w-auto">
            <MiniSelect
              className="min-w-0 max-sm:flex-1"
              label="About"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
            >
              <option value="">Everything</option>
              {ABOUT.map(([prefix, label]) => (
                <option key={prefix} value={prefix}>
                  {label}
                </option>
              ))}
            </MiniSelect>
            {members.data && members.data.length > 1 && (
              <MiniSelect
                className="min-w-0 max-sm:flex-1"
                label="Who"
                value={who}
                onChange={(e) => setWho(e.target.value)}
              >
                <option value="">Everyone</option>
                {members.data.map((m) => (
                  <option key={m.id} value={m.userId}>
                    {m.fullName ?? m.email}
                  </option>
                ))}
              </MiniSelect>
            )}
          </div>
        }
      />
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={History} title={q.size ? 'Nothing recorded about this' : 'Nothing recorded yet'}>
              {q.size
                ? 'Choose Everything, or another person.'
                : 'Changes to members, companies and files, and each tool opened, appear here as they happen.'}
            </Empty>
          ) : (
            <>
              <Table label="Activity log" head={['Event', 'Who', 'When', 'Result']}>
                {byDay(items).flatMap(({ day, lines }) => [
                  <tr key={day}>
                    <td
                      colSpan={4}
                      role="cell"
                      className="border-b border-hairline bg-surface px-5 py-2 text-caption font-semibold text-ink max-md:block max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:py-0"
                    >
                      {day}
                    </td>
                  </tr>,
                  ...lines.map(({ last: a, first, times }) => (
                    <tr key={a.id}>
                      <Td className="max-w-lg">
                        <span className="font-semibold text-ink">{say(a.action)}</span>
                        {times > 1 && <span className="tnum ml-2 text-muted">{times} times</span>}
                        {detail(a) && <span className="mt-0.5 block break-words text-body">{detail(a)}</span>}
                      </Td>
                      <Td>{person(a)}</Td>
                      <Td className="tnum whitespace-nowrap text-muted">
                        {times > 1 && timeOf(first.occurredAt) !== timeOf(a.occurredAt)
                          ? `${timeOf(first.occurredAt)} to ${timeOf(a.occurredAt)}`
                          : timeOf(a.occurredAt)}
                      </Td>
                      <Td>
                        {a.result === 'success' ? (
                          <span className="text-muted">Success</span>
                        ) : (
                          <Status value={a.result} />
                        )}
                      </Td>
                    </tr>
                  )),
                ])}
              </Table>
              <More more={list.more} busy={list.loadingMore} />
            </>
          )
        }
      </Loaded>
    </>
  );
}
