import type { ReactNode } from 'react';
import { cx } from '@accountskit/ui';

/** Two amounts that should be equal, and between them what is left to explain. */
export function TwoSides({
  label,
  left,
  right,
  middle,
  children,
}: {
  label: string;
  left: { name: string; value: string; note?: ReactNode };
  right: { name: string; value: string; note?: ReactNode };
  middle: { equal: boolean; text: string; value?: string };
  /** More about the difference, under a line. */
  children?: ReactNode;
}) {
  const side = ({ name, value, note }: typeof left, end: boolean) => (
    <div className={cx('min-w-0 p-4 md:p-6', end && 'text-right')}>
      <dt className="text-sm">{name}</dt>
      <dd className="mt-1 text-md font-bold whitespace-nowrap text-ink sm:text-xl md:text-2xl">{value}</dd>
      {note && <dd className="mt-1 text-[13px]">{note}</dd>}
    </div>
  );
  return (
    <section
      aria-label={label}
      className="overflow-hidden rounded-md border border-hairline bg-canvas shadow-card"
    >
      <dl className="tnum grid grid-cols-2 md:grid-cols-[1fr_auto_1fr]">
        {side(left, false)}
        <div
          className={cx(
            'order-last flex flex-col justify-center px-5 py-4 text-center max-md:col-span-2 md:order-none md:min-w-56 md:px-8',
            middle.equal ? 'bg-success-pale text-success-deep' : 'bg-warning-pale text-warning-deep',
          )}
        >
          <dt className="text-sm font-semibold">{middle.text}</dt>
          {middle.value && <dd className="text-lg font-bold">{middle.value}</dd>}
        </div>
        {side(right, true)}
      </dl>
      {children && <div className="border-t border-hairline px-4 py-4 text-sm md:px-6">{children}</div>}
    </section>
  );
}
