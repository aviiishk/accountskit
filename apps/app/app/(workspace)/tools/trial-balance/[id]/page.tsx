'use client';
import { CheckCheck, ChevronRight } from 'lucide-react';
import { use, useMemo, useState } from 'react';
import {
  differenceHints,
  formatMinor,
  reviewTrial,
  TRIAL_ACTIONS,
  TRIAL_FINDINGS,
  TRIAL_PARTS,
  trialGroups,
  trialTotals,
  type TrialAction,
  type TrialFinding,
  type TrialFindingKind,
  type TrialGroup,
  type TrialPart,
} from '@accountskit/accounting';
import { Alert, Button, cx, Empty, Input, MiniSelect, More } from '@accountskit/ui';
import { count } from '@/components/assistant/one-file';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { day } from '@/components/save-files';

type Actions = PaperActions<'trial-balance'>;

export default function TrialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'trial-balance'>
      id={id}
      back="All reviews"
      note={(p) => `${count(p.data.lines.length, 'ledger')} from ${p.data.source}, as of ${day(p.data.asOf)}`}
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { lines, notes } = a.paper.data;
  const totals = useMemo(() => trialTotals(lines), [lines]);
  const hints = useMemo(() => differenceHints(lines, totals.difference), [lines, totals.difference]);
  const groups = useMemo(() => trialGroups(lines), [lines]);
  const found = useMemo(() => reviewTrial(lines), [lines]);
  const agrees = totals.difference === 0;
  return (
    <>
      <section
        aria-label="Debit and credit"
        className="overflow-hidden rounded-md border border-hairline bg-canvas shadow-card"
      >
        <dl className="tnum grid grid-cols-2 md:grid-cols-[1fr_auto_1fr]">
          <div className="p-5 md:p-6">
            <dt className="text-sm">Debit</dt>
            <dd className="mt-1 text-md font-bold whitespace-nowrap text-ink sm:text-xl md:text-2xl">
              {formatMinor(totals.debit)}
            </dd>
          </div>
          <div
            className={cx(
              'order-last flex flex-col justify-center px-5 py-4 text-center max-md:col-span-2 md:order-none md:min-w-56 md:px-8',
              agrees ? 'bg-success-pale text-success-deep' : 'bg-warning-pale text-warning-deep',
            )}
          >
            <dt className="text-sm font-semibold">{agrees ? 'Both sides agree' : 'They differ by'}</dt>
            {!agrees && <dd className="text-lg font-bold">{formatMinor(Math.abs(totals.difference))}</dd>}
          </div>
          <div className="p-5 text-right md:p-6">
            <dt className="text-sm">Credit</dt>
            <dd className="mt-1 text-md font-bold whitespace-nowrap text-ink sm:text-xl md:text-2xl">
              {formatMinor(totals.credit)}
            </dd>
          </div>
        </dl>
        {hints.length > 0 && (
          <div className="border-t border-hairline px-5 py-4 text-sm md:px-6">
            <h2 className="font-semibold">Where to look first</h2>
            <ul className="mt-1.5 max-w-3xl list-disc space-y-1 pl-5">
              {hints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <div className="mt-8 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
        <Questions found={found} {...a} />
        <Statement
          groups={groups}
          parts={totals.parts}
          surplus={totals.surplus}
          flagged={flagged(found, notes)}
        />
      </div>
    </>
  );
}
/** Ledgers with a question that nobody has answered. */
const flagged = (found: TrialFinding[], notes: Actions['paper']['data']['notes']) =>
  new Set(found.filter((f) => !notes[f.key]).map((f) => f.line.name));

function Questions({ found, ...a }: Actions & { found: TrialFinding[] }) {
  const { notes } = a.paper.data;
  const [kind, setKind] = useState<TrialFindingKind | 'all'>('all');
  const [limit, setLimit] = useState(30);
  const open = found.filter((f) => !notes[f.key]).length;
  const kinds = (Object.keys(TRIAL_FINDINGS) as TrialFindingKind[]).filter((k) =>
    found.some((f) => f.kind === k),
  );
  const list = found.filter((f) => kind === 'all' || f.kind === kind);
  if (!found.length)
    return (
      <Empty icon={CheckCheck} title="No balance stands out">
        Each balance is on its usual side, and nothing is left in suspense.
      </Empty>
    );
  return (
    <section aria-labelledby="questions" className="min-w-0">
      <div className="mb-3 flex items-end justify-between gap-4 max-sm:flex-wrap">
        <div className="min-w-0">
          <h2 id="questions" className="text-base font-semibold">
            {open ? `${count(open, 'question')} to answer` : 'Each question has an answer'}
          </h2>
          <p className="text-sm text-muted">An unusual balance is not always wrong. You know the reasons.</p>
        </div>
        {kinds.length > 1 && (
          <MiniSelect
            label="Kind of question"
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="all">All questions ({found.length})</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {TRIAL_FINDINGS[k]} ({found.filter((f) => f.kind === k).length})
              </option>
            ))}
          </MiniSelect>
        )}
      </div>
      <ol className="divide-y divide-hairline border-y border-hairline">
        {list.slice(0, limit).map((f) => (
          <Question key={f.key} f={f} {...a} />
        ))}
      </ol>
      <More more={list.length > limit ? () => setLimit(limit + 50) : null} busy={false} />
    </section>
  );
}

function Question({ f, paper, locked, saving, save }: Actions & { f: TrialFinding }) {
  const { notes } = paper.data;
  const old = notes[f.key];
  const [edit, setEdit] = useState(false);
  const [action, setAction] = useState<TrialAction | null>(old?.action ?? null);
  const [text, setText] = useState(old?.text ?? '');
  const [failed, setFailed] = useState(false);
  const put = async (note: { action: TrialAction | null; text: string } | null) => {
    const { [f.key]: _old, ...rest } = notes;
    const ok = await save({ notes: note ? { ...rest, [f.key]: note } : rest });
    setFailed(!ok);
    if (!ok) return;
    setEdit(false);
    if (!note) {
      setAction(null);
      setText('');
    }
  };
  const n = f.line.closing ?? 0;
  const id = `q-${f.key.replace(/[^a-z0-9]+/gi, '-')}`;
  return (
    <li aria-labelledby={id} className="py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 id={id} className="min-w-0 text-md font-semibold break-words">
          {f.line.name}
        </h3>
        <span className="tnum text-md font-bold text-ink">
          {formatMinor(Math.abs(n))} {n > 0 ? 'Dr' : 'Cr'}
        </span>
      </div>
      <p className="mt-0.5 text-[13px] text-muted">
        {TRIAL_FINDINGS[f.kind]}
        {(f.line.group || f.line.main) && `, in ${f.line.group || f.line.main}`}
      </p>
      <p className="mt-2 max-w-2xl text-sm text-pretty">
        <span className="text-ink">{f.text}</span> {f.maybe}
      </p>
      {old && !edit ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-3 border-success pl-3 text-sm">
          <span className="min-w-0 break-words">
            {old.action && <b className="text-ink">{TRIAL_ACTIONS[old.action]}. </b>}
            {old.text}
          </span>
          {!locked && (
            <button
              type="button"
              className="min-h-11 font-semibold text-primary hover:underline md:min-h-8"
              onClick={() => setEdit(true)}
              aria-label={`Change the answer for ${f.line.name}`}
            >
              Change
            </button>
          )}
        </div>
      ) : (
        !locked && (
          <div className="mt-3">
            <div
              role="group"
              aria-label={`Answer for ${f.line.name}`}
              className="inline-flex max-w-full divide-hairline overflow-hidden rounded-sm border border-hairline bg-canvas max-sm:flex-col max-sm:divide-y sm:divide-x"
            >
              {(Object.keys(TRIAL_ACTIONS) as TrialAction[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={action === k}
                  onClick={() => setAction(action === k ? null : k)}
                  className={cx(
                    'min-h-11 px-3.5 text-left text-[13px] font-semibold text-ink transition-colors duration-150 -outline-offset-2 hover:bg-surface-sunken md:min-h-9',
                    action === k && 'bg-primary-light! text-primary-pressed!',
                  )}
                >
                  {TRIAL_ACTIONS[k]}
                </button>
              ))}
            </div>
            {(action || edit) && (
              <form
                className="ak-rise mt-3 flex max-w-2xl flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void put(action || text.trim() ? { action, text: text.trim() } : null);
                }}
              >
                <div className="min-w-0 flex-1 basis-64">
                  <Input
                    label={
                      action === 'ask' ? 'What do you want to know?' : 'Reason, for whoever reads this later'
                    }
                    value={text}
                    maxLength={500}
                    onChange={(e) => setText(e.target.value)}
                  />
                </div>
                <Button size="sm" type="submit" busy={saving} disabled={saving}>
                  Save
                </Button>
                {edit && (
                  <Button size="sm" variant="tertiary" disabled={saving} onClick={() => void put(null)}>
                    Remove the answer
                  </Button>
                )}
              </form>
            )}
            {failed && (
              <div className="mt-3">
                <Alert tone="danger">This was not saved. The top of the page says why.</Alert>
              </div>
            )}
          </div>
        )
      )}
    </li>
  );
}

const Sides = ({ n, strong }: { n: number; strong?: boolean }) => (
  <>
    {[n > 0, n < 0].map((here, i) => (
      <span
        key={i}
        className={cx(
          'tnum text-right whitespace-nowrap text-ink',
          strong && 'font-semibold',
          !here && 'max-sm:hidden',
        )}
      >
        {here && (
          <>
            {formatMinor(Math.abs(n))}
            <span className="sm:sr-only"> {i ? 'Cr' : 'Dr'}</span>
          </>
        )}
      </span>
    ))}
  </>
);
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem]';

/** The trial balance itself, as a sheet of the ledger. A group opens to show its ledgers. */
function Statement({
  groups,
  parts,
  surplus,
  flagged: marked,
}: {
  groups: TrialGroup[];
  parts: Record<TrialPart, number>;
  surplus: number;
  flagged: Set<string>;
}) {
  const debit = groups.flatMap((g) => g.lines).reduce((n, l) => n + Math.max(0, l.closing ?? 0), 0);
  const credit = groups.flatMap((g) => g.lines).reduce((n, l) => n + Math.max(0, -(l.closing ?? 0)), 0);
  return (
    <section
      aria-label="The trial balance"
      className="min-w-0 rounded-md border border-hairline bg-canvas text-sm shadow-card"
    >
      <div className={cx(COLUMNS, 'rounded-t-[11px] bg-primary-light border-b border-hairline px-4 py-3')}>
        <h2 className="text-sm font-semibold">Trial balance</h2>
        <span className="text-right font-semibold text-ink max-sm:hidden">Debit</span>
        <span className="text-right font-semibold text-ink max-sm:hidden">Credit</span>
      </div>
      {(Object.keys(TRIAL_PARTS) as TrialPart[]).map((p) => {
        const list = groups.filter((g) => g.part === p);
        if (!list.length) return null;
        return (
          <div key={p} className="border-b border-hairline pb-2">
            <h3 className={cx(COLUMNS, 'px-4 pt-3 pb-1 text-sm font-bold')}>
              <span>{TRIAL_PARTS[p]}</span>
              <Sides n={parts[p]} strong />
            </h3>
            {list.map((g) => {
              const open = g.lines.filter((l) => marked.has(l.name)).length;
              return (
                <details key={g.name} className="group">
                  <summary
                    className={cx(
                      COLUMNS,
                      'min-h-11 cursor-pointer list-none items-center px-4 py-1.5 -outline-offset-2 hover:bg-surface md:min-h-8',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <ChevronRight
                        size={14}
                        aria-hidden
                        className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-90"
                      />
                      <span className="min-w-0 break-words">{g.name}</span>
                      {open > 0 && (
                        <span className="rounded-[3px] bg-warning-pale px-1.5 text-caption font-semibold whitespace-nowrap text-warning-deep">
                          {open}
                          <span className="sr-only"> to answer</span>
                        </span>
                      )}
                    </span>
                    <Sides n={g.total} />
                  </summary>
                  <ul className="border-y border-hairline-soft bg-surface py-1">
                    {g.lines.slice(0, 200).map((l) => (
                      <li key={l.name} className={cx(COLUMNS, 'px-4 py-1 text-[13px]')}>
                        <span
                          className={cx(
                            'min-w-0 pl-5 break-words',
                            marked.has(l.name) && 'font-semibold text-warning-deep',
                          )}
                        >
                          {l.name}
                        </span>
                        <Sides n={l.closing ?? 0} />
                      </li>
                    ))}
                    {g.lines.length > 200 && (
                      <li className="px-4 py-1 pl-9 text-[13px]">
                        And {(g.lines.length - 200).toLocaleString('en-IN')} more. All are in the export.
                      </li>
                    )}
                  </ul>
                </details>
              );
            })}
          </div>
        );
      })}
      <div className={cx(COLUMNS, 'px-4 py-3 font-bold text-ink')}>
        <span className="py-1 max-sm:row-span-2">Total</span>
        <span className="ak-total tnum py-1 text-right">
          {formatMinor(debit)}
          <span className="sm:sr-only"> Dr</span>
        </span>
        <span className="ak-total tnum py-1 text-right max-sm:mt-1.5 max-sm:border-t-0!">
          {formatMinor(credit)}
          <span className="sm:sr-only"> Cr</span>
        </span>
      </div>
      <p className="border-t border-hairline px-4 py-3 text-[13px]">
        {surplus < 0 ? 'Expenses are above income by ' : 'Income is above expenses by '}
        <b className="tnum text-ink">{formatMinor(Math.abs(surplus))}</b>, before closing stock and year-end
        entries.
      </p>
    </section>
  );
}
