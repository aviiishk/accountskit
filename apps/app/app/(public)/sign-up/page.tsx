'use client';
import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { authAction, useForm } from '@accountskit/auth/client';
import { Alert, AuthHeader, AuthLayout, Button, Input } from '@accountskit/ui';
import { AuthLink, NewPasswordInput } from '@accountskit/ui/auth';
import { SendAgain } from '@/components/auth/send-again';
import { StatementPanel } from '@/components/auth/statement-panel';

export default function SignUp() {
  const [sent, setSent] = useState<string | null>(null);
  const f = useForm(async (d) => {
    await authAction('sign-up', { email: d.get('email'), password: d.get('password') });
    setSent(String(d.get('email')));
  });
  if (sent)
    return (
      <AuthLayout
        footer={
          <p>
            Already have an account? <AuthLink href="/sign-in">Sign in</AuthLink>
          </p>
        }
      >
        <AuthHeader arrives icon={MailCheck} title="Check your email">
          If <b className="font-semibold wrap-anywhere text-ink">{sent}</b> can be registered, a confirmation
          link is on its way. Open it to finish.
        </AuthHeader>
        <div className="mt-6 border-t border-hairline pt-5 text-sm text-muted">
          <p className="font-semibold text-ink">Nothing after a few minutes?</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Look in the spam or junk folder.</li>
            <li>
              Check the address above.{' '}
              <AuthLink onClick={() => setSent(null)}>Use a different email</AuthLink>
            </li>
            <li>
              <SendAgain label="Send the link again" send={() => authAction('resend', { email: sent })} />
            </li>
          </ul>
        </div>
      </AuthLayout>
    );
  return (
    <AuthLayout
      panel={
        <StatementPanel
          title="From a bank statement to vouchers in Tally."
          text="Open the statement, choose a ledger for each party, and download a file that Tally imports. The statement stays in your browser."
        />
      }
      footer={
        <p>
          Already have an account? <AuthLink href="/sign-in">Sign in</AuthLink>
        </p>
      }
    >
      <form method="post" onSubmit={f.onSubmit} className="space-y-5">
        <AuthHeader title="Create your account">
          One account for your workspaces, companies and tools.
        </AuthHeader>
        {f.message && <Alert tone="danger">{f.message}</Alert>}
        <Input
          label="Work email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="name@company.com"
          required
          error={f.fields.email}
        />
        <NewPasswordInput label="Password" error={f.fields.password} />
        <Button type="submit" busy={f.busy} className="w-full">
          Create account
        </Button>
        <p className="text-sm text-muted">Next, we email you a link to confirm the address.</p>
      </form>
    </AuthLayout>
  );
}
