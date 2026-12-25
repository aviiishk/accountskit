'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { authAction, safeNext, useForm } from '@accountskit/auth/client';
import { Alert, Button, Input, PasswordInput } from '@accountskit/ui';

function Form() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const f = useForm(async (d) => {
    await authAction('sign-in', { email: d.get('email'), password: d.get('password') });
    window.location.assign(next);
  });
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
