'use client';
import { SearchX } from 'lucide-react';
import { use, useDeferredValue, useMemo, useState } from 'react';
import {
  checkTds,
  formatMinor,
  taxYearName,
  TDS_ACTIONS,
  TDS_KIND_NAMES,
  TDS_KINDS,
  TDS_STATUS_NAMES,
  tdsMonths,
  tdsNote,
  tdsTotals,
  type TdsChoice,
  type TdsKind,
  type TdsRow,
  type TdsStatus,
} from '@accountskit/accounting';
import {
  Alert,
  Badge,
  Button,
  Confirm,
  Dialog,
  Empty,
  Input,
  MiniSelect,
  More,
  SearchBar,
  Select,
  StatCell,
  StatStrip,
  Table,
  Td,
  type Tone,
} from '@accountskit/ui';
import { NoteForm } from '@/components/assistant/note';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { day, month } from '@/components/save-files';
import { Rates } from './rates';

type Actions = PaperActions<'tds-assistant'>;
const TONES: Record<TdsStatus, Tone> = {
  choose: 'info',
  short: 'danger',
  excess: 'warning',
  ok: 'success',
  below: 'neutral',
  none: 'neutral',
};
const STATUSES = Object.keys(TONES) as TdsStatus[];
type Show = TdsStatus | 'open' | 'all';
const isOpen = (r: TdsRow) => r.status === 'choose' || r.status === 'short' || r.status === 'excess';

export default function TdsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'tds-assistant'>
      id={id}
      back="All checks"
      note={(p) =>
        `Tax year ${taxYearName(p.data.year)}: ${p.data.payments.length.toLocaleString('en-IN')} payments from ${p.data.source}`
      }
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const rows = useMemo(() => checkTds(data), [data]);
  const totals = useMemo(() => tdsTotals(rows), [rows]);
  const months = useMemo(() => tdsMonths(data.payments), [data.payments]);
  const count = Object.fromEntries(
    STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length]),
  ) as Record<TdsStatus, number>;
  const suggested = rows.filter((r) => r.suggestion);

  const [show, setShow] = useState<Show>(totals.open ? 'open' : 'all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const [limit, setLimit] = useState(100);
  const [chosen, setChosen] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const list = rows.filter(
    (r) =>
      (show === 'all' || (show === 'open' ? isOpen(r) : r.status === show)) &&
      (!search ||
        `${r.name} ${r.pan} ${r.lines.map((l) => `${l.nature} ${l.number}`).join(' ')}`
          .toLowerCase()
          .includes(search)),
  );
  const row = rows.find((r) => r.key === chosen);
  return (
    <>
      <StatStrip label="Result">
        <StatCell label="Should be deducted" value={formatMinor(totals.expected)} />
        <StatCell label="Deducted" value={formatMinor(totals.deducted)} />
        <StatCell label="Still to deduct" value={formatMinor(totals.missing)} />
        <StatCell label="To check" value={totals.open} note={`of ${rows.length.toLocaleString('en-IN')}`} />
        <StatCell label="Interest, estimated" value={formatMinor(totals.interest)} />
      </StatStrip>
      <Rates {...a} />
      <div className="mt-6 mb-4 flex flex-wrap items-center gap-3">
        <SearchBar label="Search payee, PAN or expense" value={q} onChange={setQ} />
        <MiniSelect
          label="Show"
          value={show}
          onChange={(e) => {
            setShow(e.target.value as Show);
            setLimit(100);
          }}
          className="h-12!"
        >
          <option value="open">To check ({totals.open})</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {TDS_STATUS_NAMES[s]} ({count[s]})
            </option>
          ))}
          <option value="all">All ({rows.length})</option>
        </MiniSelect>
        {!a.locked && suggested.length > 1 && (
          <Button size="sm" variant="tertiary" disabled={a.saving} onClick={() => setAsk(true)}>
            Accept {suggested.length} suggestions
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <Empty icon={SearchX} title={!search && show === 'open' ? 'Nothing to check' : 'No payee matches'}>
          {!search && show === 'open'
            ? 'For each payee, the tax deducted is as expected.'
            : 'Try another word or another result.'}
        </Empty>
      ) : (
        <>
          <Table
            label="Payees"
            head={[
              'Payee',
              'Kind',
              { label: 'Paid', numeric: true },
              { label: 'Should be', numeric: true },
              { label: 'Deducted', numeric: true },
              'Result',
              'Next step',
            ]}
          >
            {list.slice(0, limit).map((r) => {
              const note = tdsNote(r, data.notes);
              return (
                <tr key={r.key}>
                  <Td className="max-w-64">
                    <button
                      type="button"
                      onClick={() => setChosen(r.key)}
                      className="min-h-11 text-left font-semibold break-words text-primary hover:underline md:min-h-9"
                    >
                      {r.name}
                    </button>
                    <span className="block text-caption text-muted">{r.pan || 'No PAN'}</span>
                  </Td>
                  <Td className="max-w-48">
                    {r.kind === null ? (
                      <span className="break-words">
                        {r.lines[0]!.nature || 'Not named'}
                        {r.suggestion && (
                          <span className="block text-caption text-body">
                            Suggested: {TDS_KIND_NAMES[r.suggestion].name}
                          </span>
                        )}
                      </span>
                    ) : r.kind === 'none' ? (
                      'No TDS'
                    ) : (
                      <span>
                        {TDS_KIND_NAMES[r.kind].name}
                        <span className="block text-caption text-muted">
                          {r.rate}%{r.code && `, code ${r.code}`}
                        </span>
                      </span>
                    )}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {formatMinor(r.paid)}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {r.kind ? formatMinor(r.expected) : ''}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {formatMinor(r.deducted)}
                  </Td>
                  <Td>
                    <Badge tone={TONES[r.status]}>{TDS_STATUS_NAMES[r.status]}</Badge>
                    {(r.status === 'short' || (r.status === 'excess' && r.kind !== 'none') || r.late) && (
                      <span className="mt-1 block text-caption text-body">
                        {[
                          r.status !== 'ok' && `By ${formatMinor(Math.abs(r.expected - r.deducted))}`,
                          r.late && `Late, interest about ${formatMinor(r.interest)}`,
                        ]
                          .filter(Boolean)
                          .join('. ')}
                      </span>
                    )}
                  </Td>
                  <Td className="max-w-48 break-words">
                    {note && (
                      <span>
                        {note.action && <b className="block text-ink">{TDS_ACTIONS[note.action]}</b>}
                        {note.text}
                      </span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
          <More more={list.length > limit ? () => setLimit(limit + 200) : null} busy={false} />
        </>
      )}
      {months.length > 0 && (
        <section aria-label="By month" className="mt-8">
          <h2 className="mb-3 text-base font-semibold">What was deducted, by month</h2>
          <Table
            label="Months"
            head={[
              'Month',
              { label: 'Deducted', numeric: true },
              'Pay by',
              { label: 'Paid', numeric: true },
              { label: 'Still to pay', numeric: true },
            ]}
          >
            {months.map((m) => (
              <tr key={m.month}>
                <Td className="font-semibold text-ink">{month(m.month)}</Td>
                <Td numeric>{formatMinor(m.deducted)}</Td>
                <Td>{day(m.due)}</Td>
                <Td numeric>
                  {formatMinor(m.deposited)}
                  {m.late > 0 && (
                    <span className="block text-caption text-body">{formatMinor(m.late)} late</span>
                  )}
                </Td>
                <Td numeric>{formatMinor(m.deducted - m.deposited)}</Td>
              </tr>
            ))}
          </Table>
        </section>
      )}
      <Dialog
        open={row !== undefined}
        onClose={() => setChosen(null)}
        title={row?.name ?? ''}
        description={row && (row.pan ? `PAN ${row.pan}` : 'No PAN: the higher rate applies')}
      >
        {row && <Detail key={row.key} row={row} close={() => setChosen(null)} {...a} />}
      </Dialog>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title={`Accept ${suggested.length} suggestions?`}
        body="They come from the names of the expenses. Look at the kind of each payee afterwards; you can change every one."
        action="Accept"
        onConfirm={async () => {
          await a.save({
            choices: {
              ...data.choices,
              ...Object.fromEntries(
                suggested.flatMap((r) =>
                  r.groups.map((g): [string, TdsChoice] => [g, { kind: r.suggestion!, rate: null }]),
                ),
              ),
            },
          });
        }}
      />
    </>
  );
}

function Detail({ row, close, paper, locked, saving, save }: Actions & { row: TdsRow; close: () => void }) {
  const { data } = paper;
  const own = row.groups.map((g) => data.choices[g]?.rate).find(Boolean) ?? '';
  const [kind, setKind] = useState<TdsKind | 'none' | ''>(row.kind ?? row.suggestion ?? '');
  const [rate, setRate] = useState(own);
  const [failed, setFailed] = useState(false);
  const wrong = rate !== '' && !/^\d{1,2}(\.\d{1,3})?$/.test(rate);
  const done = (ok: boolean) => (ok ? close() : setFailed(true));
  const natures = [...new Set(row.lines.map((l) => l.nature).filter(Boolean))];
  return (
    <div className="space-y-5">
      <form
        className="space-y-4 rounded-md border border-hairline p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!kind || wrong) return;
          const choice: TdsChoice = { kind, rate: kind === 'none' ? null : rate || null };
          done(
            await save({
              choices: { ...data.choices, ...Object.fromEntries(row.groups.map((g) => [g, choice])) },
            }),
          );
        }}
      >
        <Select
          label="What is paid for?"
          value={kind}
          disabled={locked}
          onChange={(e) => setKind(e.target.value as TdsKind | 'none' | '')}
          hint={
            kind && kind !== 'none'
              ? `${TDS_KIND_NAMES[kind].hint}. Section ${TDS_KIND_NAMES[kind].section}.`
              : natures.length
                ? `In the list: ${natures.join(', ')}`
                : undefined
          }
          className="h-11!"
        >
          <option value="" disabled>
            Choose
          </option>
          {TDS_KINDS.map((k) => (
            <option key={k} value={k}>
              {TDS_KIND_NAMES[k].name}
            </option>
          ))}
          <option value="none">Nothing that needs TDS</option>
        </Select>
        {kind !== 'none' && (
          <Input
            label="Another rate in percent, from a certificate"
            inputMode="decimal"
            value={rate}
            disabled={locked}
            onChange={(e) => setRate(e.target.value.trim())}
            error={wrong ? 'Enter a rate such as 4.5.' : undefined}
            className="h-11!"
          />
        )}
        {!locked && (
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={saving || !kind || wrong || (kind === row.kind && rate === own)}
          >
            Use this
          </Button>
        )}
      </form>
      <div>
        <h3 className="mb-1 text-caption font-bold text-muted">Payments</h3>
        <ul className="max-h-80 overflow-y-auto text-sm" tabIndex={0} aria-label="Payments">
          {row.lines.map((l, i) => (
            <li key={i} className="border-b border-hairline-soft py-2">
              <span className="flex justify-between gap-4 text-ink">
                <span className="min-w-0 break-words">
                  {day(l.date)}
                  {l.number && `, bill ${l.number}`}
                </span>
                <span className="tnum whitespace-nowrap">{formatMinor(l.amount)}</span>
              </span>
              <span className="flex flex-wrap justify-between gap-x-4 text-caption text-muted">
                <span>
                  {row.kind && row.kind !== 'none'
                    ? l.base
                      ? `Tax on ${formatMinor(l.base)}: ${formatMinor(l.expected)}`
                      : 'Below the limit'
                    : l.nature}
                </span>
                <span>Deducted {formatMinor(l.tds)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {row.late && (
        <Alert tone="warning">
          Some of this was deducted or paid late. The interest is about {formatMinor(row.interest)}: 1% for
          each month begun until the deduction, and 1.5% from there to the payment.
        </Alert>
      )}
      <NoteForm
        actions={TDS_ACTIONS}
        old={tdsNote(row, data.notes)}
        locked={locked}
        saving={saving}
        failed={failed}
        save={async (note) => {
          const mine = new Set([row.key, ...row.groups]);
          const rest = Object.fromEntries(Object.entries(data.notes).filter(([k]) => !mine.has(k)));
          done(await save({ notes: note ? { ...rest, [row.key]: note } : rest }));
        }}
      />
    </div>
  );
}
