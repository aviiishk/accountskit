'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AuthHeader } from './auth.tsx';
import { Alert, Loading } from './basics.tsx';
import { Button } from './button.tsx';
import { CodeInput } from './otp.tsx';

export function CodeForm({
  action,
  waits,
  submit,
}: {
  action: string;
  waits?: boolean;
  submit: (code: string) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const refuse = (message: string) => {
    setError(message);
    setAttempt((n) => n + 1);
  };
  return (
    <form
      method="post"
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const code = String(new FormData(e.currentTarget).get('code'));
        if (code.length < 6) return setError('Enter all 6 digits.');
        setBusy(true);
        setError(undefined);
        try {
          await submit(code);
        } catch (err) {
          refuse((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <CodeInput
        label="6-digit code"
        error={error}
        attempt={attempt}
        hint="It changes every 30 seconds."
        {...(waits && { waits })}
      />
      <Button type="submit" busy={busy} className="w-full">
        {action}
      </Button>
    </form>
  );
}
/** The second step of signing in. `email` is the address that was just signed in with. */
export function CodeStep({
  email,
  submit,
  children,
}: {
  email?: string | undefined;
  submit: (code: string) => Promise<unknown>;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <AuthHeader title="Enter your code">
        Open your authenticator app and find AccountsKit
        {email && (
          <>
            {' '}
            for <b className="font-semibold break-words text-ink">{email}</b>
          </>
        )}
        .
      </AuthHeader>
      <CodeForm action="Verify" submit={submit} />
      {children}
    </div>
  );
}

const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <li className="flex gap-3">
    <span className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-primary-light text-caption font-bold text-primary-pressed">
      {n}
    </span>
    <div className="min-w-0 flex-1">
      <p className="text-sm leading-6 font-semibold text-ink">{title}</p>
      {children}
    </div>
  </li>
);
export function MfaSetup({
  enroll,
  verify,
  done,
}: {
  enroll: () => Promise<{ factorId: string; secret: string; qr: string }>;
  verify: (factorId: string, code: string) => Promise<unknown>;
  done: () => unknown;
}) {
  const [f, setF] = useState<{ factorId: string; secret: string; qr: string }>();
  const [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // a second enrolment would replace the first code
    started.current = true;
    enroll().then(setF, (e: Error) => setError(e.message));
  }, [enroll]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!f) return <Loading rows={2} />;
  return (
    <ol className="space-y-6">
      <Step n={1} title="Open an authenticator app on your phone">
        <p className="text-sm text-muted">Google Authenticator and Microsoft Authenticator both work.</p>
      </Step>
      <Step n={2} title="Scan this code with it">
        <div className="mt-3 flex flex-wrap items-center gap-5">
          <img
            src={f.qr}
            alt="QR code for your authenticator app"
            width={168}
            height={168}
            className="rounded-sm border border-hairline bg-white p-2"
          />
          <p className="min-w-0 flex-1 basis-44 text-sm text-muted">
            Cannot scan it? Enter this key in the app instead:
            <code className="mt-1.5 block rounded-sm bg-surface-sunken px-2.5 py-2 font-mono break-all text-ink select-all">
              {f.secret}
            </code>
          </p>
        </div>
      </Step>
      <Step n={3} title="Enter the code that the app shows">
        <div className="mt-3 max-w-[360px]">
          <CodeForm
            action="Turn on"
            waits
            submit={async (code) => {
              await verify(f.factorId, code);
              await done();
            }}
          />
        </div>
      </Step>
    </ol>
  );
}
