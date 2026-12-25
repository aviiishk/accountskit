'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { authAction, safeNext, useForm } from '@accountskit/auth/client';
import { Alert, Button, CodeStep, Input, PasswordInput } from '@accountskit/ui';

function Form() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [factorId, setFactorId] = useState<string | null>(null);
  const enter = () => window.location.assign(next);
  const f = useForm(async (d) => {
    const r = await authAction<{ factorId: string | null }>('sign-in', {
      email: d.get('email'),
      password: d.get('password'),
    });
    if (r.factorId) setFactorId(r.factorId);
    else enter();
  });
  if (factorId)
    return (
      <>
        <CodeStep submit={(code) => authAction('verify', { factorId, code }).then(enter)} />
        <p className="mt-4 text-sm text-muted">
          Lost your authenticator app? Contact support. We check who you are before we turn the code off.
        </p>
      </>
    );
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      <h1 className="text-xl font-bold tracking-tight">Sign in</h1>
      {params.get('reset') && (
        <Alert tone="success">Your password was changed. Sign in with the new one.</Alert>
      )}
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
        Sign in
      </Button>
      <div className="flex flex-wrap justify-between gap-x-4 text-sm">
        <Link
          className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
          href="/forgot-password"
        >
          Forgot password?
        </Link>
        <Link
          className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
          href={`/sign-up${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}`}
        >
          Create an account
        </Link>
      </div>
    </form>
  );
}
export default function SignIn() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
