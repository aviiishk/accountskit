'use client';
import { Check, FileCode2, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@accountskit/ui';
import { loadScroll } from '@/lib/scroll';
import { before, money, ROWS } from '@/lib/sample';

const cell = 'px-3 py-2.5 md:px-4';
function Read() {
  const columns = ['Date', 'Narration', 'Amount', 'Balance'];
  return (
    <>
      <div className="grid grid-cols-[2.9rem_minmax(0,1fr)_4.2rem_4.9rem] gap-1 px-3 pt-4 md:grid-cols-[4rem_minmax(0,1fr)_6rem_6.5rem] md:gap-2 md:px-5">
        {columns.map((c, i) => (
          <div
            key={c}
            className={cx(
              'truncate rounded-t-[8px] bg-primary-light px-1 py-1.5 md:px-2 text-caption font-bold text-primary-pressed',
              i > 1 && 'text-right',
            )}
          >
            {c}
          </div>
        ))}
      </div>
      <div className="px-3 pb-5 md:px-5">
        {ROWS.map((r, i) => (
          <div
            key={i}
            className="grid grid-cols-[2.9rem_minmax(0,1fr)_4.2rem_4.9rem] gap-1 text-caption md:grid-cols-[4rem_minmax(0,1fr)_6rem_6.5rem] md:gap-2"
          >
            {[r.date, r.narration, money(r.amount), money(r.balance)].map((v, j) => (
              <span
                key={j}
                className={cx(
                  'tnum truncate border-x border-primary-disabled/60 px-1 py-2.5 font-mono text-[11px] md:px-2 md:text-caption',
                  j > 1 && 'text-right',
                )}
              >
                {v}
              </span>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
function CheckIt() {
  return (
    <div className="p-3 text-sm md:p-5">
      {ROWS.slice(0, 5).map((r, i) => {
        const wrong = i === 2;
        const read = wrong ? r.amount - 600 : r.amount; // the amount as a poor scan might give it
        return (
          <div key={i} className={cx('rounded-sm', wrong && 'bg-warning-pale')}>
            <div
              className={cx(
                'grid grid-cols-[minmax(0,1fr)_1.25rem] items-center gap-3 text-caption sm:text-sm',
                cell,
              )}
            >
              <span className="tnum">
                {money(before(i))} {read < 0 ? '−' : '+'} {money(read)} ={' '}
                <b className="text-ink">{money(before(i) + read)}</b>
              </span>
              {wrong ? (
                <TriangleAlert size={18} className="text-warning-deep" />
              ) : (
                <Check size={18} strokeWidth={3} className="text-success-deep" />
              )}
            </div>
            {wrong && (
              <p className="px-3 pb-3 text-caption text-warning-deep md:px-4">
                The bank printed {money(r.balance)}. Off by 600.00, so this row waits for you.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
function NameIt() {
  return (
    <div className="p-3 md:p-5">
      {ROWS.map((r, i) => {
        const [a, b] = r.key ? [r.narration.slice(0, r.narration.indexOf(r.key)), r.key] : [r.narration, ''];
        return (
          <div
            key={i}
            className="flex flex-col gap-x-4 gap-y-0.5 border-b border-hairline-soft px-1 py-2.5 last:border-0 md:flex-row md:items-center md:px-2"
          >
            <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted">
              {a}
              {b && <mark className="rounded-[4px] bg-primary-light px-0.5 text-primary-pressed">{b}</mark>}
              {r.narration.slice(a.length + b.length)}
            </span>
            <span
              className={cx(
                'text-sm font-semibold md:w-44',
                r.ledger === 'Suspense' ? 'text-warning-deep' : 'text-ink',
              )}
            >
              {r.ledger}
            </span>
          </div>
        );
      })}
    </div>
  );
}
function Export() {
  return (
    <div className="space-y-3 p-4 md:p-6">
      {[
        ['Step 1', 'Ledgers', 'Six names, each in its group'],
        ['Step 2', 'Vouchers', 'Six entries, each with a fixed ID'],
      ].map(([step, name, text]) => (
        <div key={step} className="flex items-center gap-4 rounded-md border border-hairline p-4 md:p-5">
          <span className="grid size-12 shrink-0 place-items-center rounded-sm bg-primary-light text-primary">
            <FileCode2 size={23} strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-md font-semibold text-ink">{name}</span>
            <span className="text-sm text-muted">{text}</span>
          </span>
          <span className="text-caption font-bold text-muted">{step}</span>
        </div>
      ))}
      <pre className="overflow-hidden rounded-md bg-surface-dark p-4 font-mono text-[11px] leading-relaxed text-muted-soft md:p-5 md:text-[12px]">
        {`<VOUCHER … VCHTYPE="Payment" ACTION="Create">
  <DATE>20261101</DATE>
  …
  <LEDGERNAME>Sharma Traders</LEDGERNAME>
  …
</VOUCHER>`}
      </pre>
    </div>
  );
}

const STEPS: { title: string; text: string; show: () => ReactNode; label: string }[] = [
  {
    title: 'It finds the columns',
    text: 'PDF, scan, Excel or CSV, from any bank. There is no list of supported layouts to be on. The reader works out which column is which, and asks you when it is unsure.',
    show: Read,
    label: 'A statement with its date, narration, amount and balance columns marked.',
  },
  {
    title: 'It does the sum again',
    text: 'The balance is worked out after every transaction and compared with the one the bank printed. A digit misread from a poor scan shows up here, not in your books.',
    show: CheckIt,
    label: 'Five sums. Four match the bank’s balance; one is off by 600.00 and is marked for checking.',
  },
  {
    title: 'It names the ledgers',
    text: 'Names in UPI, IMPS, NEFT, NACH and card narrations become ledgers. Your own rules come first. Anything unclear goes to Suspense instead of being guessed.',
    show: NameIt,
    label: 'Six narrations with the ledger found in each. One is unclear and goes to Suspense.',
  },
  {
    title: 'You import two files',
    text: 'Ledgers first, then vouchers, from Tally’s own import menu. Each voucher carries a fixed ID, so importing the same statement twice does not double it.',
    show: Export,
    label: 'Two files: ledgers, then vouchers, with the start of a voucher in Tally XML.',
  },
];

/**
 * On a wide screen the picture stays beside the text and changes with it; the page itself scrolls as usual. On a small
 * screen each picture simply follows its text.
 */
export function Story() {
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    let undo = () => {};
    let left = false;
    void loadScroll().then(({ gsap, ScrollTrigger }) => {
      if (left) return;
      const ctx = gsap.context(() => {
        gsap.utils.toArray<HTMLElement>('[data-step]').forEach((el, i) =>
          ScrollTrigger.create({
            trigger: el,
            start: 'top 55%',
            end: 'bottom 55%',
            onToggle: (t) => t.isActive && setActive(i),
          }),
        );
        gsap.fromTo(
          '[data-rail]',
          { scaleY: 0 },
          {
            scaleY: 1,
            ease: 'none',
            scrollTrigger: { trigger: '[data-steps]', start: 'top 55%', end: 'bottom 55%', scrub: true },
          },
        );
      }, box);
      undo = () => ctx.revert();
    });
    return () => {
      left = true;
      undo();
    };
  }, []);
  return (
    <div ref={box} className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-20">
      <div className="relative" data-steps>
        <span
          className="absolute inset-y-0 left-0 hidden w-0.5 rounded-full bg-hairline lg:block"
          aria-hidden
        >
          <span data-rail className="block h-full origin-top rounded-full bg-primary" />
        </span>
        {STEPS.map(({ title, text, show: Show, label }, i) => (
          <div
            key={title}
            data-step
            className="max-lg:mb-16 max-lg:last:mb-0 lg:flex lg:min-h-[62vh] lg:flex-col lg:justify-center lg:pl-10"
          >
            <h3
              className={cx(
                'text-xl font-bold tracking-tight transition-colors duration-300',
                active !== i && 'lg:text-muted!',
              )}
            >
              {title}
            </h3>
            <p className="mt-3 max-w-md text-md leading-relaxed text-muted">{text}</p>
            <div
              role="img"
              aria-label={label}
              className="mt-7 overflow-hidden rounded-lg border border-hairline bg-canvas shadow-card lg:hidden"
            >
              <div aria-hidden>
                <Show />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="hidden lg:block">
        <div className="sticky top-[calc(50vh-220px)] h-[440px]">
          {STEPS.map(({ title, show: Show }, i) => (
            <div
              key={title}
              aria-hidden
              className={cx(
                'absolute inset-0 flex flex-col justify-center transition-[opacity,translate,scale] duration-500 ease-ak',
                active === i ? 'opacity-100' : 'pointer-events-none scale-[0.97] opacity-0',
                active < i && 'translate-y-6',
                active > i && '-translate-y-6',
              )}
            >
              <div className="overflow-hidden rounded-lg border border-hairline bg-canvas shadow-modal">
                <Show />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
