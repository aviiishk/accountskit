'use client';
import { useEffect, useState } from 'react';
import { AuthLink } from '@accountskit/ui/auth';

/** Supabase Auth sends one address at most one message a minute, so asking sooner would do nothing. */
const WAIT = 60;
/** "Send it again" under a message that says an email is on its way. It never says whether the address has an account. */
export function SendAgain({ label, send }: { label: string; send: () => Promise<unknown> }) {
  const [left, setLeft] = useState(0);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <span>
      {left ? (
        <span className="tnum text-muted">You can ask again in {left} seconds.</span>
      ) : (
        <AuthLink
          onClick={() => {
            setLeft(WAIT);
            setSaid('Asked for a new link. It can take a few minutes.');
            send().catch((e: Error) => {
              setLeft(0);
              setSaid(e.message);
            });
          }}
        >
          {label}
        </AuthLink>
      )}{' '}
      <span role="status">{said}</span>
    </span>
  );
}
