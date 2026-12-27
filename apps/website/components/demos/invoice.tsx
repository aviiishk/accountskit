import { cx } from '@accountskit/ui';
import { INVOICE, INVOICE_ENTRIES, rs } from '@/lib/demos';
import { Bar, Sheet, Tick } from './sheet.tsx';

/** The same letter stands beside a figure on the bill and beside the place it goes to. */
const Mark = ({ children }: { children: string }) => (
  <span className="inline-grid size-5 shrink-0 place-items-center rounded-[5px] bg-primary text-[11px] leading-none font-bold text-white">
    {children}
  </span>
);
export function InvoiceDemo() {
  const d = INVOICE;
  const marks = ['c', 'd', 'e', 'f'];
  return (
    <Sheet label="A supplier’s bill with lettered figures. The same letters stand beside the ledgers in the purchase voucher that is made from it. Debits and credits are both 18,526.00.">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="bg-surface-sunken p-4 sm:p-7 md:p-9">
          <div className="bg-canvas p-5 shadow-pop sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-md font-bold text-ink">
                  {d.supplierName} <Mark>a</Mark>
                </p>
                <p className="text-caption text-body">Mumbai. GSTIN {d.supplierGstin}</p>
              </div>
              <p className="text-caption font-bold text-body">TAX INVOICE</p>
            </div>
            <p className="tnum mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-y border-hairline py-2 text-caption">
              <span className="flex items-center gap-1.5">
                No. {d.invoiceNumber} <Mark>b</Mark>
              </span>
              <span>02-11-2026</span>
            </p>
            <table className="tnum mt-3 w-full text-caption sm:text-sm">
              <tbody>
                {d.lines.map((l) => (
                  <tr key={l.description}>
                    <td className="py-1.5">{l.description}</td>
                    <td className="py-1.5 text-right text-body">
                      {l.quantity} × {l.unitPrice}
                    </td>
                    <td className="py-1.5 text-right text-ink">{rs(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="tnum mt-3 ml-auto max-w-60 space-y-1 text-caption sm:text-sm">
              {(
                [
                  ['Taxable', d.taxable, 'c'],
                  ['CGST 9%', d.cgst, 'd'],
                  ['SGST 9%', d.sgst, 'e'],
                ] as const
              ).map(([name, n, m]) => (
                <p key={name} className="flex items-center gap-2">
                  <Mark>{m}</Mark>
                  <span className="flex-1">{name}</span>
                  <span className="text-ink">{rs(n)}</span>
                </p>
              ))}
              <p className="ak-total flex items-center gap-2 py-1 font-bold text-ink">
                <Mark>f</Mark>
                <span className="flex-1">Total</span>
                {rs(d.total)}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-col border-hairline max-lg:border-t lg:border-l">
          <Bar>
            <span>Purchase voucher, 02-Nov-2026</span>
            <span className="flex items-center gap-1.5">
              <Mark>b</Mark> {d.invoiceNumber}
            </span>
          </Bar>
          <div className="flex-1 px-4 py-3 md:px-6 md:py-5">
            <div className="tnum grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2 text-sm sm:text-base">
              {INVOICE_ENTRIES.map((e, i) => (
                <div
                  key={e.ledger}
                  className="col-span-full grid grid-cols-subgrid items-center border-b border-hairline-soft py-3.5"
                >
                  <Mark>{marks[i]!}</Mark>
                  <span className={cx('font-semibold text-ink', e.party && 'pl-5 sm:pl-10')}>
                    <span className="font-normal text-body">{e.amount > 0 ? 'Dr' : 'Cr'}</span> {e.ledger}
                    {e.party && (
                      <span className="ml-2 align-middle">
                        <Mark>a</Mark>
                      </span>
                    )}
                  </span>
                  <span className="text-ink">{rs(e.amount)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2 border-t border-hairline bg-surface px-4 py-4 text-caption sm:text-sm md:px-6">
            {[
              '9% and 9% of 15,700.00 is 2,826.00, as printed',
              'The GSTIN’s check digit is right',
              'This number was not booked for this supplier before',
            ].map((t) => (
              <p key={t} className="flex gap-2">
                <Tick className="mt-0.5 text-success-deep" /> {t}
              </p>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
