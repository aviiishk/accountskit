'use client';
import { ArrowLeft, ArrowRight, CheckCheck, Equal, EqualNot } from 'lucide-react';
import { use, useMemo, useState } from 'react';
import {
  DUPLICATE_LEVELS,
  duplicateState,
  duplicateTotals,
  findDuplicates,
  formatMinor,
  type DuplicateLevel,
  type DuplicatePair,
  type DuplicateState,
  type ListedInvoice,
} from '@accountskit/accounting';
import { Alert, Badge, Button, cx, Empty, Segmented, Textarea, type Tone } from '@accountskit/ui';
import { count } from '@/components/assistant/one-file';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { day } from '@/components/save-files';

type Actions = PaperActions<'duplicate-invoices'>;
const LEVEL: Record<DuplicateLevel, Tone> = { exact: 'danger', likely: 'warning', look: 'neutral' };
const STATE: Record<DuplicateState, string> = {
  open: 'Not decided',
  duplicate: 'Duplicate',
  separate: 'Two invoices',
};

export default function DuplicatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'duplicate-invoices'>
      id={id}
      back="All checks"
      note={(p) => `${count(p.data.docs.length, 'invoice')} from ${p.data.source}`}
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const pairs = useMemo(() => findDuplicates(data.docs, data.days), [data.docs, data.days]);
  const totals = duplicateTotals(data.docs, pairs, data.choices);
  const [show, setShow] = useState<'open' | 'decided' | 'all'>(totals.open ? 'open' : 'all');
  const [chosen, setChosen] = useState<string | null>(null);
  if (!pairs.length)
    return (
      <Empty icon={CheckCheck} title="No two invoices look alike">
        {count(data.docs.length, 'invoice was', 'invoices were')} compared by party, number, amount and date.
      </Empty>
    );
  const list = pairs.filter(
    (p) => show === 'all' || (duplicateState(p, data.choices) === 'open') === (show === 'open'),
  );
  // The chosen pair stays in view after its decision, even when it leaves the list.
  const pair = pairs.find((p) => p.key === chosen) ?? list[0] ?? pairs[0]!;
  const at = pairs.indexOf(pair);
  const buyer = data.side === 'purchase';
  return (
    <>
      <p className="mb-5 max-w-3xl text-md text-pretty">
        {totals.open ? (
          <>
            <b className="text-ink">{count(totals.open, 'pair')}</b> to decide.{' '}
            {buyer ? 'If each is a duplicate, you would pay ' : 'If each is a duplicate, your sales are '}
            <b className="tnum text-ink">{formatMinor(totals.openAmount)}</b> {buyer ? 'twice' : 'too high'}.
          </>
        ) : (
          <b className="text-ink">Each pair is decided.</b>
        )}{' '}
        {totals.confirmed > 0 && (
          <>
            Confirmed so far: {count(totals.confirmed, 'duplicate')},{' '}
            <b className="tnum text-ink">{formatMinor(totals.confirmedAmount)}</b>.
          </>
        )}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
        <Compare
          key={pair.key}
          pair={pair}
          at={at}
          of={pairs.length}
          go={(n) => setChosen(pairs[at + n]!.key)}
          next={() => {
            const open = (p: DuplicatePair) => p !== pair && duplicateState(p, data.choices) === 'open';
            const p = pairs.slice(at + 1).find(open) ?? pairs.find(open);
            setChosen(p?.key ?? pair.key);
          }}
          {...a}
        />
        <section aria-label="Pairs" className="min-w-0 lg:order-first">
          <Segmented
            label="Show"
            value={show}
            options={[
              ['open', `To decide (${totals.open})`],
              ['decided', `Decided (${pairs.length - totals.open})`],
              ['all', 'All'],
            ]}
            onChange={(v) => {
              setShow(v);
              setChosen(null);
            }}
          />
          {list.length === 0 ? (
            <p className="mt-4 text-sm">
              {show === 'open' ? 'Nothing is left to decide.' : 'No pair is decided yet.'}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-hairline-soft overflow-hidden rounded-md border border-hairline bg-canvas shadow-card lg:max-h-[620px] lg:overflow-y-auto">
              {list.map((p) => {
                const state = duplicateState(p, data.choices);
                return (
                  <li key={p.key}>
                    <button
                      type="button"
                      aria-current={p === pair || undefined}
                      onClick={() => setChosen(p.key)}
                      className={cx(
                        'block w-full border-l-3 px-4 py-3 text-left text-sm transition-colors duration-150 -outline-offset-2',
                        p === pair
                          ? 'border-primary bg-primary-light'
                          : 'border-transparent hover:bg-surface',
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <b className="min-w-0 truncate font-semibold text-ink">
                          {p.second.name || 'No party'}
                        </b>
                        <span className="tnum font-semibold text-ink">{formatMinor(p.second.total)}</span>
                      </span>
                      <span className="mt-0.5 flex items-baseline justify-between gap-3 text-[13px]">
                        <span className="min-w-0 truncate">
                          {p.first.number === p.second.number
                            ? p.second.number
                            : `${p.first.number || 'None'} / ${p.second.number || 'None'}`}
                        </span>
                        <span
                          className={cx(
                            'whitespace-nowrap',
                            state === 'open' ? 'text-body' : 'font-semibold text-primary-pressed',
                          )}
                        >
                          {state === 'open' ? DUPLICATE_LEVELS[p.level] : STATE[state]}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function Compare({
  pair,
  at,
  of,
  go,
  next,
  paper,
  locked,
  saving,
  save,
}: Actions & { pair: DuplicatePair; at: number; of: number; go: (n: -1 | 1) => void; next: () => void }) {
  const { choices } = paper.data;
  const old = choices[pair.key];
  const [text, setText] = useState(old?.text ?? '');
  const [failed, setFailed] = useState(false);
  const decide = async (to: 'duplicate' | 'separate' | null) => {
    const { [pair.key]: _old, ...rest } = choices;
    const ok = await save({ choices: to ? { ...rest, [pair.key]: { do: to, text: text.trim() } } : rest });
    setFailed(!ok);
    // A new decision goes on to the next pair. A changed one stays, to be seen.
    if (ok && to && !old) next();
  };
  const { first: x, second: y, same } = pair;
  const fields: [string, (d: ListedInvoice) => string, 'same' | 'near' | 'different'][] = [
    ['Party', (d) => d.name || 'None', same.includes('party') ? 'same' : 'different'],
    ['GSTIN', (d) => d.gstin || 'Not in the file', same.includes('gstin') ? 'same' : 'different'],
    [
      'Number',
      (d) => d.number || 'None',
      same.includes('number') ? 'same' : same.includes('alike') ? 'near' : 'different',
    ],
    [
      'Date',
      (d) => (d.date ? day(d.date) : 'None'),
      same.includes('date') ? 'same' : same.includes('near') ? 'near' : 'different',
    ],
    ['Total', (d) => formatMinor(d.total), same.includes('amount') ? 'same' : 'different'],
  ];
  const shown = fields.filter(([k]) => k !== 'GSTIN' || x.gstin || y.gstin);
  return (
    <section
      aria-label="The two invoices"
      className="min-w-0 rounded-md border border-hairline bg-canvas shadow-card"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hairline px-4 py-3 md:px-6">
        <Badge tone={LEVEL[pair.level]}>{DUPLICATE_LEVELS[pair.level]}</Badge>
        <p className="min-w-0 flex-1 basis-60 text-sm text-ink">{pair.why}</p>
        <div className="flex items-center gap-1 text-[13px]">
          <Button size="sm" variant="tertiary" aria-label="Pair before" disabled={!at} onClick={() => go(-1)}>
            <ArrowLeft size={16} aria-hidden />
          </Button>
          <span className="tnum whitespace-nowrap">
            {at + 1} of {of}
          </span>
          <Button
            size="sm"
            variant="tertiary"
            aria-label="Next pair"
            disabled={at === of - 1}
            onClick={() => go(1)}
          >
            <ArrowRight size={16} aria-hidden />
          </Button>
        </div>
      </div>
      <div className="p-4 md:p-6">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
          <caption className="sr-only">What agrees between the two invoices</caption>
          <colgroup>
            <col className="max-sm:hidden sm:w-20" />
            <col />
            <col className="w-10 md:w-14" />
            <col />
          </colgroup>
          <thead>
            <tr>
              <td className="max-sm:hidden" />
              {[x, null, y].map((d, i) =>
                d ? (
                  <th
                    key={i}
                    scope="col"
                    className="rounded-t-sm bg-primary-light border border-hairline px-3 py-2 text-left font-normal text-body md:px-4"
                  >
                    <span className="block font-semibold text-ink">
                      {i ? 'Entered again' : 'Entered first'}
                    </span>
                    Row {d.row.toLocaleString('en-IN')}
                  </th>
                ) : (
                  <td key={i} />
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map(([label, of, is], n) => {
              const slip = cx(
                'border-x border-b px-3 py-2.5 align-top break-words text-ink md:px-4',
                n === shown.length - 1
                  ? 'rounded-b-sm border-hairline'
                  : 'border-x-hairline border-b-hairline-soft',
                is === 'different' && 'bg-warning-pale',
                label === 'Total' && 'tnum text-md font-bold',
              );
              return (
                <tr key={label}>
                  <th
                    scope="row"
                    className="py-2.5 pr-3 text-left align-top font-normal text-muted max-sm:hidden"
                  >
                    {label}
                  </th>
                  <td className={slip}>
                    <span className="block text-caption text-muted sm:hidden">{label}</span>
                    {of(x)}
                  </td>
                  <td className="text-center align-middle">
                    {is === 'different' ? (
                      <EqualNot size={18} className="mx-auto text-warning-deep" aria-hidden />
                    ) : is === 'near' ? (
                      <span className="text-lg leading-none font-bold text-primary" aria-hidden>
                        ≈
                      </span>
                    ) : (
                      <Equal size={18} className="mx-auto text-success-deep" aria-hidden />
                    )}
                    <span className="sr-only">
                      {is === 'near' ? 'almost the same' : is === 'same' ? 'the same' : 'different'}
                    </span>
                  </td>
                  <td className={slip}>
                    <span className="block text-caption text-muted sm:hidden">{label}</span>
                    {of(y)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-6 space-y-4">
          {(!locked || old?.text) && (
            <Textarea
              label="Note"
              rows={2}
              maxLength={500}
              value={text}
              disabled={locked}
              placeholder="For example: Second copy came by e-mail"
              onChange={(e) => setText(e.target.value)}
            />
          )}
          {failed && <Alert tone="danger">This was not saved. The top of the page says why.</Alert>}
          {old && (
            <p className="text-sm">
              Decided:{' '}
              <b className="text-ink">
                {old.do === 'duplicate'
                  ? 'one invoice, entered twice. The second entry is left out of the export.'
                  : 'two separate invoices.'}
              </b>
            </p>
          )}
          {!locked && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={saving || (old?.do === 'duplicate' && old.text === text.trim())}
                onClick={() => void decide('duplicate')}
              >
                One invoice, entered twice
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={saving || (old?.do === 'separate' && old.text === text.trim())}
                onClick={() => void decide('separate')}
              >
                Two separate invoices
              </Button>
              {old && (
                <Button size="sm" variant="tertiary" disabled={saving} onClick={() => void decide(null)}>
                  Undo the decision
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
