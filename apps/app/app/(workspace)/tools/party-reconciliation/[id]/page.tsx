'use client';
import { SearchX } from 'lucide-react';
import { use, useDeferredValue, useMemo, useState } from 'react';
import {
  formatMinor,
  owes,
  PARTY_ACTIONS,
  PARTY_HINTS,
  PARTY_STATUS_NAMES,
  PARTY_STEP_NAMES,
  partyBridge,
  reconcileParty,
  sumMinor,
  type KeyedPartyEntry,
  type PartyBridge,
  type PartyRow,
  type PartyStatus,
} from '@accountskit/accounting';
import { Button, cx, Dialog, Empty, More, SearchBar } from '@accountskit/ui';
import { NoteForm } from '@/components/assistant/note';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { Shares } from '@/components/assistant/shares';
import { day } from '@/components/save-files';

type Actions = PaperActions<'party-reconciliation'>;
type Show = PartyStatus | 'open' | 'all';
const FILL: Record<PartyStatus, string> = {
  match: 'bg-success',
  possible: 'bg-focus-ring',
  differs: 'bg-warning',
  ours: 'bg-primary',
  theirs: 'bg-ink',
};
const ORDER: PartyStatus[] = ['match', 'possible', 'differs', 'ours', 'theirs'];
const SIGN: Record<PartyStatus, [string, string]> = {
  match: ['✓', 'text-success-deep'],
  possible: ['≈', 'text-primary'],
  differs: ['≠', 'text-warning-deep'],
  ours: ['?', 'text-[#b91c1c]'],
  theirs: ['?', 'text-[#b91c1c]'],
};
/** An amount as it stands in our ledger of the party. */
const side = (n: number) => `${formatMinor(Math.abs(n))} ${n < 0 ? 'Cr' : 'Dr'}`;
const sum = (l: KeyedPartyEntry[]) => sumMinor(l.map((e) => e.amount));

export default function PartyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'party-reconciliation'>
      id={id}
      back="All comparisons"
      note={(p) =>
        `${day(p.data.from)} to ${day(p.data.to)}: ${p.data.ours.source}, compared with ${p.data.theirs.source}`
      }
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

/** From our balance to theirs, written as an accountant would write it. */
function Bridge({ b, party }: { b: PartyBridge; party: string }) {
  const steps = b.steps.filter((s) => s.count);
  return (
    <section
      aria-label="From our balance to theirs"
      className="grid gap-px bg-primary-light overflow-hidden rounded-md border border-hairline lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]"
    >
      <div className="p-5 md:p-6">
        <h2 className="text-sm font-semibold">Our ledger</h2>
        <p className="tnum mt-1 text-xl font-bold text-ink">{formatMinor(Math.abs(b.ours))}</p>
        <p className="text-sm">{owes(b.ours, party)}</p>
      </div>
      <dl className="border-hairline bg-canvas px-5 py-3 max-lg:border-y md:px-6 lg:border-x">
        {steps.length === 0 ? (
          <p className="py-4 text-center text-sm font-semibold text-success-deep">
            Both ledgers have the same balance.
          </p>
        ) : (
          <>
            {steps.map((s) => (
              <div
                key={s.key}
                className="flex items-baseline justify-between gap-4 border-b border-hairline-soft py-2 text-sm"
              >
                <dt>
                  {PARTY_STEP_NAMES[s.key]}{' '}
                  {s.key !== 'opening' && <span className="text-muted">({s.count})</span>}
                </dt>
                <dd className="tnum font-semibold whitespace-nowrap text-ink">{formatMinor(-s.amount)}</dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-4 py-2.5 text-sm font-bold text-ink">
              <dt>Difference, all of it explained</dt>
              <dd className="ak-total tnum py-0.5 whitespace-nowrap">{formatMinor(-b.difference)}</dd>
            </div>
          </>
        )}
      </dl>
      <div className="p-5 md:p-6 lg:text-right">
        <h2 className="text-sm font-semibold">Their ledger</h2>
        <p className="tnum mt-1 text-xl font-bold text-ink">{formatMinor(Math.abs(b.theirs))}</p>
        <p className="text-sm">{owes(b.theirs, party)}</p>
      </div>
    </section>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const rows = useMemo(() => reconcileParty(data), [data]);
  const bridge = useMemo(() => partyBridge(data, rows), [data, rows]);
  const of = (s: PartyStatus) => rows.filter((r) => r.status === s).length;
  const open = rows.length - of('match');
  const [show, setShow] = useState<Show>(open ? 'open' : 'all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const [limit, setLimit] = useState(100);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const amounts = search.replace(/,/g, '');
  const list = rows.filter(
    (r) =>
      (show === 'all' || (show === 'open' ? r.status !== 'match' : r.status === show)) &&
      (!search ||
        [...r.ours, ...r.theirs].some(
          (e) =>
            `${e.text} ${e.ref}`.toLowerCase().includes(search) ||
            (/\d/.test(amounts) && formatMinor(Math.abs(e.amount)).replace(/,/g, '').startsWith(amounts)),
        )),
  );
  const row = rows.find((r) => r.key === chosen);
  // Rows that have been put together since are no longer picked.
  const selected = rows.filter((r) => picked.has(r.key) && (r.status === 'ours' || r.status === 'theirs'));
  const [mine, yours] = [
    selected.flatMap((r) => r.ours.map((e) => e.key)),
    selected.flatMap((r) => r.theirs.map((e) => e.key)),
  ];
  const apart = sum(selected.flatMap((r) => r.ours)) - sum(selected.flatMap((r) => r.theirs));
  return (
    <>
      <Bridge b={bridge} party={data.party} />
      <div className="mt-4">
        <Shares
          label="Entries by result"
          value={show}
          onChange={(k) => {
            setShow(show === k ? 'all' : k);
            setLimit(100);
          }}
          shares={ORDER.map((k) => ({ key: k, label: PARTY_STATUS_NAMES[k], count: of(k), fill: FILL[k] }))}
        />
      </div>
      <div className="mt-6 mb-3 flex flex-wrap items-center gap-3">
        <SearchBar label="Search number, text or amount" value={q} onChange={setQ} />
        <div className="flex gap-1">
          {(
            [
              ['open', `To check (${open})`],
              ['all', `All (${rows.length})`],
            ] as const
          ).map(([k, name]) => (
            <Button
              key={k}
              size="sm"
              variant={show === k ? 'secondary' : 'tertiary'}
              aria-pressed={show === k}
              onClick={() => setShow(k)}
            >
              {name}
            </Button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <Empty icon={SearchX} title={!search && show === 'open' ? 'Everything agrees' : 'No entry matches'}>
          {!search && show === 'open'
            ? 'Each entry stands in both ledgers with the same amount. Export the reconciliation and send it to them.'
            : 'Try another word, amount or result.'}
        </Empty>
      ) : (
        <>
          <div className="overflow-hidden rounded-md border border-hairline bg-canvas shadow-card">
            <div
              aria-hidden
              className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] border-b border-hairline bg-surface text-[13px] font-semibold text-body md:grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)]"
            >
              <span className="px-4 py-2.5">Our ledger</span>
              <span />
              <span className="px-4 py-2.5">Their ledger</span>
            </div>
            <ul aria-label="Entries of both ledgers">
              {list.slice(0, limit).map((r) => (
                <Facing
                  key={r.key}
                  row={r}
                  note={data.notes[r.key]}
                  open={() => setChosen(r.key)}
                  pick={
                    a.locked || (r.status !== 'ours' && r.status !== 'theirs')
                      ? null
                      : {
                          on: picked.has(r.key),
                          set: (on) => {
                            const next = new Set(selected.map((x) => x.key));
                            if (on) next.add(r.key);
                            else next.delete(r.key);
                            setPicked(next);
                          },
                        }
                  }
                />
              ))}
            </ul>
          </div>
          <More more={list.length > limit ? () => setLimit(limit + 200) : null} busy={false} />
        </>
      )}
      {selected.length > 0 && (
        <div
          role="region"
          aria-label="Selected entries"
          className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md border border-hairline bg-canvas p-4 text-sm shadow-pop"
        >
          <span className="tnum min-w-0 flex-1 basis-56">
            {!mine.length || !yours.length ? (
              'Choose entries from both ledgers that belong together.'
            ) : apart ? (
              <>
                They differ by <b className="text-ink">{formatMinor(Math.abs(apart))}</b>. You can put them
                together all the same; the difference stays visible.
              </>
            ) : (
              'Both sides have the same sum.'
            )}
          </span>
          <Button size="sm" variant="tertiary" onClick={() => setPicked(new Set())}>
            Clear
          </Button>
          <Button
            size="sm"
            busy={a.saving}
            disabled={a.saving || !mine.length || !yours.length}
            onClick={async () => {
              if (await a.save({ groups: [...data.groups, { ours: mine, theirs: yours }] }))
                setPicked(new Set());
            }}
          >
            These belong together
          </Button>
        </div>
      )}
      <Dialog
        open={row !== undefined}
        onClose={() => setChosen(null)}
        title={row ? PARTY_STATUS_NAMES[row.status] : ''}
        description={row?.hint && `${PARTY_HINTS[row.hint]}.`}
      >
        {row && <Detail key={row.key + row.status} row={row} close={() => setChosen(null)} {...a} />}
      </Dialog>
    </>
  );
}

/** One line across both ledgers. */
function Facing({
  row: r,
  note,
  open,
  pick,
}: {
  row: PartyRow;
  note: Actions['paper']['data']['notes'][string] | undefined;
  open: () => void;
  pick: { on: boolean; set: (on: boolean) => void } | null;
}) {
  const [sign, tone] = SIGN[r.status];
  const first = (r.ours[0] ?? r.theirs[0])!;
  const name = `${first.ref || first.text || 'Entry'} of ${day(first.date)}`;
  const short = r.status === 'ours' || r.status === 'theirs' ? '' : r.hint && PARTY_HINTS[r.hint];
  const doing = note ? 'Change note' : r.status === 'match' ? 'Details' : 'Decide';
  return (
    <li className={cx('border-b border-hairline-soft last:border-0', pick?.on && 'bg-primary-light')}>
      <div className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)]">
        <Entries list={r.ours} missing="Not in our books" />
        <span className={cx('grid place-items-center border-x border-hairline-soft text-lg font-bold', tone)}>
          <span aria-hidden>{sign}</span>
          <span className="sr-only">{PARTY_STATUS_NAMES[r.status]}</span>
        </span>
        <Entries list={r.theirs} missing="Not in their books" />
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-1.5 text-[13px] md:min-h-9">
        <span className="min-w-0 flex-1 break-words">
          {r.status === 'differs' && (
            <b className="tnum font-semibold text-warning-deep">
              Differs by {formatMinor(Math.abs(r.difference))}.{' '}
            </b>
          )}
          {short && `${short}. `}
          {r.hint === 'opposite' && !short && `${PARTY_HINTS.opposite}. `}
          {note && (
            <span className="text-ink">
              {note.action && <b className="font-semibold">{PARTY_ACTIONS[note.action]}. </b>}
              {note.text}
            </span>
          )}
        </span>
        {pick && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-8">
            <input
              type="checkbox"
              aria-label={`Select ${name}`}
              className="size-4.5 accent-primary"
              checked={pick.on}
              onChange={(e) => pick.set(e.target.checked)}
            />
            <span aria-hidden>Select</span>
          </label>
        )}
        <button
          type="button"
          aria-label={`${doing}: ${name}`}
          onClick={open}
          className="min-h-11 font-semibold text-primary hover:underline md:min-h-8"
        >
          {doing}
        </button>
      </div>
    </li>
  );
}
function Entries({ list, missing }: { list: KeyedPartyEntry[]; missing: string }) {
  if (!list.length)
    return (
      <p className="flex items-center px-4 py-3 text-sm font-semibold text-[#b91c1c]">
        <span>{missing}</span>
      </p>
    );
  return (
    <ul className="min-w-0 space-y-2 px-4 pt-3 pb-1.5 text-sm">
      {list.map((e) => (
        <li key={e.key} className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="min-w-0 break-words">
            <span className="block text-ink">{e.ref || e.text || 'No number'}</span>
            <span className="block text-caption text-muted">
              {day(e.date)}
              {e.ref && e.text && `, ${e.text}`}
            </span>
          </span>
          <span className="tnum font-semibold whitespace-nowrap text-ink">{side(e.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

function Detail({ row, close, paper, locked, saving, save }: Actions & { row: PartyRow; close: () => void }) {
  const { data } = paper;
  const [failed, setFailed] = useState(false);
  const done = (ok: boolean) => (ok ? close() : setFailed(true));
  const [ours, theirs] = [row.ours.map((e) => e.key), row.theirs.map((e) => e.key)];
  const both = ours.length > 0 && theirs.length > 0;
  const apart = async () => {
    const known = new Set(data.rejected.map((p) => p.join('\n')));
    const all = new Set([...ours, ...theirs]);
    const pairs = ours.flatMap((o) => theirs.map((t): [string, string] => [o, t]));
    done(
      await save({
        groups: data.groups.filter((g) => ![...g.ours, ...g.theirs].some((k) => all.has(k))),
        rejected: [...data.rejected, ...pairs.filter((p) => !known.has(p.join('\n')))],
      }),
    );
  };
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ['Our ledger', row.ours],
            ['Their ledger', row.theirs],
          ] as const
        ).map(([name, list]) => (
          <section key={name} aria-label={name} className="rounded-sm bg-surface p-3.5 text-sm">
            <h3 className="mb-2 text-[13px] font-semibold text-body">{name}</h3>
            {list.length === 0 && <p>Missing</p>}
            <ul className="space-y-2.5">
              {list.map((e) => (
                <li key={e.key} className="break-words">
                  <b className="tnum block font-semibold text-ink">{side(e.amount)}</b>
                  <span className="block text-ink">{[e.ref, e.text].filter(Boolean).join(', ')}</span>
                  <span className="text-caption text-body">{day(e.date)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {both && row.difference !== 0 && (
        <p className="tnum text-sm">
          Difference: <b className="text-ink">{formatMinor(Math.abs(row.difference))}</b>
        </p>
      )}
      {!locked && row.status === 'possible' && (
        <div className="rounded-md border border-hairline p-4">
          <p className="mb-3 text-sm text-ink">Do these belong together?</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={saving}
              onClick={async () => done(await save({ groups: [...data.groups, { ours, theirs }] }))}
            >
              Yes, they do
            </Button>
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => void apart()}>
              No, keep them apart
            </Button>
          </div>
        </div>
      )}
      <NoteForm
        actions={PARTY_ACTIONS}
        old={data.notes[row.key]}
        locked={locked}
        saving={saving}
        failed={failed}
        save={async (note) => {
          const { [row.key]: _old, ...rest } = data.notes;
          done(await save({ notes: note ? { ...rest, [row.key]: note } : rest }));
        }}
      >
        {!locked && both && row.status !== 'possible' && (
          <Button
            size="sm"
            variant="tertiary"
            className="mr-auto"
            disabled={saving}
            onClick={() => void apart()}
          >
            Take apart
          </Button>
        )}
      </NoteForm>
    </div>
  );
}
