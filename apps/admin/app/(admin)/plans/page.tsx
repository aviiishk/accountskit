'use client';
import { CreditCard } from 'lucide-react';
import Link from 'next/link';
import { useApi } from '@accountskit/auth/client';
import { Empty, Loaded, PageHeader, Panel, Status, Table, Td } from '@accountskit/ui';

interface Data {
  subscriptions: { plan: string; status: string; total: number }[] | null;
  workspaces: { total: number } | null;
}
interface Tool {
  slug: string;
  name: string;
  entitlementKey: string;
  visibility: string;
  installations: number;
}
/** Which workspaces are on which plan. Amounts and invoices are not here, because no payment provider is connected. */
export default function Plans() {
  const { data, error, mutate } = useApi<Data>('/admin/overview');
  const tools = useApi<Tool[]>('/admin/tools');
  return (
    <>
      <PageHeader
        title="Plans"
        description="How many workspaces are on each plan, and what a plan can include."
      />
      <Loaded {...{ data, error }} retry={mutate}>
        {({ subscriptions, workspaces }) => {
          const list = subscriptions ?? [];
          const without = (workspaces?.total ?? 0) - list.reduce((t, s) => t + s.total, 0);
          const all = Math.max(1, workspaces?.total ?? 0);
          return (
            <div className="space-y-6">
              {list.length ? (
                <Table
                  label="Plans"
                  head={[
                    'Plan',
                    'Status',
                    { label: 'Workspaces', numeric: true },
                    { label: 'Share', numeric: true },
                  ]}
                >
                  {list.map((s) => (
                    <tr key={s.plan + s.status}>
                      <Td className="font-semibold text-ink">{s.plan}</Td>
                      <Td>
                        <Status value={s.status} />
                      </Td>
                      <Td numeric>{s.total.toLocaleString('en-IN')}</Td>
                      <Td numeric>{Math.round((s.total / all) * 100)}%</Td>
                    </tr>
                  ))}
                  {without > 0 && (
                    <tr>
                      <Td className="text-muted">No plan</Td>
                      <Td />
                      <Td numeric>{without.toLocaleString('en-IN')}</Td>
                      <Td numeric>{Math.round((without / all) * 100)}%</Td>
                    </tr>
                  )}
                </Table>
              ) : (
                <Empty icon={CreditCard} title="No workspace has a plan yet">
                  A new workspace gets the default plan when it is created.
                </Empty>
              )}
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <Panel
                  title="What a plan can include"
                  note="Each tool is one entry that a plan has or has not"
                >
                  <Loaded data={tools.data} error={tools.error} retry={tools.mutate}>
                    {(items) => (
                      <ul>
                        {items
                          .filter((t) => t.visibility === 'customer')
                          .map((t) => (
                            <li
                              key={t.slug}
                              className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-hairline-soft py-2.5 text-sm last:border-0"
                            >
                              <span className="font-semibold text-ink">{t.name}</span>
                              <span className="text-muted">
                                switched on in {t.installations.toLocaleString('en-IN')}
                              </span>
                            </li>
                          ))}
                      </ul>
                    )}
                  </Loaded>
                </Panel>
                <Panel title="How it works">
                  <dl className="space-y-3.5 text-sm">
                    <div>
                      <dt className="font-semibold text-ink">An exception for one workspace</dt>
                      <dd className="text-body">
                        Open it under{' '}
                        <Link href="/workspaces" className="font-semibold text-primary underline">
                          Workspaces
                        </Link>
                        , then grant or withdraw a tool. A reason is required and recorded.
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-ink">Prices and what a plan includes</dt>
                      <dd className="text-body">
                        They are set in the database by a reviewed change, not from this page.
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-ink">Payments</dt>
                      <dd className="text-body">
                        This page has no amounts, invoices or card details. Each workspace sees on its Billing
                        page whether online payment is set up.
                      </dd>
                    </div>
                  </dl>
                </Panel>
              </div>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
