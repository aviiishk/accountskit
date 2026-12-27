import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import { cx } from '@accountskit/ui';
import { AuthPanel } from '@accountskit/ui/auth';

/** Made-up rows: each balance is the one above it, plus or minus the amount. */
const ROWS = [
  ['01 Apr', 'UPI, Sharma Traders', '-12,400.00', '1,87,600.00'],
  ['02 Apr', 'NEFT, Mehta Exports', '+64,000.00', '2,51,600.00'],
  ['03 Apr', 'ATM withdrawal', '-10,000.00', '2,41,600.00'],
  ['03 Apr', 'SMS charges', '-17.70', '2,41,582.30'],
  ['05 Apr', 'Office rent, April', '-35,000.00', '2,06,582.30'],
  ['06 Apr', 'UPI, Anand Stationers', '-2,860.00', '2,03,722.30'],
  ['08 Apr', 'IMPS, Verma and Sons', '+18,250.00', '2,21,972.30'],
  ['09 Apr', 'Electricity bill', '-6,431.00', '2,15,541.30'],
  ['10 Apr', 'NEFT, Kapoor Fabrics', '+42,500.00', '2,58,041.30'],
  ['12 Apr', 'Salary, R. Iyer', '-28,000.00', '2,30,041.30'],
  ['14 Apr', 'UPI, Lakshmi Transport', '-7,315.00', '2,22,726.30'],
  ['15 Apr', 'NEFT, Bose Interiors', '+31,900.00', '2,54,626.30'],
  ['17 Apr', 'Internet and phone', '-1,769.00', '2,52,857.30'],
  ['18 Apr', 'UPI, Gupta Packaging', '-9,480.00', '2,43,377.30'],
  ['20 Apr', 'GST payment', '-22,614.00', '2,20,763.30'],
  ['22 Apr', 'NEFT, Mehta Exports', '+58,200.00', '2,78,963.30'],
  ['23 Apr', 'UPI, City Courier', '-940.00', '2,78,023.30'],
] as const;
const GRID =
  'grid grid-cols-[minmax(0,1fr)_5.5rem_6rem_1.25rem] items-center gap-3 px-5 xl:grid-cols-[3.75rem_minmax(0,1fr)_6rem_6.75rem_1.25rem]';

/** A bank statement whose rows add up, and the voucher that its first row became. */
export function StatementPanel({ title, text }: { title: string; text: string }) {
  return (
    <AuthPanel title={title} text={text}>
      <figure className="ak-auth-art" aria-hidden>
        <div className="relative w-full max-w-[720px]">
          <div className="ak-rise h-full overflow-hidden rounded-t-md bg-canvas text-sm text-body shadow-modal">
            <p className="flex items-baseline justify-between gap-4 px-5 pt-4 pb-3">
              <b className="font-semibold text-ink">Bank statement, April</b>
              <span className="text-caption text-muted">Example. Opened with 2,00,000.00</span>
            </p>
            <p
              className={cx(
                GRID,
                'border-y border-hairline bg-surface py-2 text-caption font-semibold text-muted',
              )}
            >
              <span className="max-xl:hidden">Date</span>
              <span>Particulars</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Balance</span>
            </p>
            <ul className="ak-stagger">
              {ROWS.map(([date, name, amount, balance], i) => (
                <li
                  key={date + name}
                  style={{ '--i': i + 2 } as CSSProperties}
                  className={cx(GRID, 'h-11 border-b border-hairline-soft', i === 0 && 'bg-primary-light')}
                >
                  <span className="tnum text-body max-xl:hidden">{date}</span>
                  <span className="truncate font-medium text-ink">{name}</span>
                  <span className="tnum text-right">{amount}</span>
                  <span className="tnum text-right">{balance}</span>
                  <Check size={16} strokeWidth={2.5} className="text-success-deep" />
                </li>
              ))}
            </ul>
          </div>
          <div className="ak-pop absolute -right-7 bottom-[12%] w-64 rounded-md border border-hairline bg-canvas p-4 text-sm text-body shadow-modal">
            <p className="flex justify-between">
              <b className="font-semibold text-ink">Payment voucher</b>
              <span className="tnum text-muted">01 Apr</span>
            </p>
            <p className="tnum mt-3 flex justify-between">
              <span>
                <span className="mr-2 text-muted">Dr</span>Sharma Traders
              </span>
              12,400.00
            </p>
            <p className="tnum mt-1.5 flex justify-between">
              <span>
                <span className="mr-2 text-muted">Cr</span>Bank account
              </span>
              12,400.00
            </p>
          </div>
        </div>
      </figure>
    </AuthPanel>
  );
}
