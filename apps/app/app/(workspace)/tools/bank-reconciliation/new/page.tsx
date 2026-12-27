'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  bankStatement,
  cutAccount,
  FileProblem,
  formatMinor,
  LEDGER_COLUMNS,
  minorToText,
  openEntries,
  parseMinor,
  readLedger,
  readStatement,
  reconcileBank,
  STATEMENT_COLUMNS,
  type AccountTable,
  type BankSide,
  type Layout,
  type Rows,
  type Wanted,
} from '@accountskit/accounting';
import { api, useApi } from '@accountskit/auth/client';
import type { Page, WorkpaperDetail, WorkpaperItem } from '@accountskit/contracts';
import { Alert, Button, Input, PageHeader, Panel, Select } from '@accountskit/ui';
import { StartPage } from '@/components/assistant/start';
import { PaperForm } from '@/components/assistant/papers';
import {
  bestSheet,
  ColumnChoice,
  FilePick,
  Problems,
  useSheets,
  type Chosen,
} from '@/components/assistant/table-source';
import { useAssistant } from '@/components/assistant/tool';
import { day, month } from '@/components/save-files';

type Paper = WorkpaperDetail<'bank-reconciliation'>;
const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const lastDay = (iso: string) => {
  const [y, m] = iso.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export default function NewBankReconciliation({
  searchParams,
}: {
  searchParams: Promise<{ paper?: string }>;
}) {
  return (
    <PaperForm<'bank-reconciliation'> searchParams={searchParams} back="All reconciliations">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

/** One of the two files: choosing it, its columns, and the balance that it starts with. */
function useSide<K extends string>(
  wanted: Wanted<K>[],
  read: (rows: Rows, layout: Layout<K>) => AccountTable,
) {
  const sheets = useSheets();
  const [chosen, setChosen] = useState<Chosen<K> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [typed, setTyped] = useState<string | null>(null);
  const result = useMemo((): { table: AccountTable | null; problem: string } => {
    if (!chosen) return { table: null, problem: '' };
    try {
      return { table: read(chosen.rows, chosen.layout), problem: '' };
    } catch (e) {
      if (!(e instanceof FileProblem)) throw e;
      // The list of columns names the missing ones itself.
      return { table: null, problem: e.message.startsWith('Choose the column for') ? '' : e.message };
    }
  }, [chosen, read]);
  const { table } = result;
  const opening = typed ?? (table?.opening === null || !table ? '' : minorToText(table.opening));
  return {
    wanted,
    chosen,
    setChosen,
    busy,
    table,
    problem: failed || result.problem,
    opening,
    openingMinor: parseMinor(opening),
    setOpening: setTyped,
    choose: async (f: File) => {
      setBusy(true);
      setFailed('');
      setTyped(null);
      try {
        setChosen(bestSheet(f.name, await sheets(f), wanted));
      } catch (e) {
        setChosen(null);
        setFailed((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
  };
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { base, home, company } = useAssistant();
  const router = useRouter();
  const bank = useSide(STATEMENT_COLUMNS, readStatement);
  const books = useSide(LEDGER_COLUMNS, readLedger);
  const [account, setAccount] = useState(old?.data.account ?? '');
  const [days, setDays] = useState(String(old?.data.days ?? 5));
  const [ownDates, setDates] = useState<{ from: string; to: string } | null>(old && old.data);
  const first = bank.table?.entries[0]?.date;
  const last = bank.table?.entries.at(-1)?.date;
  const dates =
    ownDates ??
    (first && last ? { from: `${first.slice(0, 7)}-01`, to: lastDay(last) } : { from: '', to: '' });
  const validDates = dates.from !== '' && dates.to !== '' && dates.from <= dates.to;

  // ---- what was open before
  const list = useApi<Page<WorkpaperItem>>(`${base}?tool=bank-reconciliation&limit=100`);
  const earlier = (list.data?.items ?? []).filter(
    (p) => p.id !== old?.id && (!validDates || String(p.summary.to) < dates.from),
  );
  const same = earlier
    .filter((p) => String(p.summary.account).trim().toLowerCase() === account.trim().toLowerCase())
    .sort((a, b) => String(b.summary.to).localeCompare(String(a.summary.to)))[0];
  const [picked, setPicked] = useState<string | null>(null);
  const carry = picked ?? (old ? 'keep' : (same?.id ?? ''));
  const before = useApi<Paper>(carry && carry !== 'keep' ? `${base}/${carry}` : null);
  const carried = useMemo(() => {
    if (carry === 'keep')
      return {
        bank: old!.data.bank.entries.filter((e) => e.earlier),
        books: old!.data.books.entries.filter((e) => e.earlier),
        end: null,
      };
    if (!before.data) return carry ? null : { bank: [], books: [], end: null };
    const rows = reconcileBank(before.data.data);
    const s = bankStatement(before.data.data, rows);
    return { ...openEntries(rows), end: { to: before.data.data.to, bank: s.bank, books: s.books } };
  }, [carry, before.data, old]);

  // ---- both sides, cut to the days
  const sideOf = (s: typeof bank | typeof books, was: Paper['data']['bank'] | undefined) => {
    if (s.table)
      return validDates && s.openingMinor !== null
        ? {
            source: s.chosen!.name.slice(0, 200),
            ...cutAccount({ entries: s.table.entries, opening: s.openingMinor }, dates.from, dates.to),
            outside: s.table.entries.filter((e) => e.date < dates.from || e.date > dates.to).length,
          }
        : null;
    if (!was || s.chosen || !validDates) return null;
    const own = was.entries.filter((e) => !e.earlier);
    return {
      source: was.source,
      ...cutAccount({ entries: own, opening: was.opening }, dates.from, dates.to),
      outside: 0,
    };
  };
  const [bankSide, booksSide] = [sideOf(bank, old?.data.bank), sideOf(books, old?.data.books)];
  const wider = old && validDates && (dates.from < old.data.from || dates.to > old.data.to);
  const needsFiles = wider && (!bank.table || !books.table);
  const ready = bankSide && booksSide && carried && account.trim() && !needsFiles;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setBusy(true);
    setError('');
    const side = (s: NonNullable<typeof bankSide>, more: BankSide['entries']) => ({
      source: s.source,
      opening: s.opening,
      entries: [...more, ...s.entries],
    });
    try {
      const data = {
        account: account.trim(),
        from: dates.from,
        to: dates.to,
        days: Number(days),
        bank: side(bankSide!, carried!.bank),
        books: side(booksSide!, carried!.books),
      };
      const whole = dates.from.endsWith('-01') && dates.to === lastDay(dates.from);
      const title = `${data.account}, ${whole ? month(dates.from.slice(0, 7)) : `${day(dates.from)} to ${day(dates.to)}`}`;
      if (old) {
        await api('PATCH', `${base}/${old.id}`, { version: old.version, title, data });
        await reload();
        router.push(`${home}/${old.id}`);
      } else {
        const { id } = await api<{ id: string }>('POST', base, {
          tool: 'bank-reconciliation',
          title,
          data: { ...data, groups: [], rejected: [], notes: {} },
        });
        router.push(`${home}/${id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const gap =
    carried?.end && bankSide && booksSide
      ? { bank: bankSide.opening - carried.end.bank, books: booksSide.opening - carried.end.books }
      : null;
  return (
    <>
      <PageHeader
        title={old ? 'Change the files' : 'New reconciliation'}
        description={
          old
            ? `${old.title}. Your notes and matches stay with the entries that are still there.`
            : `For the books of ${company.name}. The files are read in your browser; the entries in them are saved with the reconciliation.`
        }
      />
      <StartPage
        need={[
          'The statement of the account, as Excel or CSV',
          'The ledger of the same account from your books',
          'Both for the same days',
        ]}
        get={[
          'Entries matched between bank and books',
          'What is left, each with a reason or a next step',
          'A reconciliation statement, as CSV',
        ]}
      >
        <Panel
          title="1. Bank statement"
          note="Excel or CSV. For a PDF, open it in Statement to Tally first and download its Excel file."
        >
          <Side side={bank} label="Bank statement" was={old?.data.bank} />
        </Panel>
        <Panel
          title="2. The bank ledger in your books"
          note="In Tally Prime: Display More Reports, Account Books, Ledger, then Export as Excel."
        >
          <Side side={books} label="Bank ledger" was={old?.data.books} />
        </Panel>
        <Panel title="3. Account and days">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Bank account"
              value={account}
              maxLength={80}
              placeholder="HDFC Bank, current account"
              onChange={(e) => setAccount(e.target.value)}
            />
            <Select
              label="Days between both sides"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              hint="How late the bank may be."
            >
              {[0, 3, 5, 10, 15, 31].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Same day only' : `Up to ${n} days`}
                </option>
              ))}
            </Select>
            <Input
              label="From"
              type="date"
              value={dates.from}
              onChange={(e) => setDates({ from: e.target.value, to: dates.to })}
            />
            <Input
              label="To"
              type="date"
              value={dates.to}
              onChange={(e) => setDates({ from: dates.from, to: e.target.value })}
              error={dates.from && dates.to && !validDates ? 'Choose a later day.' : undefined}
            />
            <div className="sm:col-span-2">
              <Select
                label="Still open from before"
                value={carry}
                onChange={(e) => setPicked(e.target.value)}
                hint="Cheques and deposits that the last reconciliation left open can be matched now."
              >
                <option value="">Nothing: this is the first reconciliation</option>
                {old && <option value="keep">As before</option>}
                {earlier.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {carried && carry && (
            <p className="mt-3 text-sm">
              {count(carried.bank.length + carried.books.length, 'open entry', 'open entries')} brought along.
            </p>
          )}
          {gap && (gap.bank !== 0 || gap.books !== 0) && (
            <Below tone="warning">
              The reconciliation until {day(carried!.end!.to)} ended with other balances.{' '}
              {gap.bank !== 0 &&
                `The bank starts ${formatMinor(Math.abs(gap.bank))} ${gap.bank > 0 ? 'higher' : 'lower'}. `}
              {gap.books !== 0 &&
                `The books start ${formatMinor(Math.abs(gap.books))} ${gap.books > 0 ? 'higher' : 'lower'}. `}
              Check whether days are missing or an old voucher was changed.
            </Below>
          )}
        </Panel>
        {bankSide && booksSide && (
          <Panel title={`Balances on ${day(dates.to)}`}>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              {(
                [
                  ['On the statement', bankSide, bank.table?.closing],
                  ['In the books', booksSide, books.table?.closing],
                ] as const
              ).map(([name, s, file]) => {
                const end = s.opening + s.entries.reduce((n, e) => n + e.amount, 0);
                return (
                  <div key={name}>
                    <dt className="text-muted">{name}</dt>
                    <dd className="tnum text-md font-semibold text-ink">{formatMinor(end)}</dd>
                    <dd className="mt-1">
                      {count(s.entries.length, 'entry', 'entries')}
                      {s.outside > 0 && `, ${s.outside.toLocaleString('en-IN')} from other days left out`}
                    </dd>
                    {file !== null &&
                      file !== undefined &&
                      s.outside === 0 &&
                      Math.abs(file) !== Math.abs(end) && (
                        <dd className="mt-1 text-warning-deep">
                          The file says {formatMinor(file)}. Check the balance at its start.
                        </dd>
                      )}
                  </div>
                );
              })}
            </dl>
          </Panel>
        )}
        {needsFiles && (
          <Alert tone="info">
            For more days than before, choose both files again: the old ones were cut to their days.
          </Alert>
        )}
        {before.error && <Alert tone="danger">{before.error.message}</Alert>}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex justify-end">
          <Button busy={busy} disabled={!ready || busy} onClick={() => void submit()}>
            Compare
          </Button>
        </div>
      </StartPage>
    </>
  );
}

function Side<K extends string>({
  side: s,
  label,
  was,
}: {
  side: ReturnType<typeof useSide<K>>;
  label: string;
  was: Paper['data']['bank'] | undefined;
}) {
  const { table } = s;
  return (
    <>
      <FilePick
        label={label}
        accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt"
        busy={s.busy}
        name={s.chosen?.name ?? was?.source ?? null}
        note={
          table
            ? table.entries.length
              ? `${count(table.entries.length, 'entry', 'entries')}, ${day(table.entries[0]!.date)} to ${day(table.entries.at(-1)!.date)}`
              : 'No entries found. Check the columns.'
            : was && !s.chosen
              ? `${count(was.entries.filter((e) => !e.earlier).length, 'entry', 'entries')}, from before`
              : 'XLSX, XLS or CSV, up to 10 MB'
        }
        onFile={(f) => void s.choose(f)}
      />
      {s.problem && <Below tone="danger">{s.problem}</Below>}
      {s.chosen && (
        <ColumnChoice chosen={s.chosen} wanted={s.wanted} onChange={s.setChosen} open={s.problem !== ''} />
      )}
      {table && (
        <div className="mt-4 max-w-xs">
          <Input
            label="Balance before the first entry"
            inputMode="decimal"
            value={s.opening}
            onChange={(e) => s.setOpening(e.target.value)}
            hint={
              table.opening !== null && s.openingMinor === table.opening
                ? 'Found in the file.'
                : 'With a minus if the account was overdrawn.'
            }
            error={s.opening && s.openingMinor === null ? 'Enter an amount such as 1250.50.' : undefined}
          />
        </div>
      )}
      {table && <Problems list={table.problems} />}
    </>
  );
}
const Below = ({ tone, children }: { tone: 'danger' | 'warning'; children: React.ReactNode }) => (
  <div className="mt-3">
    <Alert tone={tone}>{children}</Alert>
  </div>
);
