'use client';
import { Layers } from 'lucide-react';
import Link from 'next/link';
import { usePages } from '@accountskit/auth/client';
import { Empty, Loaded, More, onDay, PageHeader, Status, Table, Td } from '@accountskit/ui';
import { useFilters } from '@/components/filters';

interface Row {
  id: string;
  name: string;
  status: string;
  owner: string | null;
  members: number;
  companies: number;
  tools: number;
  createdAt: string;
}
export default function WorkspacesPage() {
  const { query, bar } = useFilters('Search by name or workspace ID');
  const list = usePages<Row>(`/admin/workspaces?${query}`);
  return (
    <>
      <PageHeader
        title="Workspaces"
        description="Account information only. Documents, statements and working papers stay with the customer."
      />
      {bar}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Layers} title="No workspace matches">
              {query
                ? 'Try part of its name, its full ID, or any status.'
                : 'A workspace is made when a person finishes sign-up.'}
            </Empty>
          ) : (
            <>
              <Table
                label="Workspaces"
                head={[
                  'Workspace',
                  'Status',
                  { label: 'Members', numeric: true },
                  { label: 'Companies', numeric: true },
                  { label: 'Tools', numeric: true },
                  'Created',
                ]}
              >
                {items.map((w) => (
                  <tr key={w.id}>
                    <Td>
                      <Link
                        href={`/workspaces/${w.id}`}
                        className="font-semibold text-ink hover:text-primary hover:underline"
                      >
                        {w.name}
                      </Link>
                      <span className="block text-caption break-all text-muted">
                        {w.owner ?? 'No active owner'}
                      </span>
                    </Td>
                    <Td>
                      <Status value={w.status} />
                    </Td>
                    <Td numeric>{w.members}</Td>
                    <Td numeric>{w.companies}</Td>
                    <Td numeric>{w.tools}</Td>
                    <Td className="whitespace-nowrap">{onDay(w.createdAt)}</Td>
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
