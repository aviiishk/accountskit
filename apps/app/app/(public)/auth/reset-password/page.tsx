'use client';
import { KeyRound, Link2Off } from 'lucide-react';
import { useState } from 'react';
import { authAction, leave, RequestError, useForm } from '@accountskit/auth/client';
import { Alert, AuthHeader, AuthLayout, Button, ButtonLink } from '@accountskit/ui';
import { CodeStep, NewPasswordInput } from '@accountskit/ui/auth';

export default function ResetPassword() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const f = useForm(async (d) => {
    try {
      await authAction('password', { password: d.get('password') });
    } catch (e) {
      if (!(e instanceof RequestError && e.code === 'MFA_REQUIRED')) throw e;
      // The emailed link replaces the password only. The second step is still needed.
      return setFactorId((await authAction<{ factorId: string | null }>('factors')).factorId);
    }
    await authAction('sign-out', { everywhere: true });
    await leave('/sign-in?reset=1', true);
  });
  const second = async (code: object) => {
    await authAction('verify', code);
    setVerified(true);
    setFactorId(null);
  };
  if (factorId)
    return (
      <AuthLayout
        footer={
          <p>
            Lost your phone and the recovery codes? Contact support. We check who you are before we turn the
            code off.
          </p>
        }
      >
        <CodeStep
          submit={(code) => second({ factorId, code })}
          recover={(recovery) => second({ recovery })}
        />
      </AuthLayout>
    );
  // Opened without a fresh link, or long after it: there is no session to change a password in.
  if (f.code === 'UNAUTHENTICATED' || f.code === 'BAD_CREDENTIALS')
    return (
      <AuthLayout>
        <div className="space-y-6">
          <AuthHeader arrives icon={Link2Off} tone="danger" title="This reset link is no longer active">
            It works for a short time after you open it. Your password was not changed.
          </AuthHeader>
          <ButtonLink className="w-full" href="/forgot-password">
            Send a new link
          </ButtonLink>
        </div>
      </AuthLayout>
    );
  return (
    <AuthLayout>
      <form method="post" onSubmit={f.onSubmit} className="space-y-5">
        <AuthHeader icon={KeyRound} title="Choose a new password">
          You will be signed out everywhere and can then sign in with it.
        </AuthHeader>
        {f.message ? (
          <Alert tone="danger">{f.message}</Alert>
        ) : (
          verified && <Alert tone="success">Your code is correct. Now enter the new password again.</Alert>
        )}
        <NewPasswordInput label="New password" error={f.fields.password} />
        <Button type="submit" busy={f.busy} className="w-full">
          Save password
        </Button>
      </form>
    </AuthLayout>
  );
}
