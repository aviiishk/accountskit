'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { authAction, useForm } from '@accountskit/auth/client';
import { Alert, Button, ButtonLink } from '@accountskit/ui';

/** A button, not an automatic step: mail scanners open links, and that would use up the one-time token. */
function Form() {
  const params = useSearchParams();
  const type = params.get('type') ?? 'signup';
  const token = params.get('token_hash') ?? params.get('token');
  const reset = type === 'recovery';
  const change = type === 'email_change';
  const [other, setOther] = useState(false);
  const f = useForm(async () => {
    const r = await authAction<{ other?: boolean }>('confirm', { token, type });
    if (r.other) return setOther(true);
    window.location.replace(
      reset ? '/auth/reset-password' : localStorage.getItem('ak.invite') ? '/invite' : '/',
    );
  });
  if (!token) return <Alert tone="danger">This link is not complete. Open it again from your email.</Alert>;
  if (other)
    return (
      <div className="space-y-5 text-center">
        <h1 className="text-xl font-bold tracking-tight">One more to go</h1>
        <p className="text-sm text-muted">
          This address is confirmed. Now open the link that we sent to your other address.
        </p>
      </div>
    );
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5 text-center">
      <h1 className="text-xl font-bold tracking-tight">
        {reset ? 'Reset your password' : 'Confirm your email'}
      </h1>
      <p className="text-sm text-muted">
        {reset
          ? 'Continue to choose a new password.'
          : change
            ? 'Confirm that you want to change your sign-in address.'
            : 'One click and your account is ready.'}
      </p>
      {f.message ? (
        <>
          <Alert tone="danger">{f.message}</Alert>
          <ButtonLink variant="secondary" href={reset ? '/forgot-password' : '/sign-in'}>
            {reset ? 'Send a new link' : 'Go to sign in'}
          </ButtonLink>
        </>
      ) : (
        <Button type="submit" busy={f.busy} className="w-full">
          {reset ? 'Continue' : 'Confirm email'}
        </Button>
      )}
    </form>
  );
}
export default function Confirm() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
