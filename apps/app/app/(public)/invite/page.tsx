'use client';
import { Link2Off, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, leave, RequestError, useForm } from '@accountskit/auth/client';
import { Alert, AuthHeader, AuthLayout, Button, ButtonLink, Loading } from '@accountskit/ui';

export default function Invite() {
  const [token, setToken] = useState<string | null>();
  const [signIn, setSignIn] = useState(false);
  useEffect(() => {
    const take = () => {
      const given = window.location.hash.slice(1);
      if (!given) return false;
      localStorage.setItem('ak.invite', given); // kept through sign-up and email confirmation
      window.history.replaceState(null, '', '/invite');
      return true;
    };
    take();
    setToken(localStorage.getItem('ak.invite'));
    // A new link opened over an old one changes only the end of the address, and the browser then loads nothing.
    const again = () => take() && window.location.reload();
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, []);
  const f = useForm(async () => {
    try {
      const r = await api<{ workspaceId: string }>('POST', '/invitations/accept', { token });
      localStorage.removeItem('ak.invite');
      localStorage.setItem('ak.workspace', r.workspaceId);
      await leave('/', true);
    } catch (e) {
      if (e instanceof RequestError && (e.status === 401 || e.code === 'MFA_REQUIRED'))
        return setSignIn(true);
      throw e;
    }
  });
  if (token === undefined)
    return (
      <AuthLayout>
        <Loading rows={3} />
      </AuthLayout>
    );
  if (!token)
    return (
      <AuthLayout>
        <div className="space-y-6">
          <AuthHeader icon={Link2Off} tone="danger" title="This invitation link is not complete">
            Open it again from the email. If it still does not work, ask the person who invited you for a new
            one.
          </AuthHeader>
          <ButtonLink variant="secondary" className="w-full" href="/sign-in">
            Go to sign in
          </ButtonLink>
        </div>
      </AuthLayout>
    );
  if (f.code === 'INVITATION_INVALID')
    return (
      <AuthLayout>
        <div className="space-y-6">
          <AuthHeader arrives icon={Link2Off} tone="danger" title="This invitation cannot be used">
            {f.message} Ask the person who invited you for a new one.
          </AuthHeader>
          <div className="space-y-3">
            <ButtonLink className="w-full" href="/sign-in?next=/invite">
              Sign in with another address
            </ButtonLink>
            <ButtonLink className="w-full" variant="secondary" href="/">
              Go to AccountsKit
            </ButtonLink>
          </div>
        </div>
      </AuthLayout>
    );
  if (signIn)
    return (
      <AuthLayout footer={<p>We keep the invitation in this browser until you are signed in.</p>}>
        <div className="space-y-6">
          <AuthHeader arrives icon={Users} title="First, sign in">
            Use the email address that the invitation was sent to. Then you can accept it.
          </AuthHeader>
          <div className="space-y-3">
            <ButtonLink className="w-full" href="/sign-in?next=/invite">
              Sign in
            </ButtonLink>
            <ButtonLink className="w-full" variant="secondary" href="/sign-up?next=/invite">
              Create an account
            </ButtonLink>
          </div>
        </div>
      </AuthLayout>
    );
  return (
    <AuthLayout
      footer={<p>Use the email address that the invitation was sent to. It works for 7 days, and once.</p>}
    >
      <form method="post" onSubmit={f.onSubmit} className="space-y-6">
        <AuthHeader icon={Users} title="You have been invited">
          Join a workspace on AccountsKit and work in it with your team.
        </AuthHeader>
        {f.message && <Alert tone="danger">{f.message}</Alert>}
        <Button type="submit" busy={f.busy} className="w-full">
          Accept invitation
        </Button>
      </form>
    </AuthLayout>
  );
}
