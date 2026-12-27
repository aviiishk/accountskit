import type { ReactNode } from 'react';
import { cx } from '@accountskit/ui';

/**
 * The frame of a demonstration. For a screen reader it is one picture with one description: the figures inside are an
 * example, and reading out forty of them helps nobody.
 */
export function Sheet({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cx(
        'overflow-hidden rounded-md border border-hairline bg-canvas text-left text-sm shadow-modal',
        className,
      )}
    >
      <div aria-hidden>{children}</div>
    </div>
  );
}
export const Bar = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cx(
      'flex min-h-11 items-center justify-between gap-4 border-b border-hairline bg-surface px-4 text-caption font-bold text-body md:px-6',
      className,
    )}
  >
    {children}
  </div>
);
/** A reviewer's mark beside a figure. */
export const Tick = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={cx('inline-block size-4 shrink-0', className)} fill="none">
    <path
      d="M2.5 9.2 6 12.8 14 3"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
