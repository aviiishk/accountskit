'use client';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { cx } from './basics.tsx';
import { Logo } from './shell.tsx';

/**
 * This file is loaded with every page of the apps, because each of them may have to say that an account is refused. What
 * only the sign-in pages need is in `@accountskit/ui/auth`.
 *
 * The frame of every page that somebody sees before they are in: signing in, links from an email, a refused account.
 * With a `panel` the form stands beside it on a wide screen. Without one, and on every narrower screen, it is one card
 * on ruled paper. On a phone the card is the whole page.
 */
export function AuthLayout({
  suffix,
  panel,
  footer,
  children,
}: {
  suffix?: string;
  panel?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={cx('ak-auth', !!panel && 'ak-auth-split')} data-tone={suffix ? 'staff' : 'brand'}>
      <div className="ak-auth-page">
        <header className="px-5 py-3 sm:px-8 sm:py-5">
          <Logo href="/sign-in" {...(suffix && { suffix })} />
        </header>
        <main className="ak-auth-main">
          <div className="ak-auth-card ak-rise">
            <div className="ak-auth-body">{children}</div>
            {footer && <div className="ak-auth-foot">{footer}</div>}
          </div>
        </main>
      </div>
      {panel}
    </div>
  );
}

const TILE = {
  info: 'bg-primary-light text-primary',
  success: 'bg-success-pale text-success-deep',
  danger: 'bg-destructive-pale text-[#b91c1c]',
};
/**
 * The page's heading, which also names the browser tab. A heading that replaces a form takes the focus (`arrives`), so
 * that a screen reader says what happened and the Tab key goes on from there.
 */
export function AuthHeader({
  title,
  icon: Icon,
  tone = 'info',
  arrives = false,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  tone?: keyof typeof TILE;
  arrives?: boolean;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} · ${document.title.split(' · ').at(-1)}`;
    if (arrives) heading.current?.focus();
  }, [title, arrives]);
  return (
    <div>
      {Icon && (
        <span className={cx('mb-5 grid size-11 place-items-center rounded-md', TILE[tone])}>
          <Icon size={22} strokeWidth={1.75} aria-hidden />
        </span>
      )}
      <h1
        ref={heading}
        tabIndex={arrives ? -1 : undefined}
        className="text-xl font-bold tracking-tight text-balance outline-none"
      >
        {title}
      </h1>
      {children && <div className="mt-2 text-base text-pretty text-muted">{children}</div>}
    </div>
  );
}
