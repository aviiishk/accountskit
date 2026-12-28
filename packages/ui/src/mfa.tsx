'use client';
import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AuthLink } from './auth-parts.tsx';
import { AuthHeader } from './auth.tsx';
import { Alert, Loading } from './basics.tsx';
import { Button } from './button.tsx';
import { Input } from './forms.tsx';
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
/** For someone without their phone: one of the codes they saved when they turned the second step on. */
export function RecoveryForm({
  action,
  submit,
}: {
  action: string;
  submit: (code: string) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <form
      method="post"
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const code = String(new FormData(e.currentTarget).get('recovery'));
        setBusy(true);
        setError(undefined);
        try {
          await submit(code);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input
        label="Recovery code"
        name="recovery"
        required
        autoFocus
        minLength={8}
        maxLength={60}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        className="font-mono"
        placeholder="abcd-efgh-ijkl-mnop"
        error={error}
        hint="From the list you saved. Each code works once."
      />
      <Button type="submit" busy={busy} className="w-full">
        {action}
      </Button>
    </form>
  );
}
/** The code from the app, or a recovery code instead. */
export function SecondStep({
  action,
  submit,
  recover,
}: {
  action: string;
  submit: (code: string) => Promise<unknown>;
  recover: (code: string) => Promise<unknown>;
}) {
  const [lost, setLost] = useState(false);
  return (
    <div className="space-y-4">
      {lost ? (
        <RecoveryForm action={action} submit={recover} />
      ) : (
        <CodeForm action={action} submit={submit} />
      )}
      <AuthLink onClick={() => setLost(!lost)}>
        {lost ? 'Use the code from your app' : 'No phone at hand? Use a recovery code'}
      </AuthLink>
    </div>
  );
}

/** Shown once: only a hash of each code is kept, so nobody can show them a second time. */
export function RecoveryCodes({ codes, done }: { codes: string[]; done: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const list = codes.map((c) => c.replace(/(.{4})(?=.)/g, '$1-'));
  const text = ['AccountsKit recovery codes', 'Each code works once.', '', ...list, ''].join('\r\n');
  return (
    <div className="space-y-5">
      <ul
        aria-label="Recovery codes"
        className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-sm bg-surface-sunken px-4 py-3.5 font-mono text-sm text-ink select-all min-[420px]:grid-cols-2"
      >
        {list.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {copied === false && <Alert tone="warning">Select the codes and copy them.</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? <Check size={16} className="ak-draw" aria-hidden /> : <Copy size={16} aria-hidden />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'accountskit-recovery-codes.txt';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
          }}
        >
          <Download size={16} aria-hidden />
          Download
        </Button>
      </div>
      <Button className="w-full" onClick={done}>
        I have saved them
      </Button>
    </div>
  );
}

/** The second step of signing in. `email` is the address that was just signed in with. */
export function CodeStep({
  email,
  submit,
  recover,
  children,
}: {
  email?: string | undefined;
  submit: (code: string) => Promise<unknown>;
  /** Left out where only the app counts, as for staff. */
  recover?: (code: string) => Promise<unknown>;
  children?: ReactNode;
}) {
  const [lost, setLost] = useState(false);
  if (lost && recover)
    return (
      <div className="space-y-6">
        <AuthHeader title="Use a recovery code">
          You saved a list of them when you turned on two-step verification.
        </AuthHeader>
        <RecoveryForm action="Continue" submit={recover} />
        <AuthLink onClick={() => setLost(false)}>Use the code from your app</AuthLink>
      </div>
    );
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
      {recover && (
        <p className="text-sm">
          <AuthLink onClick={() => setLost(true)}>No phone at hand? Use a recovery code</AuthLink>
        </p>
      )}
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
