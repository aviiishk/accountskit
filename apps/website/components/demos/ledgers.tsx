import { LEDGER_AFTER, LEDGERS, rs } from '@/lib/demos';
import { Bar, Sheet } from './sheet.tsx';

const side = (n: number | null) => ((n ?? 0) < 0 ? 'Cr' : 'Dr');
const before = [...LEDGERS].sort((a, b) => Math.abs(b.ledger.closing ?? 0) - Math.abs(a.ledger.closing ?? 0));
const after = LEDGER_AFTER[0]!;
export function LedgersDemo() {
  return (
    <Sheet label="Three ledgers called Rao Traders, M/s RAO TRADERS and Rao Trader, with their balances, run together into one ledger with a balance of 90,750.00 credit.">
      <Bar>
        <span>In your books</span>
        <span className="text-body">Sundry Creditors</span>
      </Bar>
      <div className="p-4 pb-0 md:p-6 md:pb-0">
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {before.map(({ ledger: l }) => (
            <div key={l.name} className="rounded-sm border border-hairline p-2.5 sm:p-4">
              <b className="block min-h-10 text-[13px] leading-tight font-semibold text-ink sm:text-base">
                {l.name}
              </b>
              <span className="tnum mt-1 block text-caption text-body sm:text-sm">
                {rs(l.closing ?? 0)} {side(l.closing)}
              </span>
            </div>
          ))}
        </div>
        <svg
          viewBox="0 0 300 70"
          preserveAspectRatio="none"
          className="block h-16 w-full md:h-24"
          fill="none"
        >
          {[50, 150, 250].map((x) => (
            <path
              key={x}
              d={`M${x} 0 C${x} 40 150 30 150 70`}
              stroke="var(--color-primary)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
      <div className="px-4 pb-5 md:px-6 md:pb-7">
        <div className="mx-auto max-w-md rounded-sm bg-primary px-4 py-4 text-white md:px-6 md:py-5">
          <b className="block text-lg font-bold">{after.name}</b>
          <span className="tnum block text-md">
            {rs(after.closing ?? 0)} {side(after.closing)}
          </span>
        </div>
      </div>
      <div className="border-t border-hairline bg-surface px-4 py-4 md:px-6">
        <p className="font-semibold text-ink">The sum of the balances stays the same.</p>
        <p className="tnum mt-0.5 text-caption text-body sm:text-sm">
          84,300.00 + 12,650.00 − 6,200.00 = 90,750.00
        </p>
      </div>
    </Sheet>
  );
}
