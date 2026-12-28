'use client';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Loading } from './basics.tsx';
import { Button } from './button.tsx';
import type { Failure } from './failures.ts';
import { ProblemNote } from './problem.tsx';

const DATE = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const DAY = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const TIME = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short' });
const DATE_ONLY = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
/** The day, where the time of day would only be noise. */
export const onDay = (iso: string) => DATE_ONLY.format(new Date(iso));
export const when = (iso: string) => DATE.format(new Date(iso));
export const timeOf = (iso: string) => TIME.format(new Date(iso));
export const longDay = (iso: string) => DAY.format(new Date(iso));
export const size = (b: number) =>
  b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

/** The grey lines, and a word after some seconds. A request ends by itself, so this never stands for ever. */
function Waiting({ children = <Loading /> }: { children?: ReactNode }) {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLong(true), 8000);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      {children}
      {long && (
        <p role="status" className="ak-fade mt-4 text-sm text-muted">
          This takes longer than usual. Your connection may be slow. If no answer comes, this page says so.
        </p>
      )}
    </>
  );
}
/** The loading, error and loaded states of one request. */
export function Loaded<T>({
  data,
  error,
  retry,
  back,
  loading,
  children,
}: {
  data: T | undefined;
  error: Failure | undefined;
  retry: () => unknown;
  /** Where to go if this one thing is missing or not allowed. */
  back?: { href: string; label: string };
  /** What to show meanwhile, if grey lines do not look like what will come. */
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (data !== undefined) return children(data);
  if (error) return <ProblemNote error={error} retry={retry} back={back} />;
  return <Waiting>{loading}</Waiting>;
}
export function More({ more, busy }: { more: (() => unknown) | null; busy: boolean }) {
  return (
    more && (
      <div className="mt-4 text-center">
        <Button size="sm" variant="secondary" busy={busy} onClick={() => void more()}>
          Load more
        </Button>
      </div>
    )
  );
}

/** What happened, newest first, under the day it happened on. */
export function Timeline({
  items,
}: {
  items: { key: string; at: string; icon: LucideIcon; title: ReactNode; detail?: ReactNode }[];
}) {
  const [now] = useState(() => Date.now());
  const day = (at: number) => new Date(at).toDateString();
  const name = (at: number) =>
    day(at) === day(now) ? 'Today' : day(at) === day(now - 86_400_000) ? 'Yesterday' : DAY.format(at);
  const days = Object.entries(Object.groupBy(items, (i) => name(Date.parse(i.at))));
  return (
    <div className="space-y-5">
      {days.map(([title, list]) => (
        <section key={title}>
          <h3 className="mb-2.5 text-caption font-bold text-muted">{title}</h3>
          <ol>
            {list!.map(({ key, at, icon: Icon, title, detail }, i) => (
              <li key={key} className="relative flex gap-3 pb-4 last:pb-0">
                {i < list!.length - 1 && (
                  <span className="absolute top-8 bottom-0 left-4 w-px bg-hairline" aria-hidden />
                )}
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-light text-primary">
                  <Icon size={15} strokeWidth={2} aria-hidden />
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 break-words text-ink">{title}</p>
                    <time dateTime={at} className="tnum shrink-0 text-caption text-muted">
                      {timeOf(at)}
                    </time>
                  </div>
                  {detail && <p className="text-caption break-words text-muted">{detail}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
