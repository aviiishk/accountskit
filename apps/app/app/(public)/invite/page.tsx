'use client';
import { useEffect, useState } from 'react';
import { api, RequestError, useForm } from '@accountskit/auth/client';
import { Alert, Button, ButtonLink } from '@accountskit/ui';

export default function Invite() {
  const [token, setToken] = useState<string | null>();
  const [signIn, setSignIn] = useState(false);
  useEffect(() => {
    const given = window.location.hash.slice(1);
    if (given) {
      localStorage.setItem('ak.invite', given); // kept through sign-up and email confirmation
      window.history.replaceState(null, '', '/invite');
    }
    setToken(given || localStorage.getItem('ak.invite'));
  }, []);
  const f = useForm(async () => {
    try {
      const r = await api<{ workspaceId: string }>('POST', '/invitations/accept', { token });
      localStorage.removeItem('ak.invite');
      localStorage.setItem('ak.workspace', r.workspaceId);
      window.location.replace('/');
    } catch (e) {
      if (e instanceof RequestError && (e.status === 401 || e.code === 'MFA_REQUIRED'))
        return setSignIn(true);
      throw e;
    }
  });
  if (token === undefined) return null;
  if (!token) return <Alert tone="danger">This invitation link is not complete. Ask for a new one.</Alert>;
  return (
    <form method="post" onSubmit={f.onSubmit} className="space-y-5 text-center">
      <h1 className="text-xl font-bold tracking-tight">You have been invited</h1>
      <p className="text-sm text-muted">
        Join a workspace on AccountsKit. Use the email address the invitation was sent to.
      </p>
      {f.message && <Alert tone="danger">{f.message}</Alert>}
      {signIn ? (
        <div className="space-y-3">
          <ButtonLink className="w-full" href="/sign-in?next=/invite">
            Sign in
          </ButtonLink>
          <ButtonLink className="w-full" variant="secondary" href="/sign-up?next=/invite">
            Create an account
          </ButtonLink>
        </div>
      ) : (
        <Button type="submit" busy={f.busy} className="w-full">
          Accept invitation
        </Button>
      )}
    </form>
  );
}
