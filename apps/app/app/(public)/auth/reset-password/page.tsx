'use client';
import { useState } from 'react';
import { authAction, RequestError, useForm } from '@accountskit/auth/client';
import { Alert, Button, CodeStep, PasswordInput } from '@accountskit/ui';

export default function ResetPassword() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const f = useForm(async (d) => {
    try {
      await authAction('password', { password: d.get('password') });
    } catch (e) {
      if (!(e instanceof RequestError && e.code === 'MFA_REQUIRED')) throw e;
      // The emailed link replaces the password only. The second step is still needed.
      return setFactorId((await authAction<{ factorId: string | null }>('factors')).factorId);
    }
    await authAction('sign-out', { everywhere: true });
    window.location.replace('/sign-in?reset=1');
  });
  if (factorId)
    return (
      <CodeStep submit={(code) => authAction('verify', { factorId, code }).then(() => setFactorId(null))} />
    );
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Choose a new password</h1>
        <p className="mt-1.5 text-sm text-muted">
          You will be signed out everywhere and can then sign in with it.
        </p>
      </div>
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      <PasswordInput
        label="New password"
        name="password"
        autoComplete="new-password"
        minLength={10}
        maxLength={72}
        required
        hint="At least 10 characters."
        error={f.fields.password}
      />
      <Button type="submit" busy={f.busy} className="w-full">
        Save password
      </Button>
    </form>
  );
}
