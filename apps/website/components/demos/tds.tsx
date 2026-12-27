import { cx } from '@accountskit/ui';
import { TDS, TDS_LIMIT, rs } from '@/lib/demos';
import { Bar, Sheet } from './sheet.tsx';

const top = 130_000_00;
const high = (n: number) => `${(n / top) * 100}%`;
let sum = 0;
const months = TDS.lines.map((l) => {
  const before = sum;
  sum += l.amount;
  return {
    name: new Date(l.date + 'T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }),
    before,
    amount: l.amount,
    over: sum > TDS_LIMIT,
  };
});
export function TdsDemo() {
  return (
    <Sheet label="Five freight bills from April to August. None is above 30,000 by itself, but in August they come to 1,19,200 together and pass the limit of 1,00,000. TDS at 2 percent on the whole amount is 2,384.00.">
      <Bar>
        <span>{TDS.name}</span>
        <span className="tnum font-normal">PAN {TDS.pan}</span>
      </Bar>
      <div className="px-4 pt-6 md:px-6">
        <div className="relative h-52 md:h-60">
          <div
            className="absolute inset-x-0 z-10 border-t-2 border-dashed border-destructive-pressed"
            style={{ bottom: high(TDS_LIMIT) }}
          >
            <span className="tnum absolute bottom-1 left-0 text-caption font-bold text-destructive-pressed">
              Limit of the year, 1,00,000
            </span>
          </div>
          <div className="flex h-full items-end gap-2 border-b border-ink sm:gap-4">
            {months.map((m) => (
              <div key={m.name} className="flex h-full flex-1 flex-col justify-end">
                <div
                  className={cx('rounded-t-[3px]', m.over ? 'bg-destructive-pressed' : 'bg-primary')}
                  style={{ height: high(m.amount) }}
                />
                <div className="bg-primary-disabled" style={{ height: high(m.before) }} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-2 pt-2 sm:gap-4">
          {months.map((m) => (
            <p key={m.name} className="tnum min-w-0 flex-1 text-center text-caption text-body">
              <b className="block text-ink">{m.name}</b>
              {rs(m.amount).slice(0, -3)}
            </p>
          ))}
        </div>
      </div>
      <div className="tnum mt-5 border-t border-hairline bg-surface px-4 py-4 md:px-6">
        {[
          ['Paid from April to August', rs(TDS.paid)],
          [`Contract work, a company, ${TDS.rate}%`, `× ${TDS.rate}%`],
        ].map(([a, b]) => (
          <p key={a} className="flex justify-between gap-4 py-1">
            <span>{a}</span>
            <span className="text-ink">{b}</span>
          </p>
        ))}
        <p className="mt-1 flex items-center justify-between gap-4 text-md font-bold text-ink">
          TDS to deduct now <span className="ak-total py-0.5">{rs(TDS.expected)}</span>
        </p>
      </div>
    </Sheet>
  );
}
