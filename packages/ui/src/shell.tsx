'use client';
import { Menu, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { cx } from './basics.tsx';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}
export function Logo({ href = '/', suffix }: { href?: string; suffix?: string }) {
  return (
    <Link
      href={href}
      aria-label={`AccountsKit${suffix ? ' ' + suffix : ''} home`}
      className="inline-flex min-h-11 items-center gap-2.5 rounded-sm"
    >
      <img src="/brand/logo.png" alt="" width={155} height={25} />
      {suffix && (
        <span className="rounded-full bg-ink px-2 py-0.5 text-caption font-bold text-white">{suffix}</span>
      )}
    </Link>
  );
}

function Nav({ groups }: { groups: NavItem[][] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
      {groups
        .filter((g) => g.length)
        .map((items, i) => (
          <ul key={i} className={cx('space-y-0.5', i > 0 && 'border-t border-hairline-soft pt-4')}>
            {items.map(({ href, label, icon: Icon, badge }) => {
              const on = href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={on ? 'page' : undefined}
                    className={cx(
                      'flex h-11 items-center gap-3 rounded-sm px-3 text-sm transition-colors duration-150',
                      on
                        ? 'bg-primary-light font-semibold text-primary-pressed'
                        : 'text-body hover:bg-surface-sunken',
                    )}
                  >
                    <Icon
                      size={19}
                      strokeWidth={1.75}
                      className={cx('transition-transform duration-200 ease-ak', on && 'scale-110')}
                      aria-hidden
                    />
                    <span className="flex-1">{label}</span>
                    {badge ? (
                      <span className="tnum rounded-full bg-primary px-2 py-0.5 text-caption font-bold text-white">
                        {badge > 99 ? '99+' : badge}
                        <span className="sr-only"> unread</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        ))}
    </nav>
  );
}

/** The frame that the customer app and the admin app share. */
export function Shell({
  brand,
  context,
  groups,
  footer,
  banner,
  children,
}: {
  brand: ReactNode;
  context?: ReactNode;
  groups: NavItem[][];
  footer: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  useEffect(() => drawer.current?.close(), [path]);
  const side = (
    <>
      {context && <div className="px-3 pb-2">{context}</div>}
      <Nav groups={groups} />
      <div className="border-t border-hairline p-3">{footer}</div>
    </>
  );
  return (
    <div className="min-h-dvh bg-surface lg:pl-64">
      <a
        href="#main"
        className="sr-only z-50 rounded-sm bg-canvas px-4 py-3 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-hairline bg-canvas lg:flex">
        <div className="px-5 pt-4 pb-3">{brand}</div>
        {side}
      </aside>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline bg-canvas px-4 lg:hidden">
        {brand}
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => drawer.current?.showModal()}
          className="grid size-11 place-items-center rounded-full hover:bg-surface-sunken"
        >
          <Menu size={22} aria-hidden />
        </button>
      </header>
      <dialog
        ref={drawer}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-canvas lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between p-4">
            {brand}
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => drawer.current?.close()}
              className="grid size-11 place-items-center rounded-full hover:bg-surface-sunken"
            >
              <X size={22} aria-hidden />
            </button>
          </div>
          {side}
        </div>
      </dialog>
      {banner}
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
        {children}
      </main>
    </div>
  );
}
