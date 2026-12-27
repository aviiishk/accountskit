'use client';
import { Layers } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, useApi } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Confirm,
  Empty,
  Loaded,
  PageHeader,
  Panel,
  say,
  Status,
  Table,
  Td,
  Timeline,
  useToast,
  when,
} from '@accountskit/ui';
import { roleName, useAdmin } from '@/components/admin-shell';
import { eventIcon } from '@/components/event';
import { BackTo, Facts, Id } from '@/components/facts';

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
    <Loaded {...{ data, error }} retry={mutate} back={{ href: '/users', label: 'All users' }}>
      {({ user, memberships, history }) => {
        const suspend = user.status === 'active';
        return (
          <>
            <BackTo href="/users">Users</BackTo>
            <PageHeader
              title={user.fullName ?? user.email}
              description={user.fullName ? user.email : undefined}
              actions={
                can('admin.users.manage') &&
                user.id !== me.user.id && (
                  <Button size="sm" variant={suspend ? 'secondary' : 'primary'} onClick={() => setAsk(true)}>
                    {suspend ? 'Suspend' : 'Reactivate'}
                  </Button>
                )
              }
            />
            {!suspend && (
              <div className="mb-5">
                <Alert tone="warning" title="This account is suspended">
                  They cannot open any workspace. Nothing was deleted.
                </Alert>
              </div>
            )}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <section>
                  <h2 className="mb-3 text-md font-semibold">Workspaces</h2>
                  {memberships.length ? (
                    <Table label="Workspaces" head={['Workspace', 'Role', 'Membership']}>
                      {memberships.map((m) => (
                        <tr key={m.workspaceId}>
                          <Td>
                            {can('admin.workspaces.read') ? (
                              <Link
                                className="font-semibold text-ink hover:text-primary hover:underline"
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
                    <Empty icon={Layers} title="Not in any workspace">
                      They signed up but did not make or join one.
                    </Empty>
                  )}
                </section>
                {history && (
                  <Panel title="What happened to this account" note="From the audit log, newest first">
                    {history.length ? (
                      <Timeline
                        items={history.map((h) => ({
                          key: h.id,
                          at: h.occurredAt,
                          icon: eventIcon(h.action),
                          title: say(h.action),
                          detail: `${h.actorEmail ?? 'System'}${h.reason ? `: ${h.reason}` : ''}`,
                        }))}
                      />
                    ) : (
                      <p className="text-sm text-muted">
                        No change to this account has been recorded: no suspension, no staff role, no change
                        to two-step verification.
                      </p>
                    )}
                  </Panel>
                )}
              </div>
              <Panel title="Account">
                <Facts
                  items={[
                    ['Status', <Status key="s" value={user.status} />],
                    ['Joined', when(user.createdAt)],
                    ['Last seen', when(user.lastSeenAt)],
                    ['User ID', <Id key="i" value={user.id} name="user ID" />],
                  ]}
                />
                {can('admin.audit.read') && (
                  <Link
                    href={`/audit?actorId=${user.id}&name=${encodeURIComponent(user.email)}`}
                    className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
                  >
                    See what they did
                  </Link>
                )}
              </Panel>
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
