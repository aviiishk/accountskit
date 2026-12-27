'use client';
/* `@accountskit/ui/auth`: not in the main entry, because everything there is loaded with every page of the apps. */
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { cx } from './basics.tsx';
import { PasswordInput } from './forms.tsx';

/** What stands beside the form on a wide screen: one message, and a drawing of what it is about. */
export function AuthPanel({
  tone = 'brand',
  title,
  text,
  children,
}: {
  tone?: 'brand' | 'staff';
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <aside className="ak-auth-panel" data-tone={tone}>
      <div className="ak-rise relative max-w-[34rem]">
        <p className="ak-auth-lead">{title}</p>
        <p className="mt-[22px] max-w-[46ch] text-base leading-[22px] text-white/90">{text}</p>
      </div>
      {children}
    </aside>
  );
}

/** A link in a sentence. Without an address it is a button that looks the same. */
export function AuthLink({
  href,
  onClick,
  children,
}: {
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const look = 'font-semibold text-primary underline-offset-2 hover:underline';
  return href ? (
    <Link href={href} className={cx('ak-auth-link', look)}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cx('ak-auth-link text-left text-sm', look)}>
      {children}
    </button>
  );
}

/** The field for a password that is being chosen. The rule under it says when it is met. */
export function NewPasswordInput(props: Omit<ComponentProps<typeof PasswordInput>, 'hint' | 'onChange'>) {
  const [ok, setOk] = useState(false);
  return (
    <PasswordInput
      name="password"
      autoComplete="new-password"
      minLength={10}
      maxLength={72}
      required
      {...props}
      onChange={(e) => setOk(e.target.value.length >= 10)}
      hint={
        <span className={cx('inline-flex items-center gap-1.5', ok && 'font-semibold text-success-deep')}>
          {ok && <Check size={14} strokeWidth={2.5} aria-hidden />}
          At least 10 characters{ok && <span className="sr-only">, done</span>}
        </span>
      }
    />
  );
}

/** Beside the second step: where the code is, with a drawing of an authenticator app that has AccountsKit in its list. */
export function AuthenticatorPanel({ tone }: { tone?: 'brand' | 'staff' }) {
  return (
    <AuthPanel
      {...(tone && { tone })}
      title="The code is on your phone."
      text="Open the authenticator app that you set up for this account, and look for AccountsKit in its list."
    >
      <figure className="ak-auth-art items-end justify-center" aria-hidden>
        <div className="ak-rise w-[min(340px,80%)] rounded-t-[36px] bg-ink p-2.5 pb-0 shadow-modal ring-1 ring-white/25">
          <div className="h-[min(680px,62dvh)] overflow-hidden rounded-t-[27px] bg-canvas px-5 pt-7">
            <p className="text-base font-bold text-ink">Authenticator</p>
            <ul className="mt-5 space-y-3">
              <Other wide />
              <li className="rounded-md border-2 border-primary bg-primary-light px-4 py-3.5">
                <p className="text-sm font-semibold text-ink">AccountsKit</p>
                <p className="mt-1 flex items-center justify-between">
                  <span className="tnum text-[28px] leading-none font-semibold tracking-[0.04em] text-primary-pressed">
                    482 913
                  </span>
                  <svg viewBox="0 0 24 24" className="size-6 -rotate-90 text-primary">
                    <circle
                      cx="12"
                      cy="12"
                      r="9"
                      fill="none"
                      stroke="currentColor"
                      opacity=".2"
                      strokeWidth="3"
                    />
                    <circle
                      cx="12"
                      cy="12"
                      r="9"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeDasharray="38 57"
                    />
                  </svg>
                </p>
                <p className="mt-2.5 text-caption text-body">Example. Yours changes every 30 seconds.</p>
              </li>
              <Other />
              <Other wide />
              <Other />
              <Other wide />
            </ul>
          </div>
        </div>
      </figure>
    </AuthPanel>
  );
}
const Other = ({ wide }: { wide?: boolean }) => (
  <li className="rounded-md border border-hairline px-4 py-4">
    <span className={cx('block h-2 rounded-full bg-hairline', wide ? 'w-24' : 'w-16')} />
    <span className="mt-3 block h-4 w-32 rounded-full bg-hairline-soft" />
  </li>
);
