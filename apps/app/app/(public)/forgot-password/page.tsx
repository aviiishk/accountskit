'use client';
import { KeyRound, MailCheck } from 'lucide-react';
import { useState } from 'react';
import { authAction, useForm } from '@accountskit/auth/client';
import { Alert, AuthHeader, AuthLayout, Button, Input } from '@accountskit/ui';
import { AuthLink } from '@accountskit/ui/auth';
import { SendAgain } from '@/components/auth/send-again';

export default function ForgotPassword() {
  const [sent, setSent] = useState<string | null>(null);
  const f = useForm(async (d) => {
    await authAction('recover', { email: d.get('email') });
    setSent(String(d.get('email')));
  });
  const back = (
    <p>
      Remembered it? <AuthLink href="/sign-in">Back to sign in</AuthLink>
    </p>
  );
  if (sent)
    return (
      <AuthLayout footer={back}>
        <AuthHeader arrives icon={MailCheck} title="Check your email">
          If this address has an account, a reset link is on its way to{' '}
          <b className="font-semibold wrap-anywhere text-ink">{sent}</b>.
        </AuthHeader>
        <p className="mt-6 border-t border-hairline pt-5 text-sm text-muted">
          Nothing after a few minutes? Look in the spam or junk folder, or{' '}
          <AuthLink onClick={() => setSent(null)}>try another address</AuthLink>.
          <span className="mt-1 block">
            <SendAgain label="Send the link again" send={() => authAction('recover', { email: sent })} />
          </span>
        </p>
      </AuthLayout>
    );
  return (
    <AuthLayout footer={back}>
      <form method="post" onSubmit={f.onSubmit} className="space-y-5">
        <AuthHeader icon={KeyRound} title="Reset your password">
          We will email you a link that lets you choose a new one.
        </AuthHeader>
        {f.message && <Alert tone="danger">{f.message}</Alert>}
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="name@company.com"
          required
          error={f.fields.email}
        />
        <Button type="submit" busy={f.busy} className="w-full">
          Send reset link
        </Button>
      </form>
    </AuthLayout>
  );
}
