'use client';
import { useCallback, useState } from 'react';
import {
  formatMinor,
  LEDGER_COLUMNS,
  minorToText,
  owes,
  parseMinor,
  readPartyLedger,
  sumMinor,
  type Layout,
  type LedgerColumn,
  type PartySide,
  type Rows,
} from '@accountskit/accounting';
import type { WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Input, PageHeader, Panel, Select } from '@accountskit/ui';
import { count, FileStep, SaveRow, useSave, useTable } from '@/components/assistant/one-file';
import { PaperForm } from '@/components/assistant/papers';
import { StartPage } from '@/components/assistant/start';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

type Paper = WorkpaperDetail<'party-reconciliation'>;
type Side = Paper['data']['ours'];

export default function NewPartyReconciliation({
  searchParams,
}: {
  searchParams: Promise<{ paper?: string }>;
}) {
  return (
    <PaperForm<'party-reconciliation'> searchParams={searchParams} back="All comparisons">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

function useLedger(theirs: boolean, was: Side | undefined) {
  const read = useCallback(
    (rows: Rows, layout: Layout<LedgerColumn>) => readPartyLedger(rows, layout, theirs),
    [theirs],
  );
  const file = useTable(LEDGER_COLUMNS, read);
  const [typed, setTyped] = useState<string | null>(null);
  const { table, chosen } = file;
  const opening = typed ?? (table ? minorToText(table.opening) : '');
  const minor = parseMinor(opening);
  const side: Side | null = table
    ? minor === null
      ? null
      : {
          source: chosen!.name.slice(0, 200),
          opening: minor,
          closing: table.closing,
          entries: table.entries,
        }
    : chosen
      ? null
      : (was ?? null);
  return { ...file, opening, minor, setOpening: setTyped, side, was };
}
const closing = (s: PartySide) => s.opening + sumMinor(s.entries.map((e) => e.amount));

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { company } = useAssistant();
  const ours = useLedger(false, old?.data.ours);
  const theirs = useLedger(true, old?.data.theirs);
  const [party, setParty] = useState(old?.data.party ?? '');
  const [days, setDays] = useState(String(old?.data.days ?? 7));
  const saving = useSave('party-reconciliation', old, reload);
  const [a, b] = [ours.side, theirs.side];
  const dates = [...(a?.entries ?? []), ...(b?.entries ?? [])].map((e) => e.date).sort();
  const [from, to] = [dates[0], dates.at(-1)];
  const name = party.trim();
  const long = [a, b].some((s) => s && s.entries.length > 5_000);
  return (
    <>
      <PageHeader
        title={old ? 'Change the ledgers' : 'New comparison'}
        description={
          old
            ? `${old.title}. Your notes and matches stay with the entries that are still there.`
            : `Between ${company.name} and one customer or supplier. The files are read in your browser; the entries in them are saved with the comparison.`
        }
      />
      <StartPage
        need={[
          'Your ledger of the party, as Excel or CSV',
          'Their ledger of you, as they sent it',
          'Both from about the same day on',
        ]}
        get={[
          'Entries put side by side, by number and amount',
          'Every reason why the balances differ',
          'A short reconciliation to send to the party',
        ]}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Your ledger" note="Of the party, from your books">
            <LedgerFile ledger={ours} label="Your ledger of the party" />
          </Panel>
          <Panel title="Their ledger" note="Of you, from their books">
            <LedgerFile ledger={theirs} label="Their ledger of you" />
          </Panel>
        </div>
        <Panel title="Who, and how strict">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Customer or supplier"
              value={party}
              maxLength={120}
              placeholder="Kaveri Textiles"
              onChange={(e) => setParty(e.target.value)}
            />
            <Select
              label="Days between both sides"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              hint="An invoice is often booked a few days later on the other side."
            >
              {[0, 3, 7, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Same day only' : `Up to ${n} days`}
                </option>
              ))}
            </Select>
          </div>
        </Panel>
        {a && b && (
          <Panel title="Balances to explain" note={from && to ? `${day(from)} to ${day(to)}` : undefined}>
            <dl className="tnum grid gap-x-8 gap-y-3 sm:grid-cols-3">
              {(
                [
                  ['By your ledger', closing(a), owes(closing(a), name || 'the party')],
                  ['By their ledger', closing(b), owes(closing(b), name || 'the party')],
                  ['Difference', closing(a) - closing(b), closing(a) === closing(b) ? 'They agree' : ''],
                ] as const
              ).map(([label, n, text]) => (
                <div key={label}>
                  <dt className="text-[13px] text-muted">{label}</dt>
                  <dd className="text-lg font-bold text-ink">{formatMinor(n)}</dd>
                  <dd className="text-[13px]">{text}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
        {long && <Alert tone="danger">A ledger can have up to 5,000 entries. Choose a shorter time.</Alert>}
        <SaveRow
          saving={saving}
          ready={!!(a && b && from && to && name && !long)}
          onSave={() =>
            void saving.save(
              `${name}, until ${day(to!)}`.slice(0, 120),
              { party: name, from: from!, to: to!, days: Number(days), ours: a!, theirs: b! },
              { tolerance: 0, groups: [], rejected: [], notes: {} },
            )
          }
        >
          Compare
        </SaveRow>
      </StartPage>
    </>
  );
}

function LedgerFile({ ledger: l, label }: { ledger: ReturnType<typeof useLedger>; label: string }) {
  return (
    <FileStep
      file={l}
      label={label}
      empty="XLSX, XLS or CSV"
      was={l.was?.source}
      found={(t) =>
        t.entries.length
          ? `${count(t.entries.length, 'entry', 'entries')}, ${day(t.entries[0]!.date)} to ${day(t.entries.at(-1)!.date)}`
          : 'No entries found. Check the columns.'
      }
    >
      {l.table && (
        <div className="mt-4">
          <Input
            label="Balance before the first entry"
            inputMode="decimal"
            value={l.opening}
            onChange={(e) => l.setOpening(e.target.value)}
            hint={
              l.minor === null
                ? undefined
                : l.minor === 0
                  ? 'Nothing was open at the start.'
                  : `${owes(l.minor, 'The party')} at the start.`
            }
            error={l.opening && l.minor === null ? 'Enter an amount such as 1250.50.' : undefined}
          />
          {l.table.closing !== null && l.side && Math.abs(l.table.closing) !== Math.abs(closing(l.side)) && (
            <div className="mt-3">
              <Alert tone="warning">
                The file itself ends with {formatMinor(Math.abs(l.table.closing))}. Check the balance at its
                start.
              </Alert>
            </div>
          )}
        </div>
      )}
    </FileStep>
  );
}
