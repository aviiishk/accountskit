'use client';
import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@accountskit/ui';
import { before, money, OPENING, ROWS } from '@/lib/sample';

const LAST = ROWS.length;
/** One beat for each row, long enough to read the sum. */
const BEAT = 900;

/**
 * The product's idea, played once: each row of a sample statement is summed, ticked and becomes a voucher.
 * The server sends the finished picture. It is held back only where scripts run and motion is welcome, and CSS shows
 * it after a few seconds if the script never starts.
 */
export function HeroDemo() {
  const box = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<number | null>(null);
  const done = step === null || step >= LAST;
  useEffect(() => {
    if (step !== null) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        seen.disconnect();
        setStep(0);
      },
      { threshold: 0.25 },
    );
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [step]);
  useEffect(() => {
    if (step === null || step >= LAST) return;
    const t = setTimeout(() => setStep(step + 1), step ? BEAT : 600);
    return () => clearTimeout(t);
  }, [step]);

  const at = step === null ? LAST : step;
  const row = ROWS[Math.max(0, Math.min(at, LAST) - 1)]!;
  const shown = (i: number) => cx('demo-item', (step === null ? 'demo-wait' : i < at) && 'demo-on');
  return (
    <div ref={box}>
      <div
        role="img"
        aria-label={`A made-up statement of ${LAST} rows. Each balance is checked against the one before it, every row matches, and each row becomes a Tally voucher.`}
        className="overflow-hidden rounded-lg border border-hairline bg-canvas text-left shadow-modal"
      >
        <div aria-hidden className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className="flex h-12 items-center justify-between border-b border-hairline bg-surface px-4 text-caption font-bold text-muted md:px-6">
              <span>Bank statement</span>
              <span className="tnum font-normal">
                Opening<span className="max-sm:hidden"> balance</span> {money(OPENING)}
              </span>
            </div>
            <div className="relative">
              <span
                className="absolute inset-x-0 top-0 h-13 bg-primary-light transition-[translate,opacity] duration-300 ease-ak"
                style={{ translate: `0 ${Math.max(0, at - 1) * 100}%`, opacity: at > 0 && !done ? 1 : 0 }}
              />
              {ROWS.map((r, i) => (
                <div
                  key={i}
                  className="relative grid h-13 grid-cols-[minmax(0,1fr)_4.1rem_4.4rem_1.1rem] items-center gap-1.5 border-b border-hairline-soft px-4 text-[12px] last:border-0 sm:grid-cols-[minmax(0,1fr)_5.2rem_5.6rem_1.25rem] sm:gap-2 sm:text-sm md:grid-cols-[3.6rem_minmax(0,1fr)_6rem_6.5rem_1.25rem] md:gap-4 md:px-6"
                >
                  <span className="hidden text-muted md:block">{r.date}</span>
                  <span className="truncate font-mono text-[11px] text-body sm:text-[12px]">
                    {r.narration}
                  </span>
                  <span className="tnum text-right text-ink">
                    {r.amount < 0 ? '−' : '+'}
                    {money(r.amount)}
                  </span>
                  <span className="tnum text-right font-semibold text-ink">{money(r.balance)}</span>
                  <Check size={17} strokeWidth={3} className={cx('text-success-deep', shown(i))} />
                </div>
              ))}
            </div>
          </div>
          <div className="min-w-0 border-hairline bg-surface max-lg:border-t lg:border-l">
            <div className="flex h-12 items-center justify-between border-b border-hairline px-4 text-caption font-bold text-muted md:px-6">
              <span>Tally vouchers</span>
              <span className="tnum font-normal">
                {Math.min(at, LAST)} of {LAST}
              </span>
            </div>
            <div>
              {ROWS.map((r, i) => (
                <div
                  key={i}
                  className={cx(
                    'flex h-13 items-center gap-3 border-b border-hairline-soft px-4 text-sm last:border-0 md:px-6',
                    shown(i),
                  )}
                >
                  <ArrowRight size={15} className="shrink-0 text-primary" />
                  <span
                    className={cx(
                      'min-w-0 flex-1 truncate font-semibold',
                      r.ledger === 'Suspense' ? 'text-warning-deep' : 'text-ink',
                    )}
                  >
                    {r.ledger}
                  </span>
                  <span className="w-16 text-caption text-muted max-[359px]:hidden">{r.type}</span>
                  <span className="tnum w-20 text-right">{money(r.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div
          aria-hidden
          className="flex min-h-14 items-center justify-between gap-4 border-t border-hairline px-4 text-caption sm:text-sm md:px-6"
        >
          {done ? (
            <span className="flex items-center gap-2 font-semibold text-success-deep">
              <Check size={17} strokeWidth={3} /> Balanced, {LAST} of {LAST} rows match
            </span>
          ) : (
            <span className="tnum text-body">
              {at > 0 ? (
                <>
                  {money(before(at - 1))} {row.amount < 0 ? '−' : '+'} {money(row.amount)} ={' '}
                  <b className="text-ink">{money(row.balance)}</b>
                </>
              ) : (
                'Reading the statement'
              )}
            </span>
          )}
        </div>
      </div>
      <div className="mt-3 flex min-h-11 items-center justify-between gap-4 text-caption text-body sm:text-sm">
        <span>A made-up statement. Unclear rows go to Suspense for you to decide.</span>
        <button
          type="button"
          onClick={() => setStep(0)}
          disabled={!done}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary-pressed hover:underline disabled:text-body disabled:no-underline"
        >
          <RotateCcw size={15} aria-hidden /> Play again
        </button>
      </div>
    </div>
  );
}
