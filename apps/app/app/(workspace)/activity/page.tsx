'use client';
import { History } from 'lucide-react';
import type { AuditItem } from '@accountskit/contracts';
import { usePages } from '@accountskit/auth/client';
import { Badge, Empty, PageHeader, Status, Table, Td, Loaded, More, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

/** The log stores codes. These four read oddly when only the dots are taken out. */
const SAY: Record<string, string> = {
  'document.download_link': 'Document downloaded',
  'tool.launched': 'Tool opened',
  'membership.updated': 'Member changed',
  'membership.revoked': 'Member removed',
};
const say = (code: string) => {
  const words = SAY[code] ?? code.replace(/[._]/g, ' ');
  return words[0]!.toUpperCase() + words.slice(1);
};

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
              <Table label="Activity log" head={['Event', 'Who', 'When', 'Result']}>
                {items.map((a) => (
                  <tr key={a.id}>
                    <Td className="max-w-lg">
                      <span className="font-semibold text-ink">{say(a.action)}</span>
                      {a.reason && <span className="mt-0.5 block break-words text-muted">{a.reason}</span>}
                    </Td>
                    <Td>
                      {a.actorType === 'platform' ? (
                        <Badge tone="warning">AccountsKit staff</Badge>
                      ) : a.actorType === 'system' ? (
                        'System'
                      ) : (
                        (a.actorEmail ?? 'Former member')
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">{when(a.occurredAt)}</Td>
                    <Td>
                      {a.result === 'success' ? (
                        <span className="text-muted">Success</span>
                      ) : (
                        <Status value={a.result} />
                      )}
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
