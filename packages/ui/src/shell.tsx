'use client';
import { Menu, Search, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { cx, Loading, Skeleton } from './basics.tsx';
import type { Command } from './command.tsx';
import { Late } from './late.tsx';
import { Marker, usePlace } from './marker.tsx';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}
export function Logo({ href = '/', suffix }: { href?: string; suffix?: string }) {
  return (
    <Link
      href={href}
      aria-label={`AccountsKit${suffix ? ' ' + suffix : ''} home`}
      className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-sm max-[359px]:gap-1.5"
    >
      {/* Beside the staff badge there is no room for the full size on the smallest phones. */}
      <img
        src="/brand/logo.png"
        alt=""
        width={155}
        height={25}
        className={cx(suffix && 'max-[359px]:h-auto max-[359px]:w-[116px]')}
      />
      {suffix && (
        <span className="rounded-full bg-ink px-2 py-0.5 text-caption font-bold text-white">{suffix}</span>
      )}
    </Link>
  );
}

export interface NavGroup {
  title?: string;
  items: NavItem[];
}
function Nav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const place = usePlace();
  return (
    <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
      {groups
        .filter((g) => g.items.length)
        .map(({ title, items }, i) => (
          <div key={title ?? i}>
            {title && <p className="px-3 pb-1.5 text-caption font-bold text-muted">{title}</p>}
            <ul className="space-y-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const on = href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={on ? 'page' : undefined}
                      className={cx(
                        'relative flex h-11 items-center gap-3 rounded-sm px-3 text-sm transition-colors duration-150 lg:h-10',
                        on ? 'font-semibold text-primary-pressed' : 'text-body hover:bg-surface-sunken',
                      )}
                    >
                      {on && <Marker place={place} className="rounded-sm bg-primary-light" />}
                      <Icon size={18} strokeWidth={1.75} className="relative" aria-hidden />
                      <span className="relative">{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </nav>
  );
}

/** Fades new content in when the address changes. Nothing waits for it, and nothing is mounted again. */
function useArrival(path: string) {
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    main.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }, [path]);
  return main;
}

/** The frame that the customer app and the admin app share. */
export function Shell({
  brand,
  context,
  place,
  bar,
  groups,
  footer,
  children,
}: {
  brand: ReactNode;
  /** Above the navigation: what the person is working in. */
  context?: ReactNode;
  /** At the left of the top bar on a wide screen. */
  place: ReactNode;
  /** At the right of the top bar: search, notifications. */
  bar: ReactNode;
  groups: NavGroup[];
  footer: ReactNode;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const main = useArrival(path);
  useEffect(() => drawer.current?.close(), [path]);
  // A file dropped beside the place meant for it would otherwise open in this tab, and the work here would be gone.
  useEffect(() => {
    const keep = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', keep);
    window.addEventListener('drop', keep);
    return () => {
      window.removeEventListener('dragover', keep);
      window.removeEventListener('drop', keep);
    };
  }, []);
  const side = (
    <>
      {context && <div className="px-3 pt-1 pb-1">{context}</div>}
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
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-hairline bg-canvas lg:flex lg:in-data-wide:hidden">
        <div className="flex h-16 items-center px-5">{brand}</div>
        {side}
      </aside>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 md:px-8">
        <div className="lg:hidden">{brand}</div>
        <div className="hidden min-w-0 text-sm text-muted lg:block">{place}</div>
        <div className="flex items-center gap-1">
          {bar}
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => drawer.current?.showModal()}
            className={cx(ICON_BUTTON, 'lg:hidden')}
          >
            <Menu size={22} aria-hidden />
          </button>
        </div>
      </header>
      <dialog
        ref={drawer}
        aria-label="Menu"
        className="ak-drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-canvas lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between p-4">
            {brand}
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => drawer.current?.close()}
              className={ICON_BUTTON}
            >
              <X size={22} aria-hidden />
            </button>
          </div>
          {side}
        </div>
      </dialog>
      <main id="main" ref={main} className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-8 md:py-8">
        {children}
      </main>
    </div>
  );
}
export const ICON_BUTTON =
  'relative grid size-11 shrink-0 place-items-center rounded-full text-body transition-colors duration-150 hover:bg-surface-sunken hover:text-ink';

/** The frame while the first request is on its way, so that nothing jumps when it arrives. */
export function ShellWaiting() {
  return (
    <div className="min-h-dvh bg-surface lg:pl-64">
      <div className="fixed inset-y-0 left-0 hidden w-64 space-y-3 border-r border-hairline bg-canvas px-5 py-5 lg:block">
        <img src="/brand/logo.png" alt="" width={155} height={25} />
        <Skeleton className="mt-6! h-24" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
      <div className="flex h-16 items-center border-b border-hairline bg-canvas px-4">
        <img src="/brand/logo.png" alt="" width={155} height={25} className="lg:hidden" />
      </div>
      <div className="mx-auto max-w-[1280px] px-4 py-8 md:px-8">
        <Loading rows={4} />
      </div>
    </div>
  );
}

const loadPalette = () => import('./command.tsx');
const CommandPalette = lazy(loadPalette);
/** The search button of the top bar. Ctrl K or Command K opens it from anywhere on the page. */
export function CommandButton({
  groups,
  onUse,
}: {
  groups: { title: string; items: Command[] }[];
  /** Called when it is opened, for commands that have to be fetched. */
  onUse?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // its code loads on first use, and stays for the closing motion
  const show = () => {
    setUsed(true);
    setOpen(true);
  };
  useEffect(() => {
    if (used) onUse?.();
  }, [used, onUse]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      setUsed(true);
      setOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={show}
        onPointerEnter={() => void loadPalette().catch(() => {})}
        aria-keyshortcuts="Control+K Meta+K"
        className="flex size-11 items-center justify-center gap-2.5 rounded-full text-sm text-muted transition-colors duration-150 hover:bg-surface-sunken md:h-10 md:w-64 md:justify-start md:border md:border-hairline md:bg-surface md:px-4"
      >
        <Search size={17} className="max-md:size-5 max-md:text-body" aria-hidden />
        <span className="flex-1 text-left max-md:sr-only">Search or jump to</span>
        <kbd className="rounded-[6px] border border-hairline bg-canvas px-1.5 py-0.5 font-sans text-caption max-md:hidden">
          Ctrl K
        </kbd>
      </button>
      {used && (
        <Late failed={null}>
          <Suspense>
            <CommandPalette open={open} onClose={() => setOpen(false)} groups={groups} />
          </Suspense>
        </Late>
      )}
    </>
  );
}
