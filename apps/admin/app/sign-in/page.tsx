'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, authAction, safeNext, useForm } from '@accountskit/auth/client';
import type { Me } from '@accountskit/contracts';
import { Alert, Button, CodeForm, Input, Logo, MfaSetup, PasswordInput } from '@accountskit/ui';

type Step = { at: 'password' } | { at: 'code'; factorId: string } | { at: 'enroll' } | { at: 'refused' };
function Form() {
  const next = safeNext(useSearchParams().get('next'));
  const [step, setStep] = useState<Step>({ at: 'password' });
  const enter = () => window.location.assign(next);
  const f = useForm(async (d) => {
    await authAction('sign-in', { email: d.get('email'), password: d.get('password') });
    const me = await api<Me>('GET', '/me');
    if (!me.platform.assigned) {
      await authAction('sign-out');
      return setStep({ at: 'refused' });
    }
    const { factorId } = await authAction<{ factorId: string | null }>('factors');
    setStep(factorId ? { at: 'code', factorId } : { at: 'enroll' });
  });
  if (step.at === 'refused')
    return (
      <div className="space-y-5">
        <Alert tone="danger" title="No admin access">
          This account has no platform role. You have been signed out.
        </Alert>
        <Button variant="secondary" className="w-full" onClick={() => setStep({ at: 'password' })}>
          Use another account
        </Button>
      </div>
    );
  if (step.at === 'code')
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Enter your code</h1>
          <p className="mt-1.5 text-sm text-muted">Open your authenticator app.</p>
        </div>
        <CodeForm
          action="Verify"
          submit={async (code) => {
            await authAction('verify', { factorId: step.factorId, code });
            enter();
          }}
        />
      </div>
    );
  if (step.at === 'enroll')
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Set up two-step verification</h1>
          <p className="mt-1.5 text-sm text-muted">Every admin account needs it.</p>
        </div>
        <MfaSetup
          enroll={() => authAction('enroll')}
          verify={(factorId, code) => authAction('verify', { factorId, code })}
          done={enter}
        />
      </div>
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
