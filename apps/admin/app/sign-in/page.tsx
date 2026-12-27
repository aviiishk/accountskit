'use client';
import { ShieldX } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, authAction, leave, RequestError, safeNext, useForm } from '@accountskit/auth/client';
import type { Me } from '@accountskit/contracts';
import { Alert, AuthHeader, AuthLayout, Button, Input, PasswordInput } from '@accountskit/ui';
import { AuthenticatorPanel, AuthLink, CodeStep } from '@accountskit/ui/auth';
import { StaffPanel } from '@/components/staff-panel';

type Step =
  { at: 'password' } | { at: 'code'; factorId: string; email: string } | { at: 'refused'; staff: boolean };
function SignInSteps() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [step, setStep] = useState<Step>({ at: 'password' });
  const refuse = async () => {
    const me = await api<Me>('GET', '/me');
    await authAction('sign-out');
    setStep({ at: 'refused', staff: me.platform.assigned });
  };
  /** Too long between the password and the code: that session is gone, and only the password brings a new one. */
  const [over, setOver] = useState(false);
  const f = useForm(async (d) => {
    setOver(false);
    const email = String(d.get('email'));
    const { factorId } = await authAction<{ factorId: string | null }>('sign-in', {
      email,
      password: d.get('password'),
    });
    if (factorId) setStep({ at: 'code', factorId, email });
    else await refuse();
  });
  if (step.at === 'refused')
    return (
      <AuthLayout suffix="Admin">
        <div className="space-y-6" role="alert">
          <AuthHeader arrives icon={ShieldX} tone="danger" title="No admin access">
            {step.staff
              ? 'Turn on two-step verification in your AccountsKit settings first, then sign in here again.'
              : 'This account has no platform role. You have been signed out.'}
          </AuthHeader>
          <Button variant="secondary" className="w-full" onClick={() => setStep({ at: 'password' })}>
            Use another account
          </Button>
        </div>
      </AuthLayout>
    );
  if (step.at === 'code')
    return (
      <AuthLayout
        suffix="Admin"
        panel={<AuthenticatorPanel tone="staff" />}
        footer={
          <p>
            Staff enter a new code at least every 12 hours. Lost your phone? An operator checks who you are,
            then turns the code off.
          </p>
        }
      >
        <CodeStep
          email={step.email}
          submit={async (code) => {
            try {
              await authAction('verify', { factorId: step.factorId, code });
            } catch (e) {
              if (!(e instanceof RequestError && e.status === 401)) throw e;
              setOver(true);
              return setStep({ at: 'password' });
            }
            const me = await api<Me>('GET', '/me');
            if (me.platform.assigned) await leave(next);
            else await refuse();
          }}
        >
          <AuthLink onClick={() => setStep({ at: 'password' })}>Use another account</AuthLink>
        </CodeStep>
      </AuthLayout>
    );
  const why = params.get('why');
  return (
    <AuthLayout
      suffix="Admin"
      panel={<StaffPanel />}
      footer={<p>For AccountsKit staff. Customers sign in to the AccountsKit app.</p>}
    >
      <form method="post" onSubmit={f.onSubmit} className="space-y-5">
        <AuthHeader title="Admin sign-in">Your password first, then the code from your phone.</AuthHeader>
        {f.message ? (
          <Alert tone="danger">{f.message}</Alert>
        ) : over ? (
          <Alert title="That took too long">Sign in again, then enter a new code.</Alert>
        ) : why === 'ended' ? (
          <Alert title="Your session has ended">Sign in again to go back to where you were.</Alert>
        ) : (
          why === 'code' && (
            <Alert title="A new code is needed">Sign in again and enter the code from your app.</Alert>
          )
        )}
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="name@company.com"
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
    </AuthLayout>
  );
}
export default function SignIn() {
  return (
    <Suspense>
      <SignInSteps />
    </Suspense>
  );
}
