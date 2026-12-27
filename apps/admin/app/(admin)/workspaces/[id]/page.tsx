'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, useApi } from '@accountskit/auth/client';
import {
  Alert,
  Badge,
  Button,
  Confirm,
  Loaded,
  PageHeader,
  Panel,
  Status,
  Table,
  Td,
  useToast,
  when,
} from '@accountskit/ui';
import { roleName, useAdmin } from '@/components/admin-shell';
import { BackTo, Facts, Id } from '@/components/facts';

interface Detail {
  workspace: { id: string; name: string; status: string; createdAt: string };
  members: { userId: string; email: string; role: string; status: string }[];
  companies: { id: string; name: string; countryCode: string; currency: string; status: string }[];
  tools: { slug: string; name: string; entitlementKey: string; entitled: boolean; installation: string }[];
  subscription: { plan: string; status: string } | null;
  overrides: { id: string; key: string; granted: boolean; reason: string; expiresAt: string | null }[];
}
type Ask = {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
  run: (reason: string) => Promise<unknown>;
};
export default function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAdmin();
  const { data, error, mutate } = useApi<Detail>(`/admin/workspaces/${id}`);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [failed, setFailed] = useState('');
  const toast = useToast();
  const base = `/admin/workspaces/${id}`;
  return (
    <Loaded {...{ data, error }} retry={mutate} back={{ href: '/workspaces', label: 'All workspaces' }}>
      {({ workspace: w, members, companies, tools, subscription, overrides }) => {
        const suspend = w.status === 'active';
        const owner = members.find((m) => m.role === 'workspace_owner' && m.status === 'active');
        const override = (key: string, granted: boolean | null, title: string): Ask => ({
          title,
          body:
            granted === null
              ? 'The plan decides again whether this workspace has it.'
              : 'This is an exception to the plan, for this workspace only.',
          action: granted === null ? 'Remove exception' : granted ? 'Grant' : 'Withdraw',
          danger: granted === false,
          run: (reason) => api('PUT', `${base}/entitlements`, { key, granted, reason, expiresAt: null }),
        });
        return (
          <>
            <BackTo href="/workspaces">Workspaces</BackTo>
            <PageHeader
              title={w.name}
              description={owner ? `Owned by ${owner.email}` : 'Nobody owns this workspace at the moment.'}
              actions={
                can('admin.workspaces.manage') && (
                  <Button
                    size="sm"
                    variant={suspend ? 'secondary' : 'primary'}
                    onClick={() =>
                      setAsk({
                        title: `${suspend ? 'Suspend' : 'Reactivate'} ${w.name}?`,
                        body: suspend
                          ? 'Nobody in it can open tools, documents or settings. Nothing is deleted, and members are told that it is suspended.'
                          : 'Members can use it again.',
                        action: suspend ? 'Suspend' : 'Reactivate',
                        danger: suspend,
                        run: (reason) =>
                          api('PUT', `${base}/status`, { status: suspend ? 'suspended' : 'active', reason }),
                      })
                    }
                  >
                    {suspend ? 'Suspend' : 'Reactivate'}
                  </Button>
                )
              }
            />
            {!suspend && (
              <div className="mb-5">
                <Alert tone="warning" title="This workspace is suspended">
                  Its members cannot open tools, documents or settings. Nothing was deleted.
                </Alert>
              </div>
            )}
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <section>
                  <h2 className="mb-3 text-md font-semibold">Tools</h2>
                  {failed && (
                    <div className="mb-3">
                      <Alert tone="danger" title="The tool was not changed">
                        {failed}
                      </Alert>
                    </div>
                  )}
                  <Table label="Tools" head={['Tool', 'In the plan', 'Switched on', '']}>
                    {tools.map((t) => {
                      const o = overrides.find((x) => x.key === t.entitlementKey);
                      return (
                        <tr key={t.slug}>
                          <Td className="font-semibold text-ink">{t.name}</Td>
                          <Td>
                            {t.entitled ? (
                              <Badge tone="success">Included</Badge>
                            ) : (
                              <Badge>Not included</Badge>
                            )}
                            {o && (
                              <span className="mt-1 block text-caption text-muted">
                                Exception: {o.reason}
                                {o.expiresAt && `, until ${when(o.expiresAt)}`}
                              </span>
                            )}
                          </Td>
                          <Td>
                            <Status value={t.installation} />
                          </Td>
                          <Td className="text-right whitespace-nowrap">
                            {can('admin.entitlements.manage') && (
                              <>
                                {o && (
                                  <Button
                                    size="sm"
                                    variant="tertiary"
                                    onClick={() =>
                                      setAsk(
                                        override(
                                          t.entitlementKey,
                                          null,
                                          `Remove the exception for ${t.name}?`,
                                        ),
                                      )
                                    }
                                  >
                                    Remove exception
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="tertiary"
                                  onClick={() =>
                                    setAsk(
                                      override(
                                        t.entitlementKey,
                                        !t.entitled,
                                        `${t.entitled ? 'Withdraw' : 'Grant'} ${t.name}?`,
                                      ),
                                    )
                                  }
                                >
                                  {t.entitled ? 'Withdraw' : 'Grant'}
                                </Button>
                              </>
                            )}
                            {can('admin.tools.manage') && (
                              <Button
                                size="sm"
                                variant="tertiary"
                                onClick={async () => {
                                  setFailed('');
                                  try {
                                    await api('PUT', `${base}/tools/${t.slug}`, {
                                      enabled: t.installation !== 'enabled',
                                    });
                                    await mutate();
                                    toast(`${t.name} updated`);
                                  } catch (e) {
                                    setFailed((e as Error).message);
                                  }
                                }}
                              >
                                {t.installation === 'enabled' ? 'Switch off' : 'Switch on'}
                              </Button>
                            )}
                          </Td>
                        </tr>
                      );
                    })}
                  </Table>
                </section>
                <section>
                  <h2 className="mb-3 text-md font-semibold">Members</h2>
                  <Table label="Members" head={['Person', 'Role', 'Membership']}>
                    {members.map((m) => (
                      <tr key={m.userId}>
                        <Td>
                          {can('admin.users.read') ? (
                            <Link
                              className="font-semibold text-ink hover:text-primary hover:underline"
                              href={`/users/${m.userId}`}
                            >
                              {m.email}
                            </Link>
                          ) : (
                            m.email
                          )}
                        </Td>
                        <Td>{roleName(m.role)}</Td>
                        <Td>
                          <Status value={m.status} />
                        </Td>
                      </tr>
                    ))}
                  </Table>
                </section>
              </div>
              <div className="space-y-5">
                <Panel title="Workspace">
                  <Facts
                    items={[
                      ['Status', <Status key="s" value={w.status} />],
                      [
                        'Plan',
                        subscription ? (
                          <span key="p" className="flex flex-wrap items-center gap-2">
                            {subscription.plan} <Status value={subscription.status} />
                          </span>
                        ) : (
                          'None'
                        ),
                      ],
                      ['Created', when(w.createdAt)],
                      ['Workspace ID', <Id key="i" value={w.id} name="workspace ID" />],
                    ]}
                  />
                </Panel>
                <Panel
                  title="Companies"
                  note={companies.length ? 'Their books are not visible to staff' : undefined}
                >
                  {companies.length ? (
                    <ul>
                      {companies.map((c) => (
                        <li
                          key={c.id}
                          className="flex items-center justify-between gap-3 border-b border-hairline-soft py-2.5 text-sm last:border-0"
                        >
                          <span className="min-w-0">
                            <span className="block break-words text-ink">{c.name}</span>
                            <span className="block text-caption text-muted">
                              {c.countryCode}, {c.currency}
                            </span>
                          </span>
                          {c.status !== 'active' && <Status value={c.status} />}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">No company has been added yet.</p>
                  )}
                </Panel>
              </div>
            </div>
            <Confirm
              open={ask !== null}
              onClose={() => setAsk(null)}
              askReason
              title={ask?.title ?? ''}
              body={ask?.body}
              action={ask?.action ?? ''}
              danger={ask?.danger}
              onConfirm={async (reason) => {
                await ask!.run(reason);
                await mutate();
                toast('Saved');
              }}
            />
          </>
        );
      }}
    </Loaded>
  );
}
