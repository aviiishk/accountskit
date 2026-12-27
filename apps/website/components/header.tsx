'use client';
import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { buttonClass, cx, Logo } from '@accountskit/ui';

const LINKS = [
  ['/features', 'The workspace'],
  ['/security', 'Security'],
  ['/pricing', 'Pricing'],
  ['/help', 'Help'],
] as const;
export type MenuGroup = { title: string; tools: { slug: string; no: string; name: string; line: string }[] };

export function Header({ app, groups }: { app: string; groups: MenuGroup[] }) {
  const path = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    menu.current?.close();
    if (tools.current?.matches(':popover-open')) tools.current.hidePopover();
  }, [path]);
  const current = (href: string) => (path === href || path.startsWith(href + '/') ? 'page' : undefined);
  const item =
    'inline-flex h-11 items-center gap-1 rounded-sm px-3.5 text-[15px] font-semibold transition-colors hover:bg-surface-sunken';
  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas">
      <div className="mx-auto flex h-[68px] w-full max-w-[1360px] items-center justify-between gap-6 px-5 md:px-10">
        <Logo />
        <nav aria-label="Main" className="hidden flex-1 items-center gap-0.5 lg:flex">
          <button
            type="button"
            popoverTarget="tools-menu"
            className={cx(item, 'group', current('/tools') ? 'text-primary' : 'text-ink')}
          >
            Tools
            <ChevronDown size={16} aria-hidden />
          </button>
          <div
            ref={tools}
            id="tools-menu"
            popover="auto"
            className="site-menu inset-x-0! top-[68px]! m-0 max-h-[calc(100dvh-68px)] w-full max-w-none overflow-y-auto border-b border-hairline bg-canvas shadow-pop"
          >
            <div className="mx-auto max-w-[1360px] px-10 pt-7 pb-5">
              <div className="grid grid-cols-4 gap-x-8">
                {groups.map((g) => (
                  <div key={g.title}>
                    <p className="border-b border-ink pb-2 text-sm font-bold text-ink">{g.title}</p>
                    <ul>
                      {g.tools.map((t) => (
                        <li key={t.slug} className="border-b border-hairline">
                          <Link
                            href={`/tools/${t.slug}`}
                            aria-current={current(`/tools/${t.slug}`)}
                            className="group block py-3"
                          >
                            <b className="block font-semibold text-ink group-hover:text-primary">{t.name}</b>
                            <span className="mt-0.5 block text-sm">{t.line}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <Link
                href="/tools"
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary hover:underline"
              >
                Compare all ten <ArrowRight size={17} aria-hidden />
              </Link>
            </div>
          </div>
          {LINKS.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={current(href)}
              className={cx(item, current(href) ? 'text-primary' : 'text-ink')}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <a href={`${app}/sign-in`} className={cx(item, 'text-ink')}>
            Sign in
          </a>
          <a href={`${app}/sign-up`} className={buttonClass('primary', 'sm', 'h-11! text-[15px]!')}>
            Create a workspace
          </a>
        </div>
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => menu.current?.showModal()}
          className="grid size-11 place-items-center rounded-sm hover:bg-surface-sunken lg:hidden"
        >
          <Menu size={22} aria-hidden />
        </button>
      </div>
      <dialog
        ref={menu}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-canvas lg:hidden"
      >
        <div className="sticky top-0 flex h-[68px] items-center justify-between border-b border-hairline bg-canvas px-5 md:px-10">
          <Logo />
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => menu.current?.close()}
            className="grid size-11 place-items-center rounded-sm hover:bg-surface-sunken"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 px-5 pt-5 md:px-10">
          <a href={`${app}/sign-up`} className={buttonClass('primary', 'md', 'px-3!')}>
            Create workspace
          </a>
          <a href={`${app}/sign-in`} className={buttonClass('secondary', 'md', 'px-3!')}>
            Sign in
          </a>
        </div>
        <nav aria-label="Menu" className="px-5 pt-4 pb-10 md:px-10">
          <ul>
            {[['/tools', 'All tools'] as const, ...LINKS].map(([href, label]) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current(href)}
                  className="flex min-h-13 items-center border-b border-hairline text-lg font-semibold text-ink"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-7 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {groups.map((g) => (
              <div key={g.title}>
                <p className="text-sm font-bold text-ink">{g.title}</p>
                <ul className="mt-1">
                  {g.tools.map((t) => (
                    <li key={t.slug}>
                      <Link href={`/tools/${t.slug}`} className="flex min-h-11 items-center">
                        {t.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </nav>
      </dialog>
    </header>
  );
}
