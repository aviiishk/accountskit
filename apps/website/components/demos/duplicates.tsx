import type { ListedInvoice } from '@accountskit/accounting';
import { cx } from '@accountskit/ui';
import { day, PAIRS, rs } from '@/lib/demos';
import { Sheet, Tick } from './sheet.tsx';

const pair = PAIRS.find((p) => p.second.number === 'GT-19O2')!;
/** The number, with the signs marked that differ from the other one. */
const Number = ({ own, other }: { own: string; other: string }) => (
  <span className="font-mono">
    {[...own].map((c, i) =>
      c === other[i] ? (
        c
      ) : (
        <mark key={i} className="rounded-[3px] bg-warning px-0.5 text-ink">
          {c}
        </mark>
      ),
    )}
  </span>
);
function Slip({
  d,
  other,
  how,
  className,
}: {
  d: ListedInvoice;
  other: ListedInvoice;
  how: string;
  className: string;
}) {
  return (
    <div className={cx('rounded-sm border border-hairline bg-canvas p-4 shadow-pop sm:p-5', className)}>
      <p className="flex justify-between gap-3 text-caption text-body">
        <span>{how}</span>
        <span className="tnum">{day(d.date!)}</span>
      </p>
      <p className="mt-3 font-semibold text-ink">{d.name}</p>
      <p className="mt-1 text-lg text-ink">
        <Number own={d.number} other={other.number} />
      </p>
      <p className="tnum mt-4 border-t border-hairline pt-2 text-right text-md font-bold text-ink">
        {rs(d.total!)}
      </p>
    </div>
  );
}
export function DuplicatesDemo() {
  return (
    <Sheet label="Two entries from Godavari Transport Co over 42,480.00. Their numbers are GT-1902 and GT-19O2, once with a zero and once with the letter O. The tool says: very likely the same.">
      <div className="ak-paper px-4 pt-7 pb-8 sm:px-8 sm:pt-10">
        <div className="relative mx-auto grid max-w-xl grid-cols-1 sm:grid-cols-2">
          <Slip
            d={pair.first}
            other={pair.second}
            how="Came by email"
            className="max-sm:mr-8 sm:mb-6 sm:-rotate-2"
          />
          <Slip
            d={pair.second}
            other={pair.first}
            how="Came by post"
            className="relative max-sm:-mt-3 max-sm:ml-8 sm:mt-10 sm:-ml-2 sm:rotate-1"
          />
        </div>
      </div>
      <div className="border-t border-hairline px-4 py-5 sm:px-8">
        <p className="text-md font-bold text-ink">Very likely the same</p>
        <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {[
            ['Same supplier', true],
            ['Same amount', true],
            ['The letter O stands where the other has a zero', false],
            ['Eight days apart', false],
          ].map(([t, yes]) => (
            <li key={String(t)} className="flex gap-2">
              {yes ? (
                <Tick className="mt-0.5 text-success-deep" />
              ) : (
                <span className="w-4 shrink-0 text-center font-bold text-warning-deep">≠</span>
              )}
              {t}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap gap-2 text-sm font-semibold">
          <span className="rounded-sm bg-primary px-4 py-2.5 text-white">It is a duplicate</span>
          <span className="rounded-sm border border-(--edge) px-4 py-2.5 text-ink">There are two</span>
        </div>
      </div>
    </Sheet>
  );
}
