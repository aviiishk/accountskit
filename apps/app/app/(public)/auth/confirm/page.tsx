'use client';
import { KeyRound, Link2Off, MailCheck, MailOpen } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { authAction, leave, useForm } from '@accountskit/auth/client';
import { Alert, AuthHeader, AuthLayout, Button, ButtonLink, Input } from '@accountskit/ui';
import { AuthLink } from '@accountskit/ui/auth';

/** For a link that has expired. The answer is the same for every address, so it says nothing about who has an account. */
function NewLink() {
  const [sent, setSent] = useState('');
  const f = useForm(async (d) => {
    const email = String(d.get('email'));
    await authAction('resend', { email });
    setSent(email);
  });
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-4 border-t border-hairline pt-5">
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      {sent && (
        <Alert tone="success">
          If <b className="wrap-anywhere">{sent}</b> still has to be confirmed, a new link is on its way.
        </Alert>
      )}
      <Input
        label="Your email"
        name="email"
        type="email"
        autoComplete="username"
        required
        maxLength={254}
        error={f.fields.email}
      />
      <Button type="submit" variant="secondary" busy={f.busy} className="w-full">
        Send a new link
      </Button>
    </form>
  );
}

/** A button, not an automatic step: mail scanners open links, and that would use up the one-time token. */
export default function Confirm() {
  const params = useSearchParams();
  const type = params.get('type') ?? 'signup';
  const token = params.get('token_hash') ?? params.get('token');
  const reset = type === 'recovery';
  const change = type === 'email_change';
  const [other, setOther] = useState(false);
  const f = useForm(async () => {
    const r = await authAction<{ other?: boolean }>('confirm', { token, type });
    if (r.other) return setOther(true);
    await leave(reset ? '/auth/reset-password' : localStorage.getItem('ak.invite') ? '/invite' : '/', true);
  });
  const again = (
    <ButtonLink className="w-full" href={reset ? '/forgot-password' : '/sign-in'}>
      {reset ? 'Send a new link' : 'Go to sign in'}
    </ButtonLink>
  );
  if (!token)
    return (
      <AuthLayout>
        <div className="space-y-6">
          <AuthHeader icon={Link2Off} tone="danger" title="This link is not complete">
            Part of the address is missing. Open it again from your email, or copy all of it.
          </AuthHeader>
          {again}
        </div>
      </AuthLayout>
    );
  if (f.code === 'LINK_INVALID' || f.code === 'VALIDATION_FAILED')
    return (
      <AuthLayout>
        <div className="space-y-6">
          <AuthHeader arrives icon={Link2Off} tone="danger" title="This link does not work any more">
            This link has expired or was already used.{' '}
            {reset
              ? 'Ask for a new one below.'
              : change
                ? 'Sign in, and start the change again in Settings.'
                : 'If you confirmed your email before, just sign in. If not, we send you a new link.'}
          </AuthHeader>
          <div className="space-y-3">{again}</div>
          {type === 'signup' && <NewLink />}
        </div>
      </AuthLayout>
    );
  if (other)
    return (
      <AuthLayout>
        <AuthHeader arrives icon={MailCheck} tone="success" title="One more to go">
          This address is confirmed. Now open the link that we sent to your other address.
        </AuthHeader>
      </AuthLayout>
    );
  return (
    <AuthLayout
      footer={
        <p>
          Not you?{' '}
          {reset
            ? 'Close this page. Your password stays as it is.'
            : change
              ? 'Close this page. The address stays as it is.'
              : 'Close this page. Nothing happens without the button.'}
        </p>
      }
    >
      <form method="post" onSubmit={f.onSubmit} className="space-y-6">
        <AuthHeader
          icon={reset ? KeyRound : MailOpen}
          title={reset ? 'Reset your password' : 'Confirm your email'}
        >
          {reset
            ? 'Continue to choose a new password.'
            : change
              ? 'Confirm that you want to change your sign-in address.'
              : 'One click and your account is ready.'}
        </AuthHeader>
        {f.message && <Alert tone="danger">{f.message}</Alert>}
        <Button type="submit" busy={f.busy} className="w-full">
          {reset ? 'Continue' : 'Confirm email'}
        </Button>
        {f.message && (
          <p className="text-sm">
            <AuthLink href="/sign-in">Go to sign in</AuthLink>
          </p>
        )}
      </form>
    </AuthLayout>
  );
}
