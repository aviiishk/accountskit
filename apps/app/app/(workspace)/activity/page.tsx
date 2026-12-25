'use client';
import { History } from 'lucide-react';
import type { AuditItem } from '@accountskit/contracts';
import { usePages } from '@accountskit/auth/client';
import { Badge, Empty, PageHeader, Status, Table, Td, Loaded, More, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export default function Activity() {
  const { ws } = useWorkspace();
  const list = usePages<AuditItem>(`/workspaces/${ws.id}/audit`);
  return (
    <>
      <PageHeader
        title="Activity log"
        description="Changes and security events in this workspace, including anything done by AccountsKit staff. Nobody can edit it."
      />
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={History} title="Nothing recorded yet" />
          ) : (
            <>
              <Table label="Activity log" head={['When', 'Who', 'What', 'Reason', 'Result']}>
                {items.map((a) => (
                  <tr key={a.id}>
                    <Td className="whitespace-nowrap">{when(a.occurredAt)}</Td>
                    <Td>
                      {a.actorType === 'platform' ? (
                        <Badge tone="warning">AccountsKit staff</Badge>
                      ) : a.actorType === 'system' ? (
                        'System'
                      ) : (
                        (a.actorEmail ?? 'Former member')
                      )}
                    </Td>
                    <Td className="font-mono text-[13px]">{a.action}</Td>
                    <Td className="max-w-64 break-words">{a.reason}</Td>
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
