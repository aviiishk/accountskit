import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '@accountskit/ui';

/** Made-up rows: each balance is the one above it, plus or minus the amount. */
const SAMPLE = [
  ['UPI, Sharma Traders', '- 12,400.00', '1,87,600.00'],
  ['NEFT, Mehta Exports', '+ 64,000.00', '2,51,600.00'],
  ['ATM withdrawal', '- 10,000.00', '2,41,600.00'],
  ['SMS charges', '- 17.70', '2,41,582.30'],
];
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col">
        <header className="px-5 py-4 md:px-10 md:py-6">
          <Logo href="/sign-in" />
        </header>
        <main className="flex flex-1 items-start justify-center px-5 pt-[4vh] pb-16 lg:items-center lg:pt-0 lg:pb-24">
          <div className="ak-rise w-full max-w-[400px]">{children}</div>
        </main>
      </div>
      <aside className="hidden flex-col justify-center bg-surface-dark px-12 py-16 lg:flex xl:px-20">
        <p className="max-w-md text-xl font-bold tracking-tight text-white">
          Every row is checked against the bank’s own balance.
        </p>
        <p className="mt-4 max-w-md text-muted-soft">
          Statement to Tally reads the file in your browser, does the sum again after each transaction and
          marks any row that does not match.
        </p>
        <figure className="mt-10 max-w-md">
          <ul className="ak-stagger overflow-hidden rounded-md bg-canvas text-sm text-body shadow-modal">
            {SAMPLE.map(([name, amount, balance], i) => (
              <li
                key={name}
                style={{ '--i': i + 3 } as React.CSSProperties}
                className="grid grid-cols-[1fr_auto_6.5rem_1.25rem] items-center gap-4 border-b border-hairline-soft px-5 py-3.5 last:border-0"
              >
                <span className="truncate font-semibold text-ink">{name}</span>
                <span className="tnum">{amount}</span>
                <span className="tnum text-right">{balance}</span>
                <Check size={17} strokeWidth={2.5} className="text-success-deep" aria-label="Matches" />
              </li>
            ))}
          </ul>
          <figcaption className="mt-3 text-caption text-muted-soft">
            A made-up example. Opening balance 2,00,000.00.
          </figcaption>
        </figure>
      </aside>
    </div>
  );
}
