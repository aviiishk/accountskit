'use client';
import { Layers } from 'lucide-react';
import Link from 'next/link';
import { usePages } from '@accountskit/auth/client';
import { Empty, Loaded, More, PageHeader, Status, Table, Td, when } from '@accountskit/ui';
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
        description="Account information only. Customer documents and statements are not visible here."
      />
      {bar}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Layers} title="No workspaces match" />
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
                        className="font-semibold text-primary hover:underline"
                      >
                        {w.name}
                      </Link>
                      {w.owner && <span className="block text-caption text-muted">{w.owner}</span>}
                    </Td>
                    <Td>
                      <Status value={w.status} />
                    </Td>
                    <Td numeric>{w.members}</Td>
                    <Td numeric>{w.companies}</Td>
                    <Td numeric>{w.tools}</Td>
                    <Td className="whitespace-nowrap">{when(w.createdAt)}</Td>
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
