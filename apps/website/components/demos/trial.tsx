import { cx } from '@accountskit/ui';
import { rs, TRIAL_FOUND, TRIAL_GROUPS, TRIAL_HINTS, TRIAL_TOTALS } from '@/lib/demos';
import { Bar, Sheet } from './sheet.tsx';

const groups = TRIAL_GROUPS.filter((g) => Math.abs(g.total) > 100_000_00 || g.name === 'Cash-in-Hand');
const most = Math.max(...groups.map((g) => Math.abs(g.total)));
const wide = (n: number) => `${Math.max(1.5, (Math.abs(n) / most) * 100)}%`;
export function TrialDemo() {
  return (
    <Sheet label="A trial balance as bars, debit to the left and credit to the right. The columns differ by 1,16,620.00, and half of it is the balance of Electricity. Three balances have a question beside them.">
      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Bar className="grid! grid-cols-2 text-center">
            <span>Debit</span>
            <span>Credit</span>
          </Bar>
          <div className="px-3 py-3 md:px-6">
            {groups.map((g) => {
              const debit = g.total > 0;
              const odd = g.name === 'Cash-in-Hand';
              return (
                <div key={g.name} className="grid grid-cols-2 items-center py-[5px]">
                  <div
                    className={cx(
                      'flex items-center border-r border-ink',
                      debit ? 'justify-end' : 'justify-end pr-2 md:pr-3',
                    )}
                  >
                    {debit ? (
                      <span className="h-5 rounded-l-[3px] bg-primary" style={{ width: wide(g.total) }} />
                    ) : (
                      <span className="truncate text-right text-caption font-semibold text-ink md:text-sm">
                        {g.name}
                      </span>
                    )}
                  </div>
                  <div className={cx('flex items-center', debit && 'pl-2 md:pl-3')}>
                    {debit ? (
                      <span className="truncate text-caption font-semibold text-ink md:text-sm">
                        {g.name}
                      </span>
                    ) : (
                      <span
                        className={cx('h-5 rounded-r-[3px]', odd ? 'bg-destructive-pressed' : 'bg-ink')}
                        style={{ width: wide(g.total) }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="tnum grid grid-cols-2 border-t border-hairline px-3 py-3 text-center text-md font-bold text-ink md:px-6">
            <span>
              <span className="ak-total inline-block py-0.5">{rs(TRIAL_TOTALS.debit)}</span>
            </span>
            <span>
              <span className="ak-total inline-block py-0.5">{rs(TRIAL_TOTALS.credit)}</span>
            </span>
          </div>
        </div>
        <div className="border-hairline bg-surface max-lg:border-t lg:border-l">
          <div className="border-b border-hairline bg-warning-pale px-4 py-4 text-warning-deep md:px-6">
            <p className="tnum font-bold">Differs by {rs(TRIAL_TOTALS.difference)}</p>
            <p className="mt-1 text-body">{TRIAL_HINTS[0]}</p>
          </div>
          {TRIAL_FOUND.filter((f) => ['Suspense', 'Cash', 'Sharma Traders'].includes(f.line.name)).map(
            (f) => (
              <div key={f.key} className="border-b border-hairline px-4 py-3.5 last:border-0 md:px-6">
                <p className="font-semibold text-ink">{f.line.name}</p>
                <p className="mt-0.5">{f.text}</p>
                <p className="mt-0.5 text-caption text-body">Perhaps: {f.maybe}</p>
              </div>
            ),
          )}
        </div>
      </div>
    </Sheet>
  );
}
