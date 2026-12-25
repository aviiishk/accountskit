'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, useApi } from '@accountskit/auth/client';
import {
  Button,
  Card,
  Confirm,
  Loaded,
  PageHeader,
  Status,
  Table,
  Td,
  useToast,
  when,
} from '@accountskit/ui';
import { roleName, useAdmin } from '@/components/admin-shell';

interface Detail {
  user: {
    id: string;
    email: string;
    fullName: string | null;
    status: string;
    createdAt: string;
    lastSeenAt: string;
  };
  memberships: { workspaceId: string; name: string; role: string; status: string }[];
  history:
    | { id: string; occurredAt: string; action: string; reason: string | null; actorEmail: string | null }[]
    | null;
}
export default function UserPage() {
  const { id } = useParams<{ id: string }>();
  const { me, can } = useAdmin();
  const { data, error, mutate } = useApi<Detail>(`/admin/users/${id}`);
  const [ask, setAsk] = useState(false);
  const toast = useToast();
  return (
    <Loaded {...{ data, error }} retry={mutate}>
      {({ user, memberships, history }) => {
        const suspend = user.status === 'active';
        return (
          <>
            <PageHeader
              title={user.fullName ?? user.email}
              description={
                <Link className="font-semibold text-primary underline" href="/users">
                  All users
                </Link>
              }
              actions={
                can('admin.users.manage') &&
                user.id !== me.user.id && (
                  <Button
                    size="sm"
                    variant={suspend ? 'destructive' : 'primary'}
                    onClick={() => setAsk(true)}
                  >
                    {suspend ? 'Suspend' : 'Reactivate'}
                  </Button>
                )
              }
            />
            <div className="space-y-6">
              <Card>
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  {(
                    [
                      ['Email', user.email],
                      ['Status', <Status key="s" value={user.status} />],
                      ['Joined', when(user.createdAt)],
                      ['Last seen', when(user.lastSeenAt)],
                      [
                        'User ID',
                        <code key="i" className="font-mono text-[13px] break-all">
                          {user.id}
                        </code>,
                      ],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-caption font-bold text-muted">{k}</dt>
                      <dd className="mt-0.5 break-words">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
              <section>
                <h2 className="mb-3 text-md font-semibold">Workspaces</h2>
                {memberships.length ? (
                  <Table label="Workspaces" head={['Workspace', 'Role', 'Membership']}>
                    {memberships.map((m) => (
                      <tr key={m.workspaceId}>
                        <Td>
                          {can('admin.workspaces.read') ? (
                            <Link
                              className="font-semibold text-primary hover:underline"
                              href={`/workspaces/${m.workspaceId}`}
                            >
                              {m.name}
                            </Link>
                          ) : (
                            m.name
                          )}
                        </Td>
                        <Td>{roleName(m.role)}</Td>
                        <Td>
                          <Status value={m.status} />
                        </Td>
                      </tr>
                    ))}
                  </Table>
                ) : (
                  <p className="text-sm text-muted">None.</p>
                )}
              </section>
              {history && (
                <section>
                  <h2 className="mb-3 text-md font-semibold">Actions on this account</h2>
                  {history.length ? (
                    <Table label="Actions on this account" head={['When', 'Action', 'By', 'Reason']}>
                      {history.map((h) => (
                        <tr key={h.id}>
                          <Td className="whitespace-nowrap">{when(h.occurredAt)}</Td>
                          <Td className="font-mono text-[13px]">{h.action}</Td>
                          <Td>{h.actorEmail ?? 'System'}</Td>
                          <Td>{h.reason}</Td>
                        </tr>
                      ))}
                    </Table>
                  ) : (
                    <p className="text-sm text-muted">None.</p>
                  )}
                </section>
              )}
            </div>
            <Confirm
              open={ask}
              onClose={() => setAsk(false)}
              danger={suspend}
              askReason
              title={`${suspend ? 'Suspend' : 'Reactivate'} ${user.email}?`}
              body={
                suspend
                  ? 'They are locked out of every workspace on their next request. Nothing is deleted.'
                  : 'They can use AccountsKit again.'
              }
              action={suspend ? 'Suspend' : 'Reactivate'}
              onConfirm={async (reason) => {
                await api('PUT', `/admin/users/${user.id}/status`, {
                  status: suspend ? 'suspended' : 'active',
                  reason,
                });
                await mutate();
                toast(suspend ? 'User suspended' : 'User reactivated');
              }}
            />
          </>
        );
      }}
    </Loaded>
  );
}
