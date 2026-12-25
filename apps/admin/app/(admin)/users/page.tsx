'use client';
import { Users as Icon } from 'lucide-react';
import Link from 'next/link';
import { usePages } from '@accountskit/auth/client';
import { Empty, Loaded, More, PageHeader, Status, Table, Td, when } from '@accountskit/ui';
import { useFilters } from '@/components/filters';

interface User {
  id: string;
  email: string;
  fullName: string | null;
  status: string;
  workspaces: number;
  createdAt: string;
  lastSeenAt: string;
}
export default function UsersPage() {
  const { query, bar } = useFilters('Search by name or email');
  const list = usePages<User>(`/admin/users?${query}`);
  return (
    <>
      <PageHeader title="Users" />
      {bar}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Icon} title="No users match" />
          ) : (
            <>
              <Table
                label="Users"
                head={['User', 'Status', { label: 'Workspaces', numeric: true }, 'Joined', 'Last seen']}
              >
                {items.map((u) => (
                  <tr key={u.id}>
                    <Td>
                      <Link href={`/users/${u.id}`} className="font-semibold text-primary hover:underline">
                        {u.email}
                      </Link>
                      {u.fullName && <span className="block text-caption text-muted">{u.fullName}</span>}
                    </Td>
                    <Td>
                      <Status value={u.status} />
                    </Td>
                    <Td numeric>{u.workspaces}</Td>
                    <Td className="whitespace-nowrap">{when(u.createdAt)}</Td>
                    <Td className="whitespace-nowrap">{when(u.lastSeenAt)}</Td>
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
