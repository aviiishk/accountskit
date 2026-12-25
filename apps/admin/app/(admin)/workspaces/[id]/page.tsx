'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, useApi } from '@accountskit/auth/client';
import {
  Badge,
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
    <Loaded {...{ data, error }} retry={mutate}>
      {({ workspace: w, members, companies, tools, subscription, overrides }) => {
        const suspend = w.status === 'active';
        const override = (key: string, granted: boolean | null, title: string): Ask => ({
          title,
          body: 'This overrides what the plan includes, for this workspace only.',
          action: 'Save',
          danger: granted === false,
          run: (reason) => api('PUT', `${base}/entitlements`, { key, granted, reason, expiresAt: null }),
        });
        return (
          <>
            <PageHeader
              title={w.name}
              description={
                <Link className="font-semibold text-primary underline" href="/workspaces">
                  All workspaces
                </Link>
              }
              actions={
                can('admin.workspaces.manage') && (
                  <Button
                    size="sm"
                    variant={suspend ? 'destructive' : 'primary'}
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
            <div className="space-y-6">
              <Card>
                <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  {(
                    [
                      ['Status', <Status key="s" value={w.status} />],
                      [
                        'Plan',
                        subscription ? (
                          <span key="p" className="flex items-center gap-2">
                            {subscription.plan} <Status value={subscription.status} />
                          </span>
                        ) : (
                          'None'
                        ),
                      ],
                      ['Created', when(w.createdAt)],
                      [
                        'Workspace ID',
                        <code key="i" className="font-mono text-[13px] break-all">
                          {w.id}
                        </code>,
                      ],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-caption font-bold text-muted">{k}</dt>
                      <dd className="mt-0.5">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
              <section>
                <h2 className="mb-3 text-md font-semibold">Tools and entitlements</h2>
                {failed && (
                  <p role="alert" className="mb-2 text-sm text-[#b91c1c]">
                    {failed}
                  </p>
                )}
                <Table label="Tools and entitlements" head={['Tool', 'Entitlement', 'Switched on', '']}>
                  {tools.map((t) => {
                    const o = overrides.find((x) => x.key === t.entitlementKey);
                    return (
                      <tr key={t.slug}>
                        <Td className="font-semibold text-ink">{t.name}</Td>
                        <Td>
                          {t.entitled ? <Badge tone="success">Included</Badge> : <Badge>Not included</Badge>}
                          {o && (
                            <span className="mt-1 block text-caption text-muted">
                              Override: {o.reason}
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
                                      override(t.entitlementKey, null, `Remove the override for ${t.name}?`),
                                    )
                                  }
                                >
                                  Remove override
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
                            className="font-semibold text-primary hover:underline"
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
              <section>
                <h2 className="mb-3 text-md font-semibold">Companies</h2>
                {companies.length ? (
                  <Table label="Companies" head={['Name', 'Country', 'Currency', 'Status']}>
                    {companies.map((c) => (
                      <tr key={c.id}>
                        <Td className="font-semibold text-ink">{c.name}</Td>
                        <Td>{c.countryCode}</Td>
                        <Td>{c.currency}</Td>
                        <Td>
                          <Status value={c.status} />
                        </Td>
                      </tr>
                    ))}
                  </Table>
                ) : (
                  <p className="text-sm text-muted">None.</p>
                )}
              </section>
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
