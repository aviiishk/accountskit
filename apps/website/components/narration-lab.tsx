'use client';
import { ArrowRight, CircleHelp, Landmark, UserRound } from 'lucide-react';
import { useRef, useState } from 'react';
import { cx } from '@accountskit/ui';
import { loadNaming, type Named } from '@/lib/party';
import { TRY } from '@/lib/sample';

type Answer = { state: 'ready'; named: Named } | { state: 'failed' };
/** Visitors type a narration and see the ledger that Statement to Tally's own code gives it. Nothing is sent. */
export function NarrationLab() {
  const [text, setText] = useState(TRY[0]!);
  // The first answer is written here so that the page is complete before the tool's code arrives.
  const [answer, setAnswer] = useState<Answer>({ state: 'ready', named: { party: 'Annapurna Stores' } });
  const latest = useRef('');
  const ask = async (value: string) => {
    setText(value);
    latest.current = value;
    try {
      const name = await loadNaming();
      if (latest.current === value) setAnswer({ state: 'ready', named: name(value) });
    } catch {
      setAnswer({ state: 'failed' });
    }
  };
  const named = answer.state === 'ready' ? answer.named : null;
  const ledger = named?.ledger || named?.party || '';
  const [Icon, note, tone] = !named
    ? [CircleHelp, 'The tool’s code did not load. Reload the page and try again.', 'text-warning-deep']
    : named.ledger
      ? [Landmark, 'A known kind of bank entry', 'text-ink']
      : ledger
        ? [UserRound, 'A party, found in the narration', 'text-ink']
        : [CircleHelp, 'No name in it, so you decide', 'text-warning-deep'];
  return (
    <div className="rounded-lg border border-hairline bg-canvas p-5 shadow-card md:p-8">
      <label htmlFor="narration" className="text-sm font-semibold text-ink">
        A narration from a bank statement
      </label>
      <div className="mt-2 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.5fr)_auto_minmax(0,1fr)] lg:items-center">
        <input
          id="narration"
          value={text}
          onChange={(e) => void ask(e.target.value)}
          maxLength={200}
          spellCheck={false}
          autoComplete="off"
          className="h-16 w-full rounded-sm border border-hairline bg-surface px-4 font-mono text-sm text-ink hover:border-muted-soft"
        />
        <ArrowRight size={22} className="hidden text-primary lg:block" aria-hidden />
        <output
          htmlFor="narration"
          className="flex min-h-16 items-center gap-3 rounded-sm bg-primary-light px-4 py-3"
        >
          <Icon size={22} strokeWidth={1.75} className="shrink-0 text-primary" aria-hidden />
          <span key={ledger + note} className="ak-rise min-w-0">
            <span className={cx('block text-md font-semibold break-words', tone)}>
              {named ? ledger || 'Suspense' : 'No answer'}
            </span>
            <span className="block text-caption text-body">{note}</span>
          </span>
        </output>
      </div>
      <p className="mt-6 text-caption font-bold text-muted">Or try one of these</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {TRY.map((n) => (
          <li key={n} className="max-w-full">
            <button
              type="button"
              aria-pressed={n === text}
              onClick={() => void ask(n)}
              className={cx(
                'min-h-11 max-w-full truncate rounded-full border px-4 font-mono text-[12px] transition-colors duration-150 md:min-h-10',
                n === text
                  ? 'border-primary bg-primary-light text-primary-pressed'
                  : 'border-hairline text-body hover:border-muted-soft',
              )}
            >
              {n}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
