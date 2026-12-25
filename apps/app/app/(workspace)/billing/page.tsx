'use client';
import { Check } from 'lucide-react';
import type { Billing } from '@accountskit/contracts';
import { useApi } from '@accountskit/auth/client';
import { Alert, Card, PageHeader, Status, Loaded, when } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export default function BillingPage() {
  const { ws } = useWorkspace();
  const { data, error, mutate } = useApi<Billing>(`/workspaces/${ws.id}/billing`);
  return (
    <>
      <PageHeader title="Billing" description="The plan for this workspace and what it includes." />
      <Loaded {...{ data, error }} retry={mutate}>
        {(b) => (
          <div className="max-w-2xl space-y-5">
            {!b.providerConnected && (
              <Alert>
                Online payment is not set up yet, so nothing is charged. Prices will be shown here before any
                payment is asked for.
              </Alert>
            )}
            <Card>
              {b.plan ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">{b.plan.name}</h2>
                    {b.status && <Status value={b.status} />}
                  </div>
                  <p className="mt-1.5 text-sm text-muted">{b.plan.description}</p>
                  {b.currentPeriodEnd && (
                    <p className="mt-3 text-sm">Current period ends {when(b.currentPeriodEnd)}.</p>
                  )}
                </>
              ) : (
                <h2 className="text-lg font-semibold">No plan</h2>
              )}
              <h3 className="mt-5 text-sm font-semibold">Included tools</h3>
              {b.entitlements.length ? (
                <ul className="mt-2 space-y-2">
                  {b.entitlements.map((e) => (
                    <li key={e} className="flex items-center gap-2 text-sm">
                      <Check size={17} className="text-success-deep" aria-hidden />
                      {e}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">None</p>
              )}
            </Card>
          </div>
        )}
      </Loaded>
    </>
  );
}
