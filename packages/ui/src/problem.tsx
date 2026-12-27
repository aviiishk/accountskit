'use client';
import { ArrowRight, Copy, LogIn, TriangleAlert, Unplug, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ButtonLink, cx } from './basics.tsx';
import { Button } from './button.tsx';
import { explain, FAILURES, type Failure } from './failures.ts';

/** A reference that support can look up. Pressing it copies it; without permission to copy it is still readable. */
export function RequestId({ id }: { id: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard?.writeText(id).then(
          () => setDone(true),
          () => {},
        )
      }
      className="inline-flex max-w-full items-start gap-1.5 rounded-[4px] text-left font-mono text-caption break-all hover:text-ink hover:underline"
    >
      {id}
      <Copy size={13} className="mt-px shrink-0" aria-hidden />
      <span className="sr-only" role="status">
        {done ? 'Copied' : 'Copy the request ID'}
      </span>
    </button>
  );
}

/**
 * A part of a page that did not load. It stands where the content would have been, says why, and offers the way on that
 * fits: asking again, or leaving. A thing that is missing and a thing that is somebody else's get the same words.
 */
export function ProblemNote({
  error,
  retry,
  back,
}: {
  error: Failure;
  retry?: () => unknown;
  /** Where to go when asking again cannot help. */
  back?: { href: string; label: string } | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const { title, text, again } = explain(error);
  const Icon: LucideIcon = error.status === 0 ? Unplug : TriangleAlert;
  return (
    <div
      role="alert"
      className="flex gap-4 rounded-md border border-hairline border-l-4 border-l-destructive-pressed bg-canvas px-4 py-4 shadow-card md:px-5"
    >
      <Icon size={20} className="mt-0.5 shrink-0 text-destructive-pressed" aria-hidden />
      <div className="min-w-0">
        <h2 className="text-[15px] leading-6 font-semibold">{title}</h2>
        <p className="mt-0.5 max-w-2xl text-sm text-pretty">{text}</p>
        {error.requestId && (
          <p className="mt-2 text-caption text-muted">
            Request ID: <RequestId id={error.requestId} />
          </p>
        )}
        {((again && retry) || back) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {again && retry && (
              <Button
                size="sm"
                variant="secondary"
                busy={busy}
                onClick={async () => {
                  setBusy(true);
                  await Promise.resolve(retry()).catch(() => {});
                  setBusy(false);
                }}
              >
                Try again
              </Button>
            )}
            {back && (
              <ButtonLink href={back.href} size="sm" variant={again && retry ? 'tertiary' : 'secondary'}>
                {back.label}
              </ButtonLink>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const TIME = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
/** What to quote when asking for help, laid out like a slip that did not balance. */
function Slip({ status, requestId }: { status: number; requestId?: string | undefined }) {
  const path = usePathname();
  const [now, setNow] = useState('');
  useEffect(() => {
    // Only the browser knows the reader's time, and the server must not guess it.
    setNow(TIME.format(new Date()));
  }, []);
  const rows: [string, ReactNode][] = [
    [
      'Page',
      <span key="p" className="break-all">
        {path}
      </span>,
    ],
    ['Time', now || '…'],
    ...(requestId ? [['Request ID', <RequestId key="r" id={requestId} />] as [string, ReactNode]] : []),
  ];
  return (
    <dl className="tnum rounded-md border border-hairline bg-canvas px-5 py-3 text-sm shadow-card md:px-6">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-6 border-b border-hairline-soft py-3">
          <dt className="shrink-0 text-muted">{k}</dt>
          <dd className="min-w-0 text-right text-ink">{v}</dd>
        </div>
      ))}
      <div className="flex items-center justify-between gap-6 pt-3.5 pb-2 text-base font-bold text-ink">
        <dt>Error</dt>
        <dd className="ak-total py-1">{status}</dd>
      </div>
    </dl>
  );
}
/** A whole page that cannot be shown: what happened, the way on, other places to go, and what to quote. */
export function ProblemPage({
  status,
  title,
  children,
  actions,
  links = [],
  requestId,
  bare = false,
}: {
  status: number;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  links?: [href: string, label: string][];
  requestId?: string | undefined;
  /** Without a menu around it: the page itself carries the ruled paper. */
  bare?: boolean;
}) {
  const words = FAILURES[status] ?? FAILURES[500]!;
  return (
    <section
      className={cx(
        'mx-auto grid w-full max-w-5xl items-center gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]',
        bare ? 'px-5 py-12' : 'py-4 md:py-12',
      )}
    >
      <div>
        <h1 className="text-xl font-bold tracking-tight text-balance md:text-metric">
          {title ?? words.title}
        </h1>
        <div className="mt-3 max-w-xl text-base text-pretty">{children ?? words.text}</div>
        {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
        {links.length > 0 && (
          <nav aria-label="Other places to go" className="mt-8 border-t border-hairline pt-4">
            <ul className="grid gap-x-8 sm:grid-cols-2">
              {links.map(([href, label]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="group flex min-h-11 items-center justify-between gap-3 border-b border-hairline-soft text-sm font-semibold text-ink hover:text-primary"
                  >
                    {label}
                    <ArrowRight
                      size={16}
                      className="shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-1 group-hover:text-primary"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
      <Slip status={status} requestId={requestId} />
    </section>
  );
}
/** No page has this address. */
export function NotFoundPage({
  home,
  links,
  bare,
}: {
  home: { href: string; label: string };
  links?: [href: string, label: string][];
  bare?: boolean;
}) {
  return (
    <ProblemPage
      status={404}
      title="No page has this address"
      {...(links && { links })}
      {...(bare && { bare })}
      actions={
        <>
          <ButtonLink href={home.href}>{home.label}</ButtonLink>
          <Button variant="secondary" onClick={() => history.back()}>
            Go back
          </Button>
        </>
      }
    >
      It may be mistyped, or the page has moved. Nothing was changed or lost.
    </ProblemPage>
  );
}
/** After a new version was published, a page from before cannot fetch its parts any more. */
const outdated = (e: Error) =>
  e.name === 'ChunkLoadError' || /loading (css )?chunk|dynamically imported module/i.test(e.message);
/**
 * A page that broke while it was being drawn. The person sees no technical text; the browser's console has it, and
 * `digest` is the reference under which the server wrote it to its own log.
 */
export function BrokenPage({
  error,
  reset,
  home,
  bare,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  home: { href: string; label: string };
  bare?: boolean;
}) {
  useEffect(() => console.error(error), [error]);
  const old = outdated(error);
  return (
    <ProblemPage
      status={500}
      requestId={error.digest}
      {...(bare && { bare })}
      title={old ? 'This page is out of date' : 'This page could not be shown'}
      actions={
        <>
          <Button onClick={old ? () => window.location.reload() : reset}>
            {old ? 'Load the page again' : 'Try again'}
          </Button>
          <ButtonLink href={home.href} variant="secondary">
            {home.label}
          </ButtonLink>
        </>
      }
    >
      {old
        ? 'A new version of AccountsKit was published while it was open. Load the page again to continue.'
        : 'Something in it failed. What was saved before is not affected. If you were typing, those last entries may have to be typed again.'}
    </ProblemPage>
  );
}
/** The service as a whole does not answer, or is being worked on. */
export function UnavailablePage({
  brand,
  status,
  retry,
  second,
  requestId,
}: {
  brand: ReactNode;
  status: number;
  retry: () => unknown;
  second?: ReactNode;
  requestId?: string | undefined;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <main className="min-h-dvh bg-surface" role="alert">
      <header className="px-5 py-3 sm:px-8 sm:py-5">{brand}</header>
      <ProblemPage
        status={status}
        requestId={requestId}
        bare
        actions={
          <>
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await Promise.resolve(retry()).catch(() => {});
                setBusy(false);
              }}
            >
              Try again
            </Button>
            {second}
          </>
        }
      />
    </main>
  );
}

/** What `@accountskit/auth` says about each answer from the server. */
export const NET_EVENT = 'ak:net';
type Net = 'ok' | 'lost' | 'ended';
type State = null | 'offline' | 'lost' | 'given-up' | 'back' | 'ended';
const WAITS = [4, 8, 15, 30, 60];
/**
 * The state of the connection, for as long as it matters. It asks only whether the service answers; it never repeats
 * something the person was sending, because that may have gone through.
 */
export function NetworkStatus() {
  const [state, setState] = useState<State>(null);
  const [turn, setTurn] = useState(0);
  /** An open question makes the rest of the page unreachable, so the message then stands inside of it. */
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    if (!state) return;
    const find = () => setHost([...document.querySelectorAll('dialog[open]')].at(-1) ?? null);
    const first = setTimeout(find);
    document.addEventListener('close', find, true);
    return () => {
      clearTimeout(first);
      document.removeEventListener('close', find, true);
    };
  }, [state]);
  useEffect(() => {
    const stop = new AbortController();
    const on = (type: string, fn: (e: Event) => void) =>
      window.addEventListener(type, fn, { signal: stop.signal });
    on('offline', () => setState('offline'));
    on('online', () => {
      setTurn(0);
      setState((s) => (s === 'offline' ? 'lost' : s));
    });
    on(NET_EVENT, (e) => {
      const now = (e as CustomEvent<Net>).detail;
      setState((s) => {
        if (now === 'ended') return 'ended';
        if (now === 'lost') return navigator.onLine ? (s === 'given-up' ? s : 'lost') : 'offline';
        return s === 'lost' || s === 'given-up' || s === 'offline' ? 'back' : s === 'ended' ? null : s;
      });
    });
    return () => stop.abort();
  }, []);
  useEffect(() => {
    if (state === 'back') {
      const t = setTimeout(() => setState(null), 4000);
      return () => clearTimeout(t);
    }
    if (state !== 'lost') return;
    const t = setTimeout(
      async () => {
        const ok = await fetch('/api/v1/health/live', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        }).then(
          (r) => r.status < 500,
          () => false,
        );
        if (ok) {
          setTurn(0);
          setState('back');
        } else if (turn + 1 < WAITS.length) setTurn(turn + 1);
        else setState('given-up');
      },
      turn === 0 ? 800 : WAITS[turn]! * 1000,
    );
    return () => clearTimeout(t);
  }, [state, turn]);
  const signIn = () => {
    const here = window.location.pathname + window.location.search;
    return `/sign-in?${new URLSearchParams({ next: here, why: 'ended' })}`;
  };
  const say: Record<Exclude<State, null>, [string, string]> = {
    offline: [
      'You are offline',
      'What you typed stays on this page. Saving and loading wait for the connection.',
    ],
    lost: ['Connecting again', 'AccountsKit did not answer. What you typed stays on this page.'],
    'given-up': ['Still no answer', 'AccountsKit cannot be reached. What you typed stays on this page.'],
    back: ['Connected again', 'If you were saving something, send it once more.'],
    ended: [
      'You are signed out',
      'What you typed is still here. Sign in in a new tab, then come back and continue.',
    ],
  };
  const bar = (
    <div
      role="status"
      className={cx(
        'pointer-events-none z-40 flex justify-center',
        // Inside a dialog it takes room of its own, so that it never lies over the buttons for good.
        host?.isConnected ? 'sticky bottom-3 mx-3 mb-3' : 'fixed inset-x-3 bottom-3 md:bottom-5',
      )}
    >
      {state && (
        <div
          key={state === 'given-up' ? 'lost' : state}
          className="ak-pop pointer-events-auto flex w-full max-w-xl flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-surface-dark px-4 py-3 text-sm text-muted-soft shadow-modal"
        >
          <span
            aria-hidden
            className={cx(
              'size-2.5 shrink-0 rounded-full',
              state === 'back' ? 'bg-success' : 'bg-warning',
              state === 'lost' && 'ak-pulse',
            )}
          />
          <p className="min-w-0 flex-1 basis-56">
            <b className="block font-semibold text-white">{say[state][0]}</b>
            {say[state][1]}
          </p>
          {state === 'given-up' && (
            <button
              type="button"
              onClick={() => {
                setTurn(0);
                setState('lost');
              }}
              className={ON_DARK}
            >
              Check now
            </button>
          )}
          {state === 'ended' && (
            <a href={signIn()} target="_blank" rel="noreferrer" className={ON_DARK}>
              <LogIn size={16} aria-hidden /> Sign in
            </a>
          )}
        </div>
      )}
    </div>
  );
  return host?.isConnected ? createPortal(bar, host) : bar;
}
const ON_DARK =
  'inline-flex h-(--control-sm) items-center gap-2 rounded-sm bg-white px-3.5 text-[13px] font-semibold text-[#0f172a] outline-offset-2 hover:bg-hairline focus-visible:outline-white';
