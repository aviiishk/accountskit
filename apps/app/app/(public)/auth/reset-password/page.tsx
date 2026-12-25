'use client';
import { authAction, useForm } from '@accountskit/auth/client';
import { Alert, Button, PasswordInput } from '@accountskit/ui';

export default function ResetPassword() {
  const f = useForm(async (d) => {
    await authAction('password', { password: d.get('password') });
    await authAction('sign-out', { everywhere: true });
    window.location.replace('/sign-in?reset=1');
  });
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
