'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { authAction, leave, RequestError, safeNext, useForm } from '@accountskit/auth/client';
import { Alert, AuthHeader, AuthLayout, Button, Input, PasswordInput } from '@accountskit/ui';
import { AuthenticatorPanel, AuthLink, CodeStep } from '@accountskit/ui/auth';
import { StatementPanel } from '@/components/auth/statement-panel';

export default function SignIn() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [step, setStep] = useState<{ factorId: string; email: string } | null>(null);
  /** Too long between the password and the code: that session is gone, and only the password brings a new one. */
  const [over, setOver] = useState(false);
  const f = useForm(async (d) => {
    setOver(false);
    const email = String(d.get('email'));
    const r = await authAction<{ factorId: string | null }>('sign-in', {
      email,
      password: d.get('password'),
    });
    if (r.factorId) setStep({ factorId: r.factorId, email });
    else await leave(next);
  });
  if (step)
    return (
      <AuthLayout
        panel={<AuthenticatorPanel />}
        footer={
          <p>
            Lost your authenticator app? Contact support. We check who you are before we turn the code off.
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
              return setStep(null);
            }
            await leave(next);
          }}
        >
          <AuthLink onClick={() => setStep(null)}>Use another account</AuthLink>
        </CodeStep>
      </AuthLayout>
    );
  const signUp = `/sign-up${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}`;
  const why = params.get('why');
  return (
    <AuthLayout
      panel={
        <StatementPanel
          title="Every row is checked against the bank’s own balance."
          text="Statement to Tally reads the file in your browser, does the sum again after each transaction and marks any row that does not match."
        />
      }
      footer={
        <p>
          New to AccountsKit? <AuthLink href={signUp}>Create an account</AuthLink>
        </p>
      }
    >
      <form method="post" onSubmit={f.onSubmit} className="space-y-5">
        <AuthHeader title="Sign in">Use your AccountsKit email and password.</AuthHeader>
        {f.code === 'EMAIL_NOT_CONFIRMED' ? (
          <Alert tone="warning" title="Confirm your email first">
            Open the link that we sent when you signed up. If it is lost or has expired,{' '}
            <AuthLink href={signUp}>create the account again</AuthLink> with the same address, and we send a
            new link.
          </Alert>
        ) : f.message ? (
          <Alert tone="danger">{f.message}</Alert>
        ) : over ? (
          <Alert title="That took too long">Sign in again, then enter a new code.</Alert>
        ) : params.get('reset') ? (
          <Alert tone="success">Your password was changed. Sign in with the new one.</Alert>
        ) : why === 'ended' ? (
          <Alert title="Your session has ended">Sign in again to go back to where you were.</Alert>
        ) : (
          why === 'code' && (
            <Alert title="Your code is needed">Sign in again and enter the code from your app.</Alert>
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
        <div>
          <PasswordInput
            label="Password"
            name="password"
            autoComplete="current-password"
            required
            error={f.fields.password}
          />
          <p className="mt-1 text-right text-sm">
            <Link
              className="inline-flex min-h-9 items-center font-semibold text-primary hover:underline"
              href="/forgot-password"
            >
              Forgot password?
            </Link>
          </p>
        </div>
        <Button type="submit" busy={f.busy} className="w-full">
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
