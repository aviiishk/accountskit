'use client';
import { useState } from 'react';
import type { Me } from '@accountskit/contracts';
import { api, useForm } from '@accountskit/auth/client';
import { Alert, Button, Input, Logo } from '@accountskit/ui';
import { CompanyForm } from './company-form';
import { signOut } from './workspace';

export function Onboarding({ me, done }: { me: Me; done: (workspaceId: string) => Promise<unknown> }) {
  const [workspace, setWorkspace] = useState<string | null>(null);
  const f = useForm(async (d) => {
    if (!me.user.fullName) await api('PATCH', '/me', { fullName: d.get('fullName') });
    setWorkspace((await api<{ id: string }>('POST', '/workspaces', { name: d.get('name') })).id);
  });
  return (
    <div className="min-h-dvh bg-surface">
      <header className="flex items-center justify-between px-5 py-4 md:px-8">
        <Logo />
        <Button variant="tertiary" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-6 pb-16">
        <ol className="mb-6 flex gap-2" aria-label="Setup progress">
          {['Workspace', 'Company'].map((label, i) => {
            const on = (workspace ? 1 : 0) >= i;
            return (
              <li
                key={label}
                aria-current={(workspace ? 1 : 0) === i ? 'step' : undefined}
                className="flex-1"
              >
                <span
                  className={`block h-1.5 rounded-full transition-colors duration-300 ${on ? 'bg-primary' : 'bg-hairline'}`}
                />
                <span className="mt-2 block text-caption font-bold text-muted">
                  {i + 1}. {label}
                </span>
              </li>
            );
          })}
        </ol>
        <div
          key={workspace ? 'company' : 'workspace'}
          className="ak-rise rounded-lg border border-hairline bg-canvas p-6 shadow-card md:p-8"
        >
          {!workspace ? (
            <form method="post" onSubmit={f.onSubmit} className="space-y-5">
              <div>
                <h1 className="text-xl font-bold tracking-tight">Set up your workspace</h1>
                <p className="mt-1.5 text-sm text-muted">
                  A workspace holds your companies, team and tools. Joining someone else? Open the invitation
                  link they gave you.
                </p>
              </div>
              {f.message && <Alert tone="danger">{f.message}</Alert>}
              {!me.user.fullName && (
                <Input
                  label="Your name"
                  name="fullName"
                  required
                  maxLength={120}
                  autoComplete="name"
                  error={f.fields.fullName}
                />
              )}
              <Input
                label="Workspace name"
                name="name"
                required
                minLength={2}
                maxLength={80}
                hint="For example, the name of your firm."
                error={f.fields.name}
              />
              <Button type="submit" busy={f.busy} className="w-full">
                Continue
              </Button>
            </form>
          ) : (
            <>
              <h1 className="text-xl font-bold tracking-tight">Add your first company</h1>
              <p className="mt-1.5 mb-6 text-sm text-muted">
                Tools run for one company at a time. You can add more later.
              </p>
              <CompanyForm
                action="Finish setup"
                submit={async (c) => {
                  await api('POST', `/workspaces/${workspace}/companies`, c);
                  await done(workspace);
                }}
              />
              <button
                type="button"
                className="mt-2 min-h-11 text-sm font-semibold text-primary hover:underline"
                onClick={() => void done(workspace)}
              >
                Skip for now
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
