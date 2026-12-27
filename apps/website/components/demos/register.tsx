import { taxOf } from '@accountskit/accounting';
import { cx } from '@accountskit/ui';
import { day, REGISTER_ROWS, rs } from '@/lib/demos';
import { Bar, Sheet, Tick } from './sheet.tsx';

const rows = REGISTER_ROWS.filter((r) =>
  ['DM/0350', 'DM/0351', 'DM/0352', 'DM/0353', 'DM/0354', 'DM/0355'].includes(r.doc.number),
);
const COLUMNS =
  'grid-cols-[minmax(0,1fr)_auto_1.25rem] md:grid-cols-[4rem_5rem_minmax(0,1fr)_7rem_7rem_4rem_7rem_1.25rem]';
export function RegisterDemo() {
  return (
    <Sheet label="Six lines of a sales register. Three are right. One total has two figures swapped and is corrected beside the old value, one GSTIN has a wrong check digit, and one has CGST and SGST although the customer is in another state.">
      <Bar>
        <span>Sales register, November</span>
        <span className="font-normal">
          {REGISTER_ROWS.length} lines, {REGISTER_ROWS.filter((r) => r.findings.length).length} to check
        </span>
      </Bar>
      <div
        className={cx(
          'hidden gap-4 border-b border-hairline px-6 py-2 text-caption font-bold text-body md:grid',
          COLUMNS,
        )}
      >
        <span>Date</span>
        <span>Number</span>
        <span>Customer</span>
        <span className="text-right">Taxable</span>
        <span className="text-right">Tax</span>
        <span className="text-right">Rate</span>
        <span className="text-right">Total</span>
        <span />
      </div>
      {rows.map((r) => {
        const found = r.findings[0];
        const swapped = found?.kind === 'sum';
        const d = r.doc;
        return (
          <div
            key={r.key}
            className={cx('border-b border-hairline-soft last:border-0', found && 'bg-warning-pale/40')}
          >
            <div className={cx('tnum grid items-center gap-x-4 px-4 py-3 md:px-6', COLUMNS)}>
              <span className="text-body max-md:hidden">{day(d.date!)}</span>
              <span className="font-mono text-[12px] text-ink max-md:hidden">{d.number}</span>
              <span className="min-w-0 truncate font-semibold text-ink">
                {d.name}
                <span className="block font-mono text-[11px] font-normal text-body md:hidden">
                  {d.number}
                </span>
              </span>
              <span className="text-right max-md:hidden">{rs(d.taxable ?? 0)}</span>
              <span className="text-right max-md:hidden">{rs(taxOf({ ...d, cess: d.cess ?? 0 }))}</span>
              <span className="text-right max-md:hidden">{r.rate}%</span>
              <span className="text-right font-semibold text-ink">
                {swapped && <s className="mr-2 font-normal text-body md:block md:mr-0">{rs(d.total ?? 0)}</s>}
                {swapped ? <span className="text-success-deep">14,632.00</span> : rs(d.total ?? 0)}
              </span>
              {found ? (
                <span className="text-center font-bold text-warning-deep">!</span>
              ) : (
                <Tick className="text-success-deep" />
              )}
            </div>
            {found && (
              <p className="px-4 pb-3 text-caption text-body md:pr-16 md:pl-50 md:text-sm">{found.text}</p>
            )}
          </div>
        );
      })}
    </Sheet>
  );
}
