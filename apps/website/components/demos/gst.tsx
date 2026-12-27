import { taxOf, type GstDoc, type GstStatus } from '@accountskit/accounting';
import { cx } from '@accountskit/ui';
import { GST, rs } from '@/lib/demos';
import { Bar, Sheet, Tick } from './sheet.tsx';

const SAY: Record<GstStatus, [string, string]> = {
  match: ['Agrees', 'text-success-deep'],
  different: ['Tax differs by 162.00', 'text-warning-deep'],
  possible: ['May be the same', 'text-warning-deep'],
  books: ['Not in GSTR-2B', 'text-destructive-pressed'],
  portal: ['Not in your books', 'text-destructive-pressed'],
};
const order: GstStatus[] = ['match', 'different', 'books', 'portal'];
const rows = [...GST].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
function Half({ doc, right, off }: { doc: GstDoc | null; right?: boolean; off: boolean }) {
  if (!doc)
    return (
      <div className="flex items-center px-3 md:px-6">
        <span className="h-px w-full border-t-2 border-dashed border-hairline" />
      </div>
    );
  return (
    <div
      className={cx(
        'min-w-0 px-3 py-3 md:grid md:items-baseline md:gap-4 md:px-6',
        right ? 'md:grid-cols-[5.5rem_minmax(0,1fr)]' : 'md:grid-cols-[minmax(0,1fr)_5.5rem]',
      )}
    >
      <span className={cx('block min-w-0', right && 'md:order-2 md:text-right')}>
        <b className="block truncate font-semibold text-ink">{doc.name}</b>
        <span className="block truncate font-mono text-[11px] text-body md:text-[12px]">{doc.number}</span>
      </span>
      <span
        className={cx(
          'tnum block font-semibold',
          right ? 'md:order-1 md:text-left' : 'md:text-right',
          off ? 'text-warning-deep' : 'text-ink',
        )}
      >
        {rs(taxOf(doc))}
      </span>
    </div>
  );
}
export function GstDemo() {
  return (
    <Sheet label="Purchases in the books on the left, GSTR-2B on the right. Two invoices agree although their numbers are written differently, one differs in tax, one is missing in GSTR-2B and one is missing in the books.">
      <div className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_11rem_minmax(0,1fr)]">
        <Bar className="md:text-sm">
          <span>Your books</span>
          <span className="max-md:hidden">Tax</span>
        </Bar>
        <Bar className="px-0! max-md:invisible md:justify-center">Result</Bar>
        <Bar className="md:text-sm">
          <span className="max-md:hidden">Tax</span>
          <span>GSTR-2B</span>
        </Bar>
        {rows.map((p) => {
          const [text, tone] = SAY[p.status];
          return (
            <div
              key={p.key}
              className={cx(
                'col-span-full grid grid-cols-subgrid border-b border-hairline-soft last:border-0',
                p.status !== 'match' && 'bg-surface',
              )}
            >
              <Half doc={p.books} off={p.status === 'different'} />
              <span
                className={cx(
                  'flex flex-col items-center justify-center gap-1 border-x border-hairline-soft text-center text-caption font-bold md:py-3',
                  tone,
                )}
              >
                {p.status === 'match' ? (
                  <Tick className="size-5!" />
                ) : (
                  <span className="text-lg leading-none">{p.status === 'different' ? '≠' : '?'}</span>
                )}
                <span className="px-2 max-md:hidden">{text}</span>
              </span>
              <Half doc={p.portal} right off={p.status === 'different'} />
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
