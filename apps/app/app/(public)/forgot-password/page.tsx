'use client';
import Link from 'next/link';
import { useState } from 'react';
import { authAction, useForm } from '@accountskit/auth/client';
import { Alert, Button, Input } from '@accountskit/ui';

export default function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const f = useForm(async (d) => {
    await authAction('recover', { email: d.get('email') });
    setSent(true);
  });
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Reset your password</h1>
        <p className="mt-1.5 text-sm text-muted">We will email you a link that lets you choose a new one.</p>
      </div>
      {sent && <Alert tone="success">If this address has an account, a reset link is on its way.</Alert>}
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        error={f.fields.email}
      />
      <Button type="submit" busy={f.busy} className="w-full">
        Send reset link
      </Button>
      <Link
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        href="/sign-in"
      >
        Back to sign in
      </Link>
    </form>
  );
}
