import { AlertTriangle, CheckCircle2, Info, LoaderCircle, XCircle, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'tertiary' | 'destructive';
type Size = 'md' | 'sm';
const BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-full font-bold leading-none whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed';
const VARIANT: Record<Variant, string> = {
  primary:
    'bg-primary text-white hover:bg-primary-pressed active:bg-primary-pressed disabled:bg-primary-disabled disabled:text-primary-pressed',
  secondary:
    'border border-primary bg-canvas text-primary hover:bg-primary-light disabled:border-hairline disabled:text-muted',
  tertiary: 'text-ink hover:bg-surface-sunken disabled:text-muted',
  // The palette's #EF4444 gives white text only 3.8:1, so the button uses the darker red (4.8:1).
  destructive: 'bg-destructive-pressed text-white hover:brightness-90 disabled:opacity-60',
};
const SIZE: Record<Size, string> = { md: 'h-[52px] px-6 text-base', sm: 'h-11 px-4 text-[13px] md:h-9' };
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cx(BUTTON, VARIANT[variant], SIZE[size], extra);

export function Button({
  variant = 'primary',
  size = 'md',
  busy = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <LoaderCircle size={16} className="ak-spin" aria-hidden />}
      {children}
    </button>
  );
}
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
    <div className={cx('rounded-md border border-hairline bg-canvas p-5 shadow-card md:p-6', className)}>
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
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight break-words">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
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
        'inline-flex items-center rounded-full px-2.5 py-1 text-caption font-bold whitespace-nowrap',
        TONE[tone],
      )}
    >
      {children}
    </span>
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
export function Status({ value }: { value: string }) {
  const [label, tone] = STATUS[value] ?? [value, 'neutral' as const];
  return <Badge tone={tone}>{label}</Badge>;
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
      className={cx('ak-rise flex gap-3 rounded-sm p-4 text-sm', TONE[tone])}
    >
      <Icon
        size={20}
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
    <div className="flex flex-col items-center rounded-md border border-dashed border-hairline px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-primary-light text-primary">
        <Icon size={24} strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="mt-4 text-md font-semibold">{title}</h2>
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
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

/** Scrolls inside its own box, so that a wide table never makes the page scroll sideways. */
export function Table({
  label,
  head,
  children,
}: {
  label: string;
  head: (string | { label: string; numeric?: boolean })[];
  children: ReactNode;
}) {
  return (
    <div
      className="relative overflow-x-auto rounded-md border border-hairline bg-canvas"
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-hairline bg-surface">
            {head.map((h, i) => {
              const c = typeof h === 'string' ? { label: h } : h;
              return (
                <th
                  key={i}
                  scope="col"
                  className={cx(
                    'px-4 py-3 text-caption font-bold text-muted',
                    'numeric' in c && c.numeric && 'text-right',
                  )}
                >
                  {c.label || <span className="sr-only">Actions</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-hairline-soft [&>tr:last-child]:border-0">
          {children}
        </tbody>
      </table>
    </div>
  );
}
export function Td({
  numeric,
  className,
  children,
}: {
  numeric?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <td className={cx('px-4 py-3 align-middle', numeric && 'tnum text-right', className)}>{children}</td>
  );
}
