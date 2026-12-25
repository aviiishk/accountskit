'use client';
import { getLocalTimeZone } from '@internationalized/date';
import { History } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AuditItem } from '@accountskit/contracts';
import { usePages } from '@accountskit/auth/client';
import {
  Badge,
  Button,
  Empty,
  Input,
  Loaded,
  More,
  PageHeader,
  Select,
  Status,
  Table,
  Td,
  when,
} from '@accountskit/ui';
import { DateRangePicker, type DateRange } from '@accountskit/ui/date-range';

export default function Audit() {
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<DateRange | null>(null);
  const list = usePages<AuditItem>(`/admin/audit?${query}`);
  const filter = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget),
      q = new URLSearchParams();
    for (const k of ['action', 'actorId', 'targetId', 'result']) {
      const v = String(d.get(k) ?? '').trim();
      if (v) q.set(k, v);
    }
    if (range) {
      const zone = getLocalTimeZone();
      q.set('from', range.start.toDate(zone).toISOString());
      q.set('to', range.end.add({ days: 1 }).toDate(zone).toISOString());
    }
    setQuery(q.toString());
  };
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Append-only. Nobody can edit or delete an entry, including super admins."
      />
      <form
        method="post"
        onSubmit={filter}
        onReset={() => {
          setRange(null);
          setQuery('');
        }}
        className="mb-6 grid items-end gap-4 rounded-md border border-hairline bg-canvas p-5 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Input label="Action starts with" name="action" placeholder="workspace." />
        <Input label="Actor ID" name="actorId" pattern="[0-9a-fA-F\-]{36}" title="A full user ID" />
        <Input label="Target ID" name="targetId" />
        <Select label="Result" name="result">
          <option value="">Any</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="failure">Failed</option>
        </Select>
        <DateRangePicker label="When" value={range} onChange={setRange} />
        <div className="flex h-[52px] items-center gap-2">
          <Button type="submit" size="sm">
            Apply
          </Button>
          <Button type="reset" size="sm" variant="tertiary">
            Clear
          </Button>
        </div>
      </form>
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={History} title="No events match" />
          ) : (
            <>
              <Table label="Audit log" head={['When', 'Actor', 'Action', 'Target', 'Reason', 'Result']}>
                {items.map((a) => (
                  <tr key={a.id}>
                    <Td className="whitespace-nowrap">{when(a.occurredAt)}</Td>
                    <Td>
                      {a.actorEmail ?? 'System'}
                      {a.actorType === 'platform' && (
                        <span className="mt-1 block">
                          <Badge tone="info">Staff</Badge>
                        </span>
                      )}
                    </Td>
                    <Td className="font-mono text-[13px]">{a.action}</Td>
                    <Td>
                      <span className="text-caption text-muted">{a.targetType}</span>
                      <code
                        className="block max-w-44 truncate font-mono text-caption"
                        title={a.targetId ?? ''}
                      >
                        {a.targetId}
                      </code>
                    </Td>
                    <Td className="max-w-56 break-words">{a.reason}</Td>
                    <Td>
                      <Status value={a.result} />
                    </Td>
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
