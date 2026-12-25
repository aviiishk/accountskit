'use client';
import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { authAction, useForm } from '@accountskit/auth/client';
import { Alert, Button, Input, PasswordInput } from '@accountskit/ui';

export default function SignUp() {
  const [sent, setSent] = useState<string | null>(null);
  const f = useForm(async (d) => {
    await authAction('sign-up', { email: d.get('email'), password: d.get('password') });
    setSent(String(d.get('email')));
  });
  if (sent)
    return (
      <div role="status" className="text-center">
        <span className="ak-pop mx-auto grid size-14 place-items-center rounded-full bg-primary-light text-primary">
          <MailCheck size={28} strokeWidth={1.75} aria-hidden />
        </span>
        <h1 className="mt-5 text-lg font-semibold">Check your email</h1>
        <p className="mt-2 text-sm text-muted">
          If <b className="break-all text-ink">{sent}</b> can be registered, a confirmation link is on its
          way. If you already have an account,{' '}
          <Link className="font-semibold text-primary underline" href="/sign-in">
            sign in
          </Link>
          .
        </p>
      </div>
    );
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Create your account</h1>
        <p className="mt-1.5 text-sm text-muted">One account for your workspaces, companies and tools.</p>
      </div>
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      <Input
        label="Work email"
        name="email"
        type="email"
        autoComplete="username"
        required
        error={f.fields.email}
      />
      <PasswordInput
        label="Password"
        name="password"
        autoComplete="new-password"
        minLength={10}
        maxLength={72}
        required
        hint="At least 10 characters."
        error={f.fields.password}
      />
      <Button type="submit" busy={f.busy} className="w-full">
        Create account
      </Button>
      <p className="text-sm">
        Already have an account?{' '}
        <Link
          className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
          href="/sign-in"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
