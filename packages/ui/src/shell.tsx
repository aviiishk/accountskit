'use client';
import { ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, Search, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { cx, Loading, Skeleton } from './basics.tsx';
import type { Command, Find } from './command.tsx';
import { Late } from './late.tsx';
import { Marker, usePlace } from './marker.tsx';
import { NetworkStatus } from './problem.tsx';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}
/** The brand's sign on its own: the left end of the logo, where there is no room for the name. */
export function Mark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} aria-label="AccountsKit home" className="grid size-11 place-items-center rounded-sm">
      <span className="block h-[25px] w-[35px] overflow-hidden">
        <img src="/brand/logo.png" alt="" width={155} height={25} className="max-w-none" />
      </span>
    </Link>
  );
}
export function Logo({ href = '/', suffix, onDark }: { href?: string; suffix?: string; onDark?: boolean }) {
  return (
    <Link
      href={href}
      aria-label={`AccountsKit${suffix ? ' ' + suffix : ''} home`}
      className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-sm max-[359px]:gap-1.5"
    >
      {/* Beside the staff badge there is no room for the full size on the smallest phones. */}
      <img
        src={onDark ? '/brand/logo-on-dark.png' : '/brand/logo.png'}
        alt=""
        width={155}
        height={25}
        className={cx(suffix && 'max-[359px]:h-auto max-[359px]:w-[116px]')}
      />
      {suffix && (
        <span
          className={cx(
            'rounded-[5px] px-1.5 py-0.5 text-caption font-semibold text-white',
            onDark ? 'bg-white/15' : 'bg-surface-dark',
          )}
        >
          {suffix}
        </span>
      )}
    </Link>
  );
}

export interface NavGroup {
  title?: string;
  /** Stands at the bottom of the menu: the person's own pages, apart from the workspace's. */
  own?: boolean;
  items: NavItem[];
}
/** The name of a folded menu item, beside it. One for the whole menu, because the menu itself cuts off what sticks out. */
type Tip = { label: string; top: number; left: number } | null;
const tipOf = (label: string, show: (t: Tip) => void) => ({
  onPointerEnter: (e: { currentTarget: Element }) => {
    const r = e.currentTarget.getBoundingClientRect();
    show({ label, top: r.top + r.height / 2, left: r.right + 10 });
  },
  onPointerLeave: () => show(null),
  onFocus: (e: { currentTarget: Element }) => {
    const r = e.currentTarget.getBoundingClientRect();
    show({ label, top: r.top + r.height / 2, left: r.right + 10 });
  },
  onBlur: () => show(null),
});

function Nav({ groups, folded, tip }: { groups: NavGroup[]; folded: boolean; tip: (t: Tip) => void }) {
  const path = usePathname();
  const place = usePlace();
  return (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-3">
      {groups
        .filter((g) => g.items.length)
        .map(({ title, own, items }, i) => (
          <div key={title ?? i} className={cx(own && 'mt-auto')}>
            {title &&
              (folded ? (
                <div className="mx-2 mb-2.5 border-t border-hairline" aria-hidden />
              ) : (
                <p className="px-3 pb-1.5 text-caption font-semibold text-muted">{title}</p>
              ))}
            <ul className="space-y-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const on = href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={on ? 'page' : undefined}
                      aria-label={folded ? label : undefined}
                      {...(folded && tipOf(label, tip))}
                      className={cx(
                        'relative flex h-11 items-center gap-3 rounded-sm px-3 text-sm transition-colors duration-150 lg:h-9',
                        on
                          ? 'font-semibold text-primary-pressed'
                          : 'text-body hover:bg-surface-sunken hover:text-ink',
                      )}
                    >
                      {on && <Marker place={place} className="rounded-sm bg-primary-light" />}
                      <Icon
                        size={18}
                        strokeWidth={1.75}
                        className={cx('relative shrink-0', !on && 'text-muted')}
                        aria-hidden
                      />
                      <span className={cx('relative truncate', folded && 'sr-only')}>{label}</span>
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

/** Where a page is. The last part is the page itself. */
export function Crumbs({
  items,
}: {
  items: { label: string; href?: string; minor?: boolean; inSide?: boolean }[];
}) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm text-muted">
        {items.map(({ label, href, minor, inSide }, i) => {
          const last = i === items.length - 1;
          return (
            <li
              key={i}
              className={cx(
                'flex min-w-0 items-center gap-1.5',
                // Where room is short, long names of a company give way first; the page's own name goes last.
                !last && (label.length > 10 ? 'shrink-[9]' : 'shrink-0'),
                minor && 'max-xl:hidden',
                // On a small desktop the side menu beside it already says this.
                inSide && 'lg:max-xl:hidden',
              )}
            >
              {last ? (
                <span aria-current="page" className="truncate font-semibold text-ink">
                  {label}
                </span>
              ) : (
                <>
                  {href ? (
                    <Link
                      href={href}
                      className="flex min-h-8 min-w-0 items-center rounded-[4px] hover:text-ink hover:underline"
                    >
                      <span className="truncate">{label}</span>
                    </Link>
                  ) : (
                    <span className="truncate">{label}</span>
                  )}
                  <ChevronRight size={14} className="shrink-0 text-muted-soft" aria-hidden />
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

const FOLDED = 'ak.side';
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
  sideBrand = brand,
  tone,
  context,
  place,
  trail,
  bar,
  groups,
  footer,
  children,
}: {
  brand: ReactNode;
  /** The brand in the menu, if that needs another version of it. */
  sideBrand?: ReactNode;
  /** `staff` turns the menu to ink, so that nobody mistakes the staff app for a customer's. */
  tone?: 'staff';
  /** Above the navigation: what the person is working in. */
  context?: (folded: boolean) => ReactNode;
  /** At the left of the top bar on a wide screen. */
  place: ReactNode;
  /** The same above the page on a small screen, if it is worth the line. */
  trail?: ReactNode;
  /** At the right of the top bar: search, notifications. */
  bar: ReactNode;
  groups: NavGroup[];
  footer: (folded: boolean) => ReactNode;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const main = useArrival(path);
  const [folded, setFolded] = useState(
    () => typeof window !== 'undefined' && localStorage.getItem(FOLDED) === '1',
  );
  const [tip, setTip] = useState<Tip>(null);
  const fold = () => {
    setTip(null);
    setFolded(!folded);
    localStorage.setItem(FOLDED, folded ? '0' : '1');
  };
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
  const side = (small: boolean) => (
    <>
      {context && <div className="px-3 pt-1 pb-1">{context(small)}</div>}
      <Nav groups={groups} folded={small} tip={setTip} />
      <div className="border-t border-hairline p-3">{footer(small)}</div>
    </>
  );
  return (
    <div className="ak-shell min-h-dvh bg-surface" data-folded={folded || undefined}>
      <a
        href="#main"
        className="sr-only z-50 rounded-sm bg-canvas px-4 py-3 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <aside
        data-tone={tone}
        className="ak-side fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-hairline bg-canvas text-body lg:flex"
      >
        <div className={cx('flex h-(--bar) shrink-0 items-center', folded ? 'justify-center' : 'px-5')}>
          {folded ? <Mark /> : sideBrand}
        </div>
        {side(folded)}
      </aside>
      {tip && (
        <span
          aria-hidden
          style={{ top: tip.top, left: tip.left }}
          className="ak-fade pointer-events-none fixed z-50 hidden -translate-y-1/2 rounded-[6px] bg-ink px-2.5 py-1.5 text-caption font-semibold whitespace-nowrap text-white lg:block"
        >
          {tip.label}
        </span>
      )}
      <header className="sticky top-0 z-30 flex h-(--bar) items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 md:px-6 lg:pl-3">
        <div className="lg:hidden">{brand}</div>
        <div className="hidden min-w-0 flex-1 items-center gap-2 text-sm text-muted lg:flex">
          <button
            type="button"
            aria-label={folded ? 'Expand menu' : 'Collapse menu'}
            title={folded ? 'Expand menu' : 'Collapse menu'}
            onClick={fold}
            className={cx(ICON_BUTTON, 'size-9!')}
          >
            {folded ? (
              <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden />
            ) : (
              <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden />
            )}
          </button>
          {place}
        </div>
        <div className="flex shrink-0 items-center gap-1">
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
        data-tone={tone}
        className="ak-drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-canvas text-body lg:hidden"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between p-3 pl-5">
            {sideBrand}
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => drawer.current?.close()}
              className={ICON_BUTTON}
            >
              <X size={22} aria-hidden />
            </button>
          </div>
          {side(false)}
        </div>
      </dialog>
      <main
        id="main"
        ref={main}
        className="ak-main mx-auto w-full max-w-[1680px] px-4 pt-5 pb-10 md:px-6 lg:px-8 lg:pt-6"
      >
        {trail && <div className="ak-trail mb-3 lg:hidden">{trail}</div>}
        {children}
      </main>
      <NetworkStatus />
    </div>
  );
}
export const ICON_BUTTON =
  'relative grid size-11 shrink-0 place-items-center rounded-sm text-body transition-colors duration-150 hover:bg-surface-sunken hover:text-ink';

/** The frame while the first request is on its way, so that nothing jumps when it arrives. */
export function ShellWaiting({ tone }: { tone?: 'staff' }) {
  return (
    <div className="ak-shell min-h-dvh bg-surface">
      <div
        data-tone={tone}
        className="ak-side fixed inset-y-0 left-0 hidden space-y-3 overflow-hidden border-r border-hairline bg-canvas px-4  py-4 lg:block"
      >
        <img
          src={tone ? '/brand/logo-on-dark.png' : '/brand/logo.png'}
          alt=""
          width={155}
          height={25}
          className="max-w-none"
        />
        <Skeleton className="mt-6! h-22" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
      <div className="flex h-(--bar) items-center border-b border-hairline bg-canvas px-4">
        <img src="/brand/logo.png" alt="" width={155} height={25} className="lg:hidden" />
      </div>
      <div className="mx-auto max-w-[1680px] px-4 py-6 md:px-6 lg:px-8">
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
  find,
  onUse,
}: {
  groups: { title: string; items: Command[] }[];
  /** Lists that can be searched for what was typed. */
  find?: Find[];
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
      // The first half of the shortcut fetches the code, so that what is typed right after it is not lost.
      if (e.key === 'Control' || e.key === 'Meta') void loadPalette().catch(() => {});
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
        className="flex size-11 items-center justify-center gap-2.5 rounded-sm text-sm text-muted transition-colors duration-150 hover:bg-surface-sunken md:h-9 md:w-60 md:justify-start md:border md:border-hairline md:bg-surface md:px-3 md:hover:border-muted-soft md:hover:bg-canvas"
      >
        <Search size={17} className="max-md:size-5 max-md:text-body" aria-hidden />
        <span className="flex-1 truncate text-left max-md:sr-only">Search or jump to</span>
        <kbd className="rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 font-sans text-caption max-md:hidden">
          Ctrl K
        </kbd>
      </button>
      {used && (
        <Late failed={null}>
          <Suspense>
            <CommandPalette open={open} onClose={() => setOpen(false)} groups={groups} find={find} />
          </Suspense>
        </Late>
      )}
    </>
  );
}
