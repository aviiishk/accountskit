'use client';
import { ArrowRight, Building2, Rocket } from 'lucide-react';
import type { Billing, Overview, Tool } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import { ButtonLink, Card, Empty, PageHeader, Stat, Status, Loaded, when } from '@accountskit/ui';
import { ToolCard } from '@/components/tool-card';
import { useWorkspace } from '@/components/workspace';

export default function Home() {
  const { me, ws, company, can } = useWorkspace();
  const on = ws.status === 'active';
  const o = useApi<Overview>(on ? `/workspaces/${ws.id}/overview` : null);
  const tools = useApi<Tool[]>(can('tools.read') ? `/workspaces/${ws.id}/tools` : null);
  const billing = useApi<Billing>(can('billing.read') ? `/workspaces/${ws.id}/billing` : null);
  if (!on) return null;
  return (
    <>
      <PageHeader
        title={me.user.fullName ? `Hello, ${me.user.fullName.split(' ')[0]}` : 'Overview'}
        description={
          <>
            {ws.name}
            {company && <> · {company.name}</>}
          </>
        }
      />
      {!company && (
        <div className="mb-6">
          <Empty
            icon={Building2}
            title="Add a company to start"
            action={
              can('company.create') && (
                <ButtonLink href="/companies" size="sm">
                  Add a company
                </ButtonLink>
              )
            }
          >
            Tools run for one company at a time.
            {!can('company.create') && ' Ask an admin to add one or to give you access.'}
          </Empty>
        </div>
      )}
      <Loaded data={o.data} error={o.error} retry={o.mutate}>
        {(d) => (
          <div className="space-y-8">
            <section
              aria-label="Summary"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]"
            >
              <Stat label="Tools switched on" value={d.toolsEnabled} />
              {d.members !== null && <Stat label="Members" value={d.members} />}
              <Stat label="Documents" value={d.documents} />
              <Stat
                label="Integrations"
                value={d.integrations.total}
                note={
                  d.integrations.failing
                    ? `${d.integrations.failing} failing`
                    : d.integrations.total
                      ? 'All healthy'
                      : 'None connected'
                }
              />
              {billing.data?.plan && (
                <Stat
                  label="Plan"
                  value={<span className="text-lg">{billing.data.plan.name}</span>}
                  note={billing.data.status && <Status value={billing.data.status} />}
                />
              )}
            </section>
            {tools.data && (
              <section>
                <h2 className="mb-3 text-md font-semibold">Your tools</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {tools.data.slice(0, 4).map((t) => (
                    <ToolCard key={t.slug} tool={t} />
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2 className="mb-3 text-md font-semibold">Recent tool use</h2>
              {d.recentLaunches.length === 0 ? (
                <Empty icon={Rocket} title="Nothing yet">
                  Open a tool and it appears here.
                </Empty>
              ) : (
                <Card className="p-0! md:p-0!">
                  <ul>
                    {d.recentLaunches.map((r, i) => (
                      <li
                        key={i}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline-soft px-5 py-3.5 text-sm last:border-0"
                      >
                        <span>
                          <b className="text-ink">{r.tool}</b>
                          {r.company && <> for {r.company}</>}
                          {r.user && <span className="text-muted"> · {r.user}</span>}
                        </span>
                        <time dateTime={r.at} className="text-caption text-muted">
                          {when(r.at)}
                        </time>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {can('audit.read') && (
                <a
                  href="/activity"
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                >
                  Full activity log <ArrowRight size={16} aria-hidden />
                </a>
              )}
            </section>
          </div>
        )}
      </Loaded>
    </>
  );
}
