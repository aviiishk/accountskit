'use client';
import { SearchX } from 'lucide-react';
import { use, useDeferredValue, useMemo, useState } from 'react';
import {
  BANK_ACTIONS,
  BANK_HINTS,
  BANK_STATUS_NAMES,
  bankNote,
  bankStatement,
  formatMinor,
  reconcileBank,
  type BankRow,
  type BankStatus,
  type KeyedEntry,
} from '@accountskit/accounting';
import {
  Alert,
  Badge,
  Button,
  Confirm,
  Dialog,
  Empty,
  MiniSelect,
  More,
  Panel,
  SearchBar,
  StatCell,
  StatStrip,
  Table,
  Td,
  type Tone,
} from '@accountskit/ui';
import { NoteForm } from '@/components/assistant/note';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { day } from '@/components/save-files';

type Actions = PaperActions<'bank-reconciliation'>;
const TONES: Record<BankStatus, Tone> = {
  match: 'success',
  possible: 'info',
  bank: 'danger',
  books: 'warning',
};
type Show = BankStatus | 'open' | 'all';
const sum = (l: KeyedEntry[]) => l.reduce((n, e) => n + e.amount, 0);

export default function BankReconciliationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'bank-reconciliation'>
      id={id}
      back="All reconciliations"
      note={(p) =>
        `${day(p.data.from)} to ${day(p.data.to)}: ${p.data.bank.source}, compared with ${p.data.books.source}`
      }
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const rows = useMemo(() => reconcileBank(data), [data]);
  const s = useMemo(() => bankStatement(data, rows), [data, rows]);
  const totals: Record<BankStatus, number> = { match: 0, possible: 0, bank: 0, books: 0 };
  for (const r of rows) totals[r.status]++;
  const open = rows.length - totals.match;

  const [show, setShow] = useState<Show>(open ? 'open' : 'all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const [limit, setLimit] = useState(100);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [ask, setAsk] = useState(false);
  const amounts = search.replace(/,/g, '');
  const list = rows.filter(
    (r) =>
      (show === 'all' || (show === 'open' ? r.status !== 'match' : r.status === show)) &&
      (!search ||
        [...r.bank, ...r.books].some(
          (e) =>
            `${e.text} ${e.ref}`.toLowerCase().includes(search) ||
            (/\d/.test(amounts) && formatMinor(Math.abs(e.amount)).replace(/,/g, '').startsWith(amounts)),
        )),
  );
  const row = rows.find((r) => r.key === chosen);
  // Rows that have been matched since are no longer picked.
  const selected = rows.filter((r) => picked.has(r.key) && (r.status === 'bank' || r.status === 'books'));
  const [bankSum, booksSum] = [sum(selected.flatMap((r) => r.bank)), sum(selected.flatMap((r) => r.books))];
  const group = (r: BankRow) => ({ bank: r.bank.map((e) => e.key), books: r.books.map((e) => e.key) });
  const amount = (r: BankRow) => formatMinor(sum(r.bank.length ? r.bank : r.books));
  return (
    <>
      <StatStrip label="Result">
        <StatCell label="Matched" value={totals.match} note={`of ${rows.length.toLocaleString('en-IN')}`} />
        <StatCell label="To check" value={open} />
        <StatCell label="Balance in the books" value={formatMinor(s.books)} />
        <StatCell label="Balance on the statement" value={formatMinor(s.bank)} />
        <StatCell label="Unexplained" value={formatMinor(s.difference)} />
      </StatStrip>
      {s.difference !== 0 && (
        <div className="mt-4">
          <Alert
            tone="warning"
            title={`${formatMinor(Math.abs(s.difference))} cannot be explained by these days`}
          >
            The two balances were already different on the evening before {day(data.from)}, and the entries
            brought along from before do not explain it. Bring along the last reconciliation, or check both
            opening balances, under Change files.
          </Alert>
        </div>
      )}
      <Panel title="Reconciliation statement" className="mt-6">
        <dl className="max-w-2xl text-sm">
          <Line name={`Balance in the books on ${day(data.to)}`} value={s.books} strong />
          <Line
            name="Paid in the books, not yet at the bank"
            value={-s.unpaid.total}
            n={s.unpaid.entries.length}
          />
          <Line
            name="Received in the books, not yet at the bank"
            value={-s.uncleared.total}
            n={s.uncleared.entries.length}
          />
          <Line
            name="Received at the bank, not in the books"
            value={s.bankIn.total}
            n={s.bankIn.entries.length}
          />
          <Line
            name="Paid by the bank, not in the books"
            value={s.bankOut.total}
            n={s.bankOut.entries.length}
          />
          <Line name="Calculated balance at the bank" value={s.calculated} strong />
          <Line name="Balance on the statement" value={s.bank} strong />
        </dl>
      </Panel>
      <div className="mt-6 mb-4 flex flex-wrap items-center gap-3">
        <SearchBar label="Search text, reference or amount" value={q} onChange={setQ} />
        <MiniSelect
          label="Show"
          value={show}
          onChange={(e) => {
            setShow(e.target.value as Show);
            setLimit(100);
          }}
          className="h-12!"
        >
          <option value="open">To check ({open})</option>
          {(['possible', 'bank', 'books', 'match'] as const).map((k) => (
            <option key={k} value={k}>
              {BANK_STATUS_NAMES[k]} ({totals[k]})
            </option>
          ))}
          <option value="all">All ({rows.length})</option>
        </MiniSelect>
        {!a.locked && totals.possible > 1 && (
          <Button size="sm" variant="tertiary" disabled={a.saving} onClick={() => setAsk(true)}>
            Accept {totals.possible} suggestions
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <Empty icon={SearchX} title={!search && show === 'open' ? 'Everything matches' : 'No entry matches'}>
          {!search && show === 'open'
            ? 'Each entry is on the statement and in the books.'
            : 'Try another word, amount or result.'}
        </Empty>
      ) : (
        <>
          <Table
            label="Entries"
            head={[
              'On the statement',
              'In the books',
              { label: 'Amount', numeric: true },
              'Result',
              'Next step',
              '',
            ]}
          >
            {list.slice(0, limit).map((r) => {
              const note = bankNote(r, data.notes);
              const name = `${amount(r)} of ${day((r.bank[0] ?? r.books[0])!.date)}`;
              return (
                <tr key={r.key}>
                  <Td className="max-w-72 min-w-48 align-top!">
                    <Entries list={r.bank} missing="Not on the statement" />
                  </Td>
                  <Td className="max-w-72 min-w-48 align-top!">
                    <Entries list={r.books} missing="Not in the books" />
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    <button
                      type="button"
                      aria-label={`Open ${name}`}
                      onClick={() => setChosen(r.key)}
                      className="tnum min-h-11 font-semibold text-primary hover:underline md:min-h-9"
                    >
                      {amount(r)}
                    </button>
                  </Td>
                  <Td>
                    <Badge tone={TONES[r.status]}>{BANK_STATUS_NAMES[r.status]}</Badge>
                    {r.hint && (
                      <span className="mt-1 block max-w-44 text-caption text-body">{BANK_HINTS[r.hint]}</span>
                    )}
                  </Td>
                  <Td className="max-w-48 break-words">
                    {note && (
                      <span>
                        {note.action && <b className="block text-ink">{BANK_ACTIONS[note.action]}</b>}
                        {note.text}
                      </span>
                    )}
                  </Td>
                  <Td>
                    {!a.locked && (r.status === 'bank' || r.status === 'books') && (
                      <label className="flex size-11 cursor-pointer items-center justify-center gap-2 max-md:w-auto">
                        <input
                          type="checkbox"
                          aria-label={`Select ${name}`}
                          className="size-5 accent-primary"
                          checked={picked.has(r.key)}
                          onChange={(e) => {
                            const next = new Set(selected.map((x) => x.key));
                            if (e.target.checked) next.add(r.key);
                            else next.delete(r.key);
                            setPicked(next);
                          }}
                        />
                        <span className="md:hidden" aria-hidden>
                          Select
                        </span>
                      </label>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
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
            Statement <b className="text-ink">{formatMinor(bankSum)}</b>, books{' '}
            <b className="text-ink">{formatMinor(booksSum)}</b>
            {bankSum !== booksSum && (
              <span className="block text-caption">
                These can be matched when both are the same. {formatMinor(Math.abs(bankSum - booksSum))} to
                go.
              </span>
            )}
          </span>
          <Button size="sm" variant="tertiary" onClick={() => setPicked(new Set())}>
            Clear
          </Button>
          <Button
            size="sm"
            variant="secondary"
            busy={a.saving}
            disabled={a.saving || selected.length < 2 || bankSum !== booksSum}
            onClick={async () => {
              const all = {
                bank: selected.flatMap((r) => r.bank.map((e) => e.key)),
                books: selected.flatMap((r) => r.books.map((e) => e.key)),
              };
              if (await a.save({ groups: [...data.groups, all] })) setPicked(new Set());
            }}
          >
            Match {selected.length}
          </Button>
        </div>
      )}
      <Dialog
        open={row !== undefined}
        onClose={() => setChosen(null)}
        title={row ? amount(row) : ''}
        description={row && BANK_STATUS_NAMES[row.status]}
      >
        {row && <Detail key={row.key + row.status} row={row} close={() => setChosen(null)} {...a} />}
      </Dialog>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title={`Accept ${totals.possible} suggestions?`}
        body="All possible matches count as matched. You can still take each one apart."
        action="Accept"
        onConfirm={async () => {
          await a.save({
            groups: [...data.groups, ...rows.filter((r) => r.status === 'possible').map(group)],
          });
        }}
      />
    </>
  );
}
const Line = ({
  name,
  value,
  n,
  strong = false,
}: {
  name: string;
  value: number;
  n?: number;
  strong?: boolean;
}) => (
  <div
    className={`flex items-baseline justify-between gap-4 border-b border-hairline-soft py-2 last:border-0 ${strong ? 'font-semibold text-ink' : ''}`}
  >
    <dt>
      {name}
      {n ? <span className="text-muted"> ({n.toLocaleString('en-IN')})</span> : null}
    </dt>
    <dd className="tnum whitespace-nowrap">{formatMinor(value)}</dd>
  </div>
);
/** The entries of one side in one cell. */
function Entries({ list, missing }: { list: KeyedEntry[]; missing: string }) {
  if (!list.length) return <span className="text-muted">{missing}</span>;
  return (
    <ul className="space-y-2">
      {list.slice(0, 4).map((e) => (
        <li key={e.key}>
          <span className="line-clamp-2 break-words text-ink">{e.text || e.ref || 'No details'}</span>
          <span className="block text-caption break-words text-muted">
            {day(e.date)}
            {e.ref && `, no. ${e.ref}`}
            {e.earlier && ', from before'}
            {list.length > 1 && `: ${formatMinor(e.amount)}`}
          </span>
        </li>
      ))}
      {list.length > 4 && <li className="text-caption text-muted">and {list.length - 4} more</li>}
    </ul>
  );
}

function Detail({ row, close, paper, locked, saving, save }: Actions & { row: BankRow; close: () => void }) {
  const { data } = paper;
  const [failed, setFailed] = useState(false);
  const done = (ok: boolean) => (ok ? close() : setFailed(true));
  const [bank, books] = [row.bank.map((e) => e.key), row.books.map((e) => e.key)];
  const together = async () => done(await save({ groups: [...data.groups, { bank, books }] }));
  const apart = async () => {
    const pairs = bank.flatMap((b) => books.map((l): [string, string] => [b, l]));
    const known = new Set(data.rejected.map((p) => p.join('\n')));
    const mine = new Set([...bank, ...books]);
    done(
      await save({
        groups: data.groups.filter((g) => ![...g.bank, ...g.books].some((k) => mine.has(k))),
        rejected: [...data.rejected, ...pairs.filter((p) => !known.has(p.join('\n')))],
      }),
    );
  };
  return (
    <div className="space-y-5">
      {(
        [
          ['On the statement', row.bank],
          ['In the books', row.books],
        ] as const
      ).map(([name, list]) => (
        <section key={name} aria-label={name}>
          <h3 className="mb-1 text-caption font-bold text-muted">{name}</h3>
          {list.length === 0 ? (
            <p className="text-sm text-muted">Missing</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {list.map((e) => (
                <li key={e.key} className="flex justify-between gap-4 border-b border-hairline-soft pb-2">
                  <span className="min-w-0 break-words text-ink">
                    {e.text}
                    <span className="block text-caption text-muted">
                      {day(e.date)}
                      {e.ref && `, no. ${e.ref}`}
                      {e.earlier && ', from before'}
                    </span>
                  </span>
                  <span className="tnum whitespace-nowrap text-ink">{formatMinor(e.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {row.hint && <p className="text-sm">{BANK_HINTS[row.hint]}.</p>}
      {!locked && row.status === 'possible' && (
        <div className="rounded-md border border-hairline p-4">
          <p className="mb-3 text-sm text-ink">Do these belong together?</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => void together()}>
              Yes, match them
            </Button>
            <Button size="sm" variant="tertiary" disabled={saving} onClick={() => void apart()}>
              No, keep them apart
            </Button>
          </div>
        </div>
      )}
      {!locked && row.status === 'match' && (
        <Button size="sm" variant="tertiary" disabled={saving} onClick={() => void apart()}>
          Take apart
        </Button>
      )}
      <NoteForm
        actions={BANK_ACTIONS}
        old={bankNote(row, data.notes)}
        locked={locked}
        saving={saving}
        failed={failed}
        save={async (note) => {
          const mine = new Set([row.key, ...books]);
          const rest = Object.fromEntries(Object.entries(data.notes).filter(([k]) => !mine.has(k)));
          done(await save({ notes: note ? { ...rest, [row.key]: note } : rest }));
        }}
      />
    </div>
  );
}
