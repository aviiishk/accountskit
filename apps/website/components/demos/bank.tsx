import { cx } from '@accountskit/ui';
import { BANK, BANK_ROWS, rs } from '@/lib/demos';
import { Bar, Sheet, Tick } from './sheet.tsx';

const steps: [string, string, number, 'end' | 'add' | 'less'][] = [
  ['Balance in your books', '30 Nov', BANK.books, 'end'],
  ['Cheque not yet presented', BANK.unpaid.entries[0]!.text, -BANK.unpaid.total, 'add'],
  ['Cheque not yet cleared', BANK.uncleared.entries[0]!.text, -BANK.uncleared.total, 'less'],
  ['Interest, only at the bank', BANK.bankIn.entries[0]!.text, BANK.bankIn.total, 'add'],
  ['Charges, only at the bank', BANK.bankOut.entries[0]!.text, BANK.bankOut.total, 'less'],
  ['Balance at the bank', '30 Nov', BANK.bank, 'end'],
];
// The bars show the last tenth of the balance, or the steps would be too thin to see.
const low = 325_000_00;
const high = 415_000_00;
const at = (n: number) => ((n - low) / (high - low)) * 100;
let running = 0;
const bars = steps.map(([, , n, kind]) => {
  const from = kind === 'end' ? low : running;
  running = kind === 'end' ? n : running + n;
  return {
    left: at(Math.min(from, running)),
    width: Math.max(0.8, at(Math.max(from, running)) - at(Math.min(from, running))),
  };
});
export function BankDemo() {
  const matched = BANK_ROWS.filter((r) => r.status === 'match').length;
  return (
    <Sheet label="A bank reconciliation. From the balance in the books, four open entries lead to the balance at the bank. The difference that is left is 0.00.">
      <Bar>
        <span>Current account, November</span>
        <span className="flex items-center gap-1.5 text-success-deep">
          <Tick /> {matched} pairs matched by reference
        </span>
      </Bar>
      <div className="px-4 py-2 md:px-6">
        {steps.map(([name, note, n, kind], i) => (
          <div
            key={name}
            className={cx(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_7rem]',
              i < steps.length - 1 && 'border-b border-hairline-soft',
            )}
          >
            <span className="min-w-0">
              <b className={cx('block text-ink', kind === 'end' ? 'font-bold' : 'font-semibold')}>{name}</b>
              <span className="block truncate text-caption text-body">{note}</span>
            </span>
            <span className="relative h-7 max-md:order-3 max-md:col-span-2 max-md:mt-2 max-md:h-3">
              <span
                className={cx(
                  'absolute inset-y-0 rounded-[3px]',
                  kind === 'end' ? 'bg-ink' : kind === 'add' ? 'bg-primary' : 'bg-warning',
                )}
                style={{ left: `${bars[i]!.left}%`, width: `${bars[i]!.width}%` }}
              />
            </span>
            <span
              className={cx(
                'tnum text-right text-ink',
                kind === 'end' ? 'font-bold' : 'font-semibold',
                i === steps.length - 1 && 'ak-total py-0.5',
              )}
            >
              {kind === 'end' ? '' : n > 0 ? '+' : '−'}
              {rs(n)}
            </span>
          </div>
        ))}
      </div>
      <p className="px-4 pb-3 text-caption text-body md:px-6">The bars begin at 3,25,000.00.</p>
      <div className="flex items-center justify-between gap-4 border-t border-hairline bg-success-pale px-4 py-4 md:px-6">
        <span className="font-semibold text-success-deep">Difference that nobody can explain</span>
        <span className="tnum text-lg font-bold text-success-deep">{rs(BANK.difference)}</span>
      </div>
    </Sheet>
  );
}
