'use client';
import { SearchX } from 'lucide-react';
import { use, useDeferredValue, useMemo, useState } from 'react';
import {
  findLedgerProblems,
  formatMinor,
  LEDGER_FINDINGS,
  LEDGER_STATUS_NAMES,
  ledgerTotals,
  planLedgers,
  type LedgerFindingKind,
  type LedgerPlan,
  type LedgerRow,
  type LedgerStatus,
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
  SearchBar,
  StatCell,
  StatStrip,
  Table,
  Td,
  type Tone,
} from '@accountskit/ui';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { Decision } from './decision';

type Actions = PaperActions<'ledger-cleanup'>;
const TONES: Record<LedgerStatus, Tone> = {
  open: 'warning',
  blocked: 'danger',
  planned: 'success',
  keep: 'neutral',
  fine: 'neutral',
};
const STATUSES = Object.keys(TONES) as LedgerStatus[];
const KINDS = Object.keys(LEDGER_FINDINGS) as LedgerFindingKind[];
type Show = LedgerStatus | LedgerFindingKind | 'todo' | 'all';
const isOpen = (r: LedgerRow) => r.status === 'open' || r.status === 'blocked';
/** Debit and credit, as people read a trial balance. */
export const balance = (n: number | null, sided: boolean) =>
  n === null ? '' : `${formatMinor(Math.abs(n))}${n && sided ? (n > 0 ? ' Dr' : ' Cr') : ''}`;
export const inWords = (p: LedgerPlan) =>
  p.do === 'merge'
    ? `Merge into ${p.to}`
    : p.do === 'delete'
      ? 'Delete'
      : p.do === 'keep'
        ? 'Leave as it is'
        : [p.to && `Rename to ${p.to}`, p.group && `Move to ${p.group}`].filter(Boolean).join('. ');

export default function CleanupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'ledger-cleanup'>
      id={id}
      back="All cleanups"
      note={(p) => `${p.data.ledgers.length.toLocaleString('en-IN')} ledgers from ${p.data.source}`}
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const { ledgers, sided } = data;
  const found = useMemo(() => findLedgerProblems(ledgers, sided), [ledgers, sided]);
  const rows = useMemo(() => planLedgers(data, found), [data, found]);
  const totals = useMemo(() => ledgerTotals(data, rows), [data, rows]);
  const with_ = (k: LedgerFindingKind) => rows.filter((r) => r.findings.some((f) => f.kind === k)).length;
  const clear = rows.filter((r) => r.status === 'open' && r.sure);

  const [show, setShow] = useState<Show>(totals.open ? 'todo' : 'all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const [limit, setLimit] = useState(100);
  const [chosen, setChosen] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const list = rows.filter(
    (r) =>
      (show === 'all' ||
        (show === 'todo' ? isOpen(r) : r.status === show || r.findings.some((f) => f.kind === show))) &&
      (!search ||
        `${r.ledger.name} ${r.ledger.group} ${r.ledger.gstin} ${r.plan?.to ?? ''}`
          .toLowerCase()
          .includes(search)),
  );
  const row = rows.find((r) => r.ledger.name === chosen);
  return (
    <>
      <StatStrip label="Result">
        <StatCell label="Ledgers" value={totals.ledgers.toLocaleString('en-IN')} />
        <StatCell label="To check" value={totals.open.toLocaleString('en-IN')} />
        <StatCell label="Changes planned" value={totals.planned.toLocaleString('en-IN')} />
        <StatCell label="Ledgers afterwards" value={totals.after.toLocaleString('en-IN')} />
      </StatStrip>
      {totals.done > 0 && (
        <div className="mt-6">
          <Alert tone="success">
            {totals.done === 1 ? '1 planned change is' : `${totals.done} planned changes are`} done, as this
            list shows.
          </Alert>
        </div>
      )}
      <div className="mt-6 mb-4 flex flex-wrap items-center gap-3">
        <SearchBar label="Search ledger, group or GSTIN" value={q} onChange={setQ} />
        <MiniSelect
          label="Show"
          value={show}
          onChange={(e) => {
            setShow(e.target.value as Show);
            setLimit(100);
          }}
          className="h-12! max-w-full"
        >
          <option value="todo">To check ({totals.open})</option>
          <optgroup label="What was found">
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {LEDGER_FINDINGS[k]} ({with_(k)})
              </option>
            ))}
          </optgroup>
          <optgroup label="Decision">
            {STATUSES.filter((s) => s !== 'open').map((s) => (
              <option key={s} value={s}>
                {LEDGER_STATUS_NAMES[s]} ({rows.filter((r) => r.status === s).length})
              </option>
            ))}
          </optgroup>
          <option value="all">All ({rows.length})</option>
        </MiniSelect>
        {!a.locked && clear.length > 1 && (
          <Button size="sm" variant="tertiary" disabled={a.saving} onClick={() => setAsk(true)}>
            Accept {clear.length} clear cases
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <Empty icon={SearchX} title={!search && show === 'todo' ? 'Nothing to check' : 'No ledger matches'}>
          {!search && show === 'todo'
            ? totals.planned
              ? 'Export the plan and carry it out in your books. Then choose the new list here to see what is left.'
              : 'Nothing was found in this list.'
            : 'Try another word or another result.'}
        </Empty>
      ) : (
        <>
          <Table
            label="Ledgers"
            head={['Ledger', 'What was found', { label: 'Balance', numeric: true }, 'Decision']}
          >
            {list.slice(0, limit).map((r) => (
              <tr key={r.ledger.name}>
                <Td className="max-w-72">
                  <button
                    type="button"
                    onClick={() => setChosen(r.ledger.name)}
                    className="min-h-11 max-w-full text-left font-semibold break-words text-primary hover:underline md:min-h-9"
                  >
                    {r.ledger.name}
                  </button>
                  <span className="block text-caption break-words text-muted">
                    {r.ledger.group || 'No group'}
                  </span>
                </Td>
                <Td className="max-w-80">
                  {r.findings.length > 0 && (
                    <ul className="space-y-1.5">
                      {r.findings.map((f, i) => (
                        <li key={i} className="break-words">
                          <b className="block text-ink">{LEDGER_FINDINGS[f.kind]}</b>
                          <span className="text-caption text-body">{f.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Td>
                <Td numeric className="whitespace-nowrap">
                  {balance(r.ledger.closing, sided)}
                </Td>
                <Td className="max-w-72">
                  <Badge tone={TONES[r.status]}>{LEDGER_STATUS_NAMES[r.status]}</Badge>
                  <span className="mt-1 block text-caption break-words text-body">
                    {r.plan
                      ? r.plan.do !== 'keep' && inWords(r.plan)
                      : r.suggestion && `Suggested: ${inWords(r.suggestion)}`}
                    {r.warning && <span className="block">{r.warning}</span>}
                    {r.plan?.note && <span className="block">Note: {r.plan.note}</span>}
                  </span>
                </Td>
              </tr>
            ))}
          </Table>
          <More more={list.length > limit ? () => setLimit(limit + 200) : null} busy={false} />
        </>
      )}
      <Dialog
        open={row !== undefined}
        onClose={() => setChosen(null)}
        title={row?.ledger.name ?? ''}
        description={
          row &&
          [
            row.ledger.group || 'No group',
            row.ledger.gstin && `GSTIN ${row.ledger.gstin}`,
            balance(row.ledger.closing, sided),
          ]
            .filter(Boolean)
            .join(', ')
        }
      >
        {row && <Decision key={row.ledger.name} row={row} close={() => setChosen(null)} {...a} />}
      </Dialog>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title={`Accept ${clear.length} clear cases?`}
        body="These are ledgers of the same group whose names differ only in signs, spaces or short forms, and stray signs in names. You can change every decision afterwards."
        action="Accept"
        onConfirm={async () => {
          await a.save({
            plans: {
              ...data.plans,
              ...Object.fromEntries(clear.map((r) => [r.ledger.name, r.suggestion!])),
            },
          });
        }}
      />
    </>
  );
}
