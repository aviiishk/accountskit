'use client';
import { useId, useLayoutEffect, useRef, type RefObject } from 'react';
import { easeAk, motion } from '@accountskit/design-tokens';
import { cx } from './basics.tsx';

export type Place = RefObject<DOMRect | null>;
export const usePlace = (): Place => useRef<DOMRect | null>(null);

/**
 * The mark behind the chosen item of a menu or a control. Only the chosen item has one, and a new mark starts from
 * where the last one was, even if that one was still moving. The browser does it: no animation library is needed.
 */
export function Marker({ place, className }: { place: Place; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const from = place.current;
    place.current = null;
    const to = el.getBoundingClientRect();
    if (from?.width && to.width && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate(
        [
          {
            translate: `${from.x - to.x}px ${from.y - to.y}px`,
            width: `${from.width}px`,
            height: `${from.height}px`,
          },
          { translate: '0 0', width: `${to.width}px`, height: `${to.height}px` },
        ],
        { duration: motion.moderate * 1000, easing: `cubic-bezier(${easeAk})` },
      );
    return () => {
      const last = el.getBoundingClientRect();
      place.current = last;
      // The next mark appears in the same update or not at all. Later, this place means nothing.
      queueMicrotask(() => {
        if (place.current === last) place.current = null;
      });
    };
  }, [place]);
  return <span ref={ref} aria-hidden className={cx('absolute inset-0', className)} />;
}

/** One choice out of a few, for a filter or a period. The marker slides to the new choice. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  const place = usePlace();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-surface-sunken p-1">
      {options.map(([key, text]) => (
        <label
          key={key}
          className={cx(
            'relative inline-flex min-h-9 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary max-md:min-h-11',
            key === value ? 'text-ink' : 'text-body hover:text-ink',
          )}
        >
          <input
            type="radio"
            name={id}
            checked={key === value}
            onChange={() => onChange(key)}
            className="sr-only"
          />
          {key === value && (
            <Marker place={place} className="rounded-full border border-hairline bg-canvas shadow-card" />
          )}
          <span className="relative">{text}</span>
        </label>
      ))}
    </div>
  );
}
