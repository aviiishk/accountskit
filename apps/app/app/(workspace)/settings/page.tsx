'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import useSWR from 'swr';
import { NOTIFICATION_TYPES } from '@accountskit/contracts';
import { api, authAction, useApi, useForm } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Confirm,
  Dialog,
  Input,
  PageHeader,
  PasswordInput,
  Row,
  Rows,
  Status,
  Switch,
  useToast,
} from '@accountskit/ui';
import { CodeForm, MfaSetup, NewPasswordInput, RecoveryCodes, SecondStep } from '@accountskit/ui/auth';
import { useWorkspace } from '@/components/workspace';

export default function Settings() {
  const { me, refresh } = useWorkspace();
  const toast = useToast();
  const [everywhere, setEverywhere] = useState(false);
  const [mfa, setMfa] = useState(false);
  const [turnOff, setTurnOff] = useState(false);
  const [changing, setChanging] = useState(false);
  const [asked, setAsked] = useState('');
  /** True: asks for a code first. A list: the new codes, to be saved now. */
  const [codes, setCodes] = useState<string[] | true | null>(null);
  const recovered = useSearchParams().has('recovered');
  const factors = useSWR('factors', () =>
    authAction<{
      level: string;
      factorId: string | null;
      recovery: { total: number; remaining: number } | null;
    }>('factors'),
  );
  const newCodes = async (proof: object = {}) => {
    const r = await authAction<{ codes: string[] }>('recovery-codes', proof);
    setCodes(r.codes);
    await factors.mutate();
  };
  const turnedOff = async () => {
    setTurnOff(false);
    await factors.mutate();
    toast('Two-step verification is off');
  };
  const list = factors.data?.recovery;
  const prefs = useApi<Record<string, boolean>>('/notifications/preferences');
  const profile = useForm(async (d) => {
    await api('PATCH', '/me', { fullName: d.get('fullName') });
    await refresh();
    toast('Profile saved');
  });
  const password = useForm(async (d) => {
    await authAction('password', { current: d.get('current'), password: d.get('password') });
    toast('Password changed. Other devices were signed out.');
  });
  const address = useForm(async (d) => {
    await authAction('email', { email: d.get('email'), current: d.get('current') });
    setAsked(String(d.get('email')));
    setChanging(false);
  });
  return (
    <>
      <PageHeader
        title="Settings"
        description="Your own account. These settings follow you to every workspace."
      />
      {recovered && factors.data?.factorId && (
        <div className="mb-6">
          <Alert tone="warning" title="You signed in with a recovery code">
            It cannot be used again. {list && `${list.remaining} of ${list.total} are left. `}If your phone is
            lost, turn two-step verification off below with another recovery code, and on again with the new
            phone.
          </Alert>
        </div>
      )}
      <Rows>
        <Row title="Profile" note="Your name, as the other members of your workspaces see it.">
          <form method="post" onSubmit={profile.onSubmit} className="space-y-5">
            {profile.message && <Alert tone="danger">{profile.message}</Alert>}
            <Input
              label="Name"
              name="fullName"
              required
              maxLength={120}
              autoComplete="name"
              defaultValue={me.user.fullName ?? ''}
              error={profile.fields.fullName}
            />
            <Button type="submit" size="sm" busy={profile.busy}>
              Save
            </Button>
          </form>
        </Row>
        <Row title="Sign-in email" note="A new address counts once both mailboxes have confirmed it.">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 text-sm font-semibold break-words text-ink">{me.user.email}</p>
            {!changing && (
              <Button size="sm" variant="secondary" onClick={() => setChanging(true)}>
                Change email
              </Button>
            )}
          </div>
          {asked && !changing && (
            <div className="mt-4">
              <Alert title="Confirm it from both mailboxes">
                We sent a link to {me.user.email} and another to {asked}. Open both. Until then you sign in
                with the old address.
              </Alert>
            </div>
          )}
          {changing && (
            <form method="post" onSubmit={address.onSubmit} className="mt-5 space-y-5">
              {address.message && <Alert tone="danger">{address.message}</Alert>}
              <Input
                label="New email"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                error={address.fields.email}
              />
              <PasswordInput
                label="Current password"
                name="current"
                autoComplete="current-password"
                required
                error={address.fields.current}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" busy={address.busy}>
                  Send the links
                </Button>
                <Button size="sm" variant="tertiary" onClick={() => setChanging(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Row>
        <Row title="Two-step verification" note="Ask for a code from an authenticator app at every sign-in.">
          <div
            className={
              mfa && !factors.data?.factorId ? 'hidden' : 'flex min-h-9 flex-wrap items-center gap-3'
            }
          >
            {factors.data &&
              (factors.data.factorId ? (
                <div className="flex items-center gap-2">
                  <Status value="enabled" />
                  <Button size="sm" variant="tertiary" onClick={() => setTurnOff(true)}>
                    Turn off
                  </Button>
                </div>
              ) : (
                !mfa && (
                  <Button size="sm" variant="secondary" onClick={() => setMfa(true)}>
                    Turn on
                  </Button>
                )
              ))}
          </div>
          {factors.data?.factorId && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline-soft pt-4">
              <div className="min-w-0 flex-1 basis-56 text-sm">
                <p className="font-semibold text-ink">Recovery codes</p>
                <p className="text-muted">
                  {list
                    ? `${list.remaining} of ${list.total} left. Each one replaces the code from your phone once.`
                    : 'You have none. With them you can sign in without your phone.'}
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setCodes(true)}>
                {list ? 'Make new codes' : 'Make recovery codes'}
              </Button>
            </div>
          )}
          {factors.error && <p className="mt-3 text-sm text-[#b91c1c]">{(factors.error as Error).message}</p>}
          {mfa && !factors.data?.factorId && (
            <div>
              <MfaSetup
                enroll={() => authAction('enroll')}
                verify={(factorId, code) => authAction('verify', { factorId, code })}
                done={async () => {
                  setMfa(false);
                  await factors.mutate();
                  toast('Two-step verification is on');
                  // Without a list it still works, and the row above offers one.
                  await newCodes().catch((e: Error) => toast(e.message));
                }}
              />
            </div>
          )}
        </Row>
        <Row title="Password" note="Changing it signs out your other devices.">
          <form method="post" onSubmit={password.onSubmit} className="space-y-5">
            {password.message && <Alert tone="danger">{password.message}</Alert>}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={me.user.email}
              readOnly
              hidden
            />
            <PasswordInput
              label="Current password"
              name="current"
              autoComplete="current-password"
              required
              error={password.fields.current}
            />
            <NewPasswordInput label="New password" error={password.fields.password} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" busy={password.busy}>
                Change password
              </Button>
              <Button size="sm" variant="tertiary" onClick={() => setEverywhere(true)}>
                Sign out everywhere
              </Button>
            </div>
          </form>
        </Row>
        <Row title="Notifications" note="Shown inside AccountsKit. Security notices always arrive.">
          {prefs.error && <p className="text-sm text-[#b91c1c]">{prefs.error.message}</p>}
          <ul>
            {!prefs.error &&
              Object.entries(NOTIFICATION_TYPES).map(([type, label]) => (
                <li
                  key={type}
                  className="flex items-center justify-between gap-4 border-b border-hairline-soft py-1.5 text-sm first:pt-0 last:border-0"
                >
                  {label}
                  {/* The row is there before its switch, so the page does not grow while it is scrolled. */}
                  <span className="h-11 w-14 shrink-0">
                    {prefs.data && (
                      <Switch
                        label={label}
                        checked={prefs.data[type] ?? true}
                        onChange={async (inApp) => {
                          try {
                            await api('PUT', '/notifications/preferences', { type, inApp });
                            await prefs.mutate();
                          } catch (e) {
                            toast((e as Error).message);
                          }
                        }}
                      />
                    )}
                  </span>
                </li>
              ))}
          </ul>
        </Row>
      </Rows>
      <Dialog
        open={turnOff}
        onClose={() => setTurnOff(false)}
        title="Turn off two-step verification?"
        description="Your password alone will open your account. Enter a code to continue."
      >
        {turnOff && (
          <SecondStep
            action="Turn off"
            submit={async (code) => {
              await authAction('two-step-off', { factorId: factors.data!.factorId, code });
              await turnedOff();
            }}
            recover={async (recovery) => {
              await authAction('two-step-off', { recovery });
              await turnedOff();
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={codes !== null}
        onClose={() => setCodes(null)}
        title={codes === true ? 'Make recovery codes' : 'Save your recovery codes'}
        description={
          codes === true
            ? 'Enter a code from your app to continue. Codes from an older list stop working.'
            : 'If you lose your phone, one of these lets you in. Keep them where only you can find them. They are not shown again.'
        }
      >
        {codes === true ? (
          <CodeForm
            action="Continue"
            submit={(code) => newCodes({ factorId: factors.data!.factorId, code })}
          />
        ) : (
          codes && <RecoveryCodes codes={codes} done={() => setCodes(null)} />
        )}
      </Dialog>
      <Confirm
        open={everywhere}
        onClose={() => setEverywhere(false)}
        title="Sign out everywhere?"
        body="Every device, including this one, has to sign in again. Other devices can stay open for up to 10 minutes."
        action="Sign out everywhere"
        onConfirm={async () => {
          await authAction('sign-out', { everywhere: true });
          window.location.assign('/sign-in');
        }}
      />
    </>
  );
}
