'use client';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { buttonClass, cx, Logo } from '@accountskit/ui';

const LINKS = [
  ['/tools', 'Tools'],
  ['/features', 'Features'],
  ['/pricing', 'Pricing'],
  ['/help', 'Help'],
] as const;
export function Header({ app }: { app: string }) {
  const path = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => menu.current?.close(), [path]);
  const current = (href: string) => (path === href || path.startsWith(href + '/') ? 'page' : undefined);
  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] w-full max-w-6xl items-center justify-between gap-6 px-5 md:px-8">
        <Logo />
        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">
          {LINKS.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={current(href)}
              className={cx(
                'inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-surface-sunken',
                current(href) ? 'text-primary' : 'text-ink',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-1 md:flex">
          <a href={`${app}/sign-in`} className={buttonClass('tertiary', 'sm', 'h-11!')}>
            Sign in
          </a>
          <a href={`${app}/sign-up`} className={buttonClass('primary', 'sm', 'h-11!')}>
            Create a workspace
          </a>
        </div>
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => menu.current?.showModal()}
          className="grid size-11 place-items-center rounded-full hover:bg-surface-sunken md:hidden"
        >
          <Menu size={22} aria-hidden />
        </button>
      </div>
      <dialog
        ref={menu}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-canvas md:hidden"
      >
        <div className="flex h-[68px] items-center justify-between px-5">
          <Logo />
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => menu.current?.close()}
            className="grid size-11 place-items-center rounded-full hover:bg-surface-sunken"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        <nav aria-label="Menu" className="px-5 pt-4">
          <ul>
            {LINKS.map(([href, label]) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current(href)}
                  className="flex min-h-14 items-center border-b border-hairline text-lg font-semibold text-ink"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-3 px-5 pt-8">
          <a href={`${app}/sign-up`} className={buttonClass('primary')}>
            Create a workspace
          </a>
          <a href={`${app}/sign-in`} className={buttonClass('secondary')}>
            Sign in
          </a>
        </div>
      </dialog>
    </header>
  );
}
