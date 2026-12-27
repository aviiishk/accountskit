import { cx } from '@accountskit/ui';
import { INVOICE_ENTRIES, rs, VOUCHER_XML } from '@/lib/demos';
import { Bar, Sheet } from './demos/sheet.tsx';

// The middle of the real file: from the date to the end of the first ledger entry, and the supplier's.
const lines = VOUCHER_XML.split(/\r?\n/);
const from = lines.findIndex((l) => l.startsWith('<VOUCHER '));
const part = lines
  .slice(from, from + 18)
  .filter((l) => !/GUID|EFFECTIVE|REFERENCEDATE|PERSISTED|ISINVOICE|LASTDEEMED|ISPARTY/.test(l));
/** An entry as an accountant writes it, on top of the file that Tally reads. */
export function VoucherXml() {
  return (
    <Sheet label="A purchase voucher with its debits and its credit of 18,526.00, and below it the start of the same voucher as Tally XML.">
      <Bar>
        <span>Purchase, SS/26-27/0148</span>
        <span className="font-normal">02-Nov-2026</span>
      </Bar>
      <div className="tnum px-4 py-3 md:px-6 md:py-4">
        {INVOICE_ENTRIES.map((e) => (
          <p key={e.ledger} className="flex justify-between gap-4 py-1.5">
            <span className={cx('font-semibold text-ink', e.party && 'pl-8')}>
              <span className="font-normal text-body">{e.amount > 0 ? 'Dr' : 'Cr'}</span> {e.ledger}
            </span>
            <span>{rs(e.amount)}</span>
          </p>
        ))}
      </div>
      <pre className="overflow-hidden bg-surface-dark p-4 font-mono text-[11px] leading-[1.75] text-muted-soft md:p-6 md:text-[13px]">
        {part.map((l, i) => {
          const m = /^(<[^>]+>)(.*?)(<\/.*)?$/.exec(l);
          return (
            <span key={i} className={cx('block truncate', !/VOUCHER |ALLLEDGER/.test(l) && 'pl-4')}>
              {m ? (
                <>
                  {m[1]}
                  <b className="font-semibold text-white">{m[2]}</b>
                  {m[3]}
                </>
              ) : (
                l
              )}
            </span>
          );
        })}
      </pre>
    </Sheet>
  );
}
