'use client';
import { Users as Icon } from 'lucide-react';
import Link from 'next/link';
import { usePages } from '@accountskit/auth/client';
import { Empty, Initials, Loaded, More, onDay, PageHeader, Status, Table, Td, when } from '@accountskit/ui';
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
      <PageHeader
        title="Users"
        description="Everyone with an account. Open one to see its workspaces, or to suspend it."
      />
      {bar}
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={Icon} title="Nobody matches">
              {query
                ? 'Try part of the email address, or any status.'
                : 'Accounts appear here after sign-up.'}
            </Empty>
          ) : (
            <>
              <Table
                label="Users"
                head={['User', 'Status', { label: 'Workspaces', numeric: true }, 'Joined', 'Last seen']}
              >
                {items.map((u) => (
                  <tr key={u.id}>
                    <Td>
                      <span className="flex items-center gap-3">
                        <Initials name={u.fullName ?? u.email} />
                        <span className="min-w-0">
                          <Link
                            href={`/users/${u.id}`}
                            className="font-semibold break-words text-ink hover:text-primary hover:underline"
                          >
                            {u.fullName ?? u.email}
                          </Link>
                          {u.fullName && (
                            <span className="block text-caption break-all text-muted">{u.email}</span>
                          )}
                        </span>
                      </span>
                    </Td>
                    <Td>
                      <Status value={u.status} />
                    </Td>
                    <Td numeric>{u.workspaces}</Td>
                    <Td className="whitespace-nowrap">{onDay(u.createdAt)}</Td>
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
