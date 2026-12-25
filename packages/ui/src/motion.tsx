'use client';
import { LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import { useId, type ReactNode } from 'react';
import { easeAk, motion } from '@accountskit/design-tokens';
import { cx } from './basics.tsx';

const features = () => import('./motion-features.ts').then((x) => x.default);

/** Motion for the two apps. Its engine loads after the page, and people who ask for less motion get none. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: motion.moderate, ease: easeAk }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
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
            <m.span
              layoutId={id}
              className="absolute inset-0 rounded-full border border-hairline bg-canvas shadow-card"
            />
          )}
          <span className="relative">{text}</span>
        </label>
      ))}
    </div>
  );
}
