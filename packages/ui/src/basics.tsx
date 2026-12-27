import { AlertTriangle, CheckCircle2, Info, XCircle, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export type Variant = 'primary' | 'secondary' | 'tertiary' | 'destructive';
export type Size = 'md' | 'sm';
const BUTTON =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-(--control-radius) font-(weight:--control-weight) leading-none whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed';
const VARIANT: Record<Variant, string> = {
  primary:
    'bg-primary text-white hover:bg-primary-pressed active:bg-primary-pressed disabled:bg-primary-disabled disabled:text-primary-pressed',
  secondary:
    'border border-(--edge) bg-canvas text-(--edge-text) hover:border-(--edge-hover) hover:bg-(--edge-fill) disabled:border-hairline disabled:text-muted',
  tertiary: 'ak-quiet text-ink hover:bg-surface-sunken disabled:text-muted',
  // The palette's #EF4444 gives white text only 3.8:1, so the button uses the darker red (4.8:1).
  destructive: 'bg-destructive-pressed text-white hover:brightness-90 disabled:opacity-60',
};
const SIZE: Record<Size, string> = {
  md: 'h-(--control) px-(--control-pad) text-(length:--control-text)',
  sm: 'h-(--control-sm) px-(--control-sm-pad) text-[13px]',
};
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cx(BUTTON, VARIANT[variant], SIZE[size], extra);

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cx('rounded-md border border-hairline bg-canvas p-4 shadow-card md:p-5', className)}>
      {children}
    </div>
  );
}
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight break-words">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-pretty text-muted">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
/** A titled part of a page. */
export function Panel({
  title,
  note,
  actions,
  className,
  children,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cx(
        'flex min-w-0 flex-col rounded-md border border-hairline bg-canvas shadow-card',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 md:px-5">
        <div>
          <h2 className="text-[15px] leading-6 font-semibold">{title}</h2>
          {note && <p className="text-caption text-muted">{note}</p>}
        </div>
        {actions}
      </div>
      <div className="flex-1 px-4 pt-3 pb-4 md:px-5 md:pb-5">{children}</div>
    </section>
  );
}
/**
 * One setting or fact per row: what it is on the left, what it holds or does on the right. Rows are parted by
 * lines, so a page of them reads as one list. Below 1024 px the right side moves under the left.
 */
export function Rows({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-hairline rounded-md border border-hairline bg-canvas shadow-card">
      {children}
    </div>
  );
}
export function Row({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="grid gap-x-10 gap-y-4 px-4 py-5 md:px-6 md:py-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]"
    >
      <div>
        <h2 className="text-[15px] leading-6 font-semibold">{title}</h2>
        {note && <p className="mt-1 max-w-md text-sm text-pretty text-muted">{note}</p>}
      </div>
      <div className="min-w-0 lg:max-w-xl">{children}</div>
    </section>
  );
}
/** A value that has just changed arrives with a short rise. */
export const Num = ({ children }: { children: string | number }) => (
  <span key={children} className="ak-number tnum">
    {typeof children === 'number' ? children.toLocaleString('en-IN') : children}
  </span>
);
/** The first letters of a name, to tell rows apart at a glance. The name itself always stands beside it. */
export function Initials({ name }: { name: string }) {
  const letters = name
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase());
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-light text-caption font-bold text-primary-pressed"
    >
      {letters}
    </span>
  );
}
/** Numbers of equal rank in one row, divided by lines instead of boxed one by one. */
export function StatStrip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-hairline bg-hairline shadow-card max-md:[&>*:last-child:nth-child(odd)]:col-span-2 md:grid-flow-col md:grid-cols-none md:auto-cols-fr"
    >
      {children}
    </section>
  );
}
export function StatCell({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  href?: string;
}) {
  const inside = (
    <>
      <span className="block text-[13px] text-muted">{label}</span>
      <span className="tnum mt-0.5 flex min-h-7 items-center text-lg font-bold text-ink">
        {typeof value === 'number' ? <Num>{value}</Num> : value}
      </span>
      {note && <span className="mt-1 block text-caption text-muted">{note}</span>}
    </>
  );
  return href ? (
    <Link
      href={href}
      className="block bg-canvas px-4 py-3.5 transition-colors duration-150 -outline-offset-2 hover:bg-surface md:px-5"
    >
      {inside}
    </Link>
  ) : (
    <div className="bg-canvas px-4 py-3.5 md:px-5">{inside}</div>
  );
}
/** How much of a limit is used. */
export function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  const part = Math.min(1, value / max);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-valuetext={`${Math.round(part * 100)}%`}
      className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"
    >
      <div
        className={cx(
          'ak-grow h-full min-w-1 rounded-full',
          part > 0.9 ? 'bg-warning-deep' : 'bg-primary',
          !value && 'hidden',
        )}
        style={{ width: `${part * 100}%` }}
      />
    </div>
  );
}
/** Amounts by name, largest first, as bars with the number written beside them. */
export function Ranking({ rows }: { rows: { key: string; label: ReactNode; value: number }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-4">
      {rows.map((r, i) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-body">{r.label}</span>
            <b className="tnum font-semibold text-ink">{r.value.toLocaleString('en-IN')}</b>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-surface-sunken" aria-hidden>
            <div
              className="ak-grow h-full rounded-full bg-primary"
              style={{
                width: `${(r.value / top) * 100}%`,
                animationDelay: `calc(${i} * var(--motion-stagger))`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-md border border-hairline bg-canvas p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="tnum mt-1 text-metric font-bold text-ink">{value}</p>
      {note && <p className="mt-1 text-caption text-muted">{note}</p>}
    </div>
  );
}

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
const TONE: Record<Tone, string> = {
  neutral: 'bg-surface-sunken text-body',
  info: 'bg-primary-light text-primary-pressed',
  success: 'bg-success-pale text-success-deep',
  warning: 'bg-warning-pale text-warning-deep',
  danger: 'bg-destructive-pale text-[#b91c1c]',
};
const TONE_ICON: Record<Tone, LucideIcon> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
};
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-(--badge-radius) p-(--badge-pad) text-caption font-(weight:--badge-weight) whitespace-nowrap',
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}
/** Marks the accounts of `npm run db:seed:demo`. A production build leaves it out. */
export function DemoBadge({ email, role }: { email: string; role: string }) {
  if (process.env.NODE_ENV !== 'development' || !email.endsWith('@demo.accountskit.local')) return null;
  return (
    // On a phone the top bar has no room for it.
    <div className="pointer-events-none max-md:fixed max-md:bottom-1 max-md:left-3 max-md:z-10">
      <Badge tone="warning">Demo: {role}</Badge>
    </div>
  );
}
/** One wording and one colour for each status, on every surface. */
const STATUS: Record<string, [string, Tone]> = {
  active: ['Active', 'success'],
  enabled: ['Enabled', 'success'],
  connected: ['Connected', 'success'],
  succeeded: ['Completed', 'success'],
  success: ['Success', 'success'],
  available: ['Available', 'success'],
  suspended: ['Suspended', 'danger'],
  dead: ['Failed', 'danger'],
  failed: ['Failed', 'danger'],
  error: ['Failed', 'danger'],
  failure: ['Failed', 'danger'],
  denied: ['Denied', 'danger'],
  canceled: ['Cancelled', 'danger'],
  past_due: ['Overdue', 'warning'],
  maintenance: ['Maintenance', 'warning'],
  requested: ['Pending', 'warning'],
  queued: ['Pending', 'warning'],
  not_entitled: ['Not in plan', 'warning'],
  running: ['Running', 'info'],
  syncing: ['Syncing', 'info'],
  trialing: ['Trial', 'info'],
  beta: ['Beta', 'info'],
  internal: ['Internal', 'info'],
  review: ['To review', 'warning'],
  open: ['Open', 'warning'],
  done: ['Finished', 'success'],
  approved: ['Approved', 'success'],
  exported: ['Exported', 'info'],
  draft: ['Draft', 'neutral'],
  disabled: ['Disabled', 'neutral'],
  disconnected: ['Disconnected', 'neutral'],
  archived: ['Archived', 'neutral'],
  expired: ['Expired', 'neutral'],
  revoked: ['Revoked', 'neutral'],
  retired: ['Retired', 'neutral'],
  deprecated: ['Deprecated', 'neutral'],
  'not installed': ['Not installed', 'neutral'],
  not_installed: ['Switched off', 'neutral'],
  no_permission: ['No access', 'neutral'],
};
/** A recorded code such as `workspace.suspended`. A long one continues on the next line after a dot or an underscore. */
export function Code({ children }: { children: string }) {
  return (
    <span className="font-mono text-[13px]">
      {children.split(/(?<=[._])/).map((part, i) => (
        <Fragment key={i}>
          {part}
          <wbr />
        </Fragment>
      ))}
    </span>
  );
}
export function Status({ value }: { value: string }) {
  const [label, tone] = STATUS[value] ?? [value, 'neutral' as const];
  return (
    <Badge tone={tone}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  );
}

export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
}) {
  const Icon = TONE_ICON[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('ak-rise flex gap-2.5 rounded-sm px-3.5 py-3 text-sm', TONE[tone])}
    >
      <Icon
        size={18}
        className={cx('mt-px shrink-0', tone === 'danger' && 'ak-shake', tone === 'success' && 'ak-draw')}
        aria-hidden
      />
      <div className="min-w-0 break-words">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}
export function Empty({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-md border border-dashed border-hairline bg-canvas px-6 py-10 text-center">
      <span className="grid size-11 place-items-center rounded-md bg-primary-light text-primary">
        <Icon size={22} strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="mt-3.5 text-md font-semibold">{title}</h2>
      {children && <div className="mt-1.5 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('ak-pulse rounded-sm bg-surface-sunken', className)} aria-hidden />;
}
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

type Head = string | { label: string; numeric?: boolean };
type CellProps = {
  numeric?: boolean;
  className?: string;
  children?: ReactNode;
  label?: string;
  lead?: boolean;
};
/**
 * On a phone each row becomes a card and each cell gets its column's name, so nothing has to be scrolled sideways.
 * From tablet width up it is an ordinary table that scrolls inside its own box if it must. Where there is room for
 * every column it has no box to scroll in, and its head stays under the top bar while the page moves. The roles are
 * written out because browsers drop them from table elements that are not laid out as a table.
 */
export function Table({ label, head, children }: { label: string; head: Head[]; children: ReactNode }) {
  const names = head.map((h) => (typeof h === 'string' ? { label: h, numeric: false } : h));
  const rows = Children.toArray(children).map((row) => {
    if (!isValidElement<{ children?: ReactNode }>(row)) return row;
    const cells = Children.toArray(row.props.children).map((cell, i) =>
      isValidElement<CellProps>(cell) && cell.type === Td
        ? cloneElement(cell, { label: names[i]?.label ?? '', lead: i === 0 })
        : cell,
    );
    return cloneElement(row as ReactElement<HTMLAttributes<HTMLTableRowElement>>, {
      role: 'row',
      className:
        'transition-colors duration-150 hover:bg-surface max-md:block max-md:px-4 max-md:py-3 max-md:hover:bg-canvas',
      children: cells,
    });
  });
  return (
    <div className="@container">
      <div
        className="relative overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card @min-[900px]:overflow-visible"
        tabIndex={0}
        role="region"
        aria-label={label}
      >
        <table
          role="table"
          className="w-full border-separate border-spacing-0 text-left text-sm max-md:block md:min-w-[640px]"
        >
          <thead role="rowgroup" className="max-md:sr-only">
            <tr role="row">
              {names.map((c, i) => (
                <th
                  key={i}
                  role="columnheader"
                  scope="col"
                  className={cx(
                    'top-(--bar) z-10 border-b border-hairline bg-surface px-4 py-2.5 @min-[900px]:sticky text-caption font-semibold whitespace-nowrap text-muted first:rounded-tl-md first:pl-5 last:rounded-tr-md last:pr-5 md:max-xl:px-3',
                    c.numeric && 'text-right',
                  )}
                >
                  {c.label || <span className="sr-only">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="ak-rows max-md:block">
            {rows}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export function Td({ numeric, className, children, label, lead }: CellProps) {
  const bare = lead || !label;
  return (
    <td
      role="cell"
      className={cx(
        'px-4 py-2.5 align-middle first:pl-5 last:pr-5 md:max-xl:px-3 max-md:block max-md:max-w-none! max-md:p-0! max-md:text-left!',
        bare
          ? lead
            ? 'max-md:py-1!'
            : // A quiet button has no edge, so its text lines up with the card's; one with a colour keeps its place.
              'max-md:pt-2! max-md:pb-1! max-md:has-[.ak-quiet:first-child]:-ml-4'
          : 'max-md:flex max-md:items-baseline max-md:gap-3 max-md:py-1!',
        (children === null || children === undefined || children === false || children === '') &&
          'max-md:hidden!',
        numeric && 'tnum text-right',
        className,
      )}
    >
      {!bare && (
        <span aria-hidden className="w-24 shrink-0 text-caption text-muted md:hidden">
          {label}
        </span>
      )}
      {bare ? children : <div className="min-w-0 max-md:break-words">{children}</div>}
    </td>
  );
}
