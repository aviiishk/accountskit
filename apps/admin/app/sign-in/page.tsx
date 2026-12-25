'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, authAction, safeNext, useForm } from '@accountskit/auth/client';
import type { Me } from '@accountskit/contracts';
import { Alert, Button, CodeStep, Input, Logo, PasswordInput } from '@accountskit/ui';

type Step = { at: 'password' } | { at: 'code'; factorId: string } | { at: 'refused'; staff: boolean };
function Form() {
  const next = safeNext(useSearchParams().get('next'));
  const [step, setStep] = useState<Step>({ at: 'password' });
  const refuse = async () => {
    const me = await api<Me>('GET', '/me');
    await authAction('sign-out');
    setStep({ at: 'refused', staff: me.platform.assigned });
  };
  const f = useForm(async (d) => {
    const { factorId } = await authAction<{ factorId: string | null }>('sign-in', {
      email: d.get('email'),
      password: d.get('password'),
    });
    if (factorId) setStep({ at: 'code', factorId });
    else await refuse();
  });
  if (step.at === 'refused')
    return (
      <div className="space-y-5">
        <Alert tone="danger" title="No admin access">
          {step.staff
            ? 'Turn on two-step verification in your AccountsKit settings first, then sign in here again.'
            : 'This account has no platform role. You have been signed out.'}
        </Alert>
        <Button variant="secondary" className="w-full" onClick={() => setStep({ at: 'password' })}>
          Use another account
        </Button>
      </div>
    );
  if (step.at === 'code')
    return (
      <CodeStep
        submit={async (code) => {
          await authAction('verify', { factorId: step.factorId, code });
          const me = await api<Me>('GET', '/me');
          if (me.platform.assigned) window.location.assign(next);
          else await refuse();
        }}
      />
    );
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Admin sign-in</h1>
        <p className="mt-1.5 text-sm text-muted">For AccountsKit staff. What you do here is recorded.</p>
      </div>
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        error={f.fields.email}
      />
      <PasswordInput
        label="Password"
        name="password"
        autoComplete="current-password"
        required
        error={f.fields.password}
      />
      <Button type="submit" busy={f.busy} className="w-full">
        Continue
      </Button>
    </form>
  );
}
export default function SignIn() {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="px-5 py-4 md:px-8">
        <Logo href="/sign-in" suffix="Admin" />
      </header>
      <main className="flex justify-center px-4 pt-[6vh] pb-16">
        <div className="ak-rise w-full max-w-md rounded-lg border border-hairline bg-canvas p-6 shadow-card md:p-8">
          <Suspense>
            <Form />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
