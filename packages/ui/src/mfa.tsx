'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Loading } from './basics.tsx';
import { Input } from './forms.tsx';

export function CodeForm({ action, submit }: { action: string; submit: (code: string) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <form
      method="post"
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(undefined);
        try {
          await submit(String(new FormData(e.currentTarget).get('code')).replace(/\s/g, ''));
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input
        label="6-digit code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        maxLength={7}
        error={error}
        className="tnum tracking-[0.3em]"
      />
      <Button type="submit" busy={busy} className="w-full">
        {action}
      </Button>
    </form>
  );
}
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
    <div className="space-y-5">
      <p className="text-sm">Scan this with an authenticator app, then enter the code it shows.</p>
      <img
        src={f.qr}
        alt="QR code for your authenticator app"
        width={184}
        height={184}
        className="mx-auto rounded-sm border border-hairline p-2"
      />
      <p className="text-center text-caption text-muted">
        Cannot scan it? Enter this key:{' '}
        <code className="font-mono break-all text-ink select-all">{f.secret}</code>
      </p>
      <CodeForm
        action="Turn on"
        submit={async (code) => {
          await verify(f.factorId, code);
          await done();
        }}
      />
    </div>
  );
}
