import { cx } from '@accountskit/ui';

export interface Share<K extends string> {
  key: K;
  label: string;
  count: number;
  /** The colour of its part: a class such as `bg-success`. */
  fill: string;
}
/**
 * How a list is made up, as one bar, and the filter for the list under it. A result with nothing in it stays readable
 * but cannot be chosen.
 */
export function Shares<K extends string>({
  label,
  shares,
  value,
  onChange,
}: {
  label: string;
  shares: Share<K>[];
  /** What the list shows now. */
  value: string;
  onChange: (k: K) => void;
}) {
  const all = shares.reduce((n, s) => n + s.count, 0);
  return (
    <section aria-label={label} className="rounded-md border border-hairline bg-canvas shadow-card">
      <div className="flex h-2.5 gap-px overflow-hidden rounded-t-[11px] bg-surface-sunken" aria-hidden>
        {shares
          .filter((s) => s.count)
          .map((s) => (
            <span
              key={s.key}
              className={cx('ak-grow min-w-1.5', s.fill)}
              style={{ width: `${(s.count / all) * 100}%` }}
            />
          ))}
      </div>
      <ul className="grid grid-cols-2 sm:flex">
        {shares.map((s) => (
          <li key={s.key} className="flex-1 border-hairline-soft max-sm:border-b sm:not-first:border-l">
            <button
              type="button"
              disabled={!s.count}
              aria-pressed={value === s.key}
              onClick={() => onChange(s.key)}
              className={cx(
                'h-full w-full px-4 py-3 text-left transition-colors duration-150 -outline-offset-2 enabled:hover:bg-surface',
                value === s.key && 'bg-primary-light!',
              )}
            >
              <span className="flex items-center gap-1.5 text-[13px] text-body">
                <span className={cx('size-2 shrink-0 rounded-[2px]', s.fill)} aria-hidden />
                {s.label}
              </span>
              <span
                className={cx('tnum mt-0.5 block text-lg font-bold', s.count ? 'text-ink' : 'text-muted')}
              >
                {s.count.toLocaleString('en-IN')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
