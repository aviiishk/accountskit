'use client';
import { LoaderCircle } from 'lucide-react';
import { useSyncExternalStore, type ButtonHTMLAttributes } from 'react';
import { buttonClass, cx, type Size, type Variant } from './basics.tsx';

const never = () => () => {};
/** False on the server and until this page's scripts run. */
export const useReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * A submit button waits until the page is ready. Before that, the browser would send the form by itself:
 * the page loads again and what was typed is gone. The Enter key obeys the button too.
 */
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
  const waits = !useReady() && type === 'submit';
  return (
    <button
      type={type}
      className={cx(buttonClass(variant, size, className), waits && 'ak-hold')}
      disabled={disabled || busy || waits}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <LoaderCircle size={16} className="ak-spin" aria-hidden />}
      {children}
    </button>
  );
}
