'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  FileProblem,
  LEDGER_LIST_COLUMNS,
  readLedgers,
  tallyMasters,
  type LedgerListColumn,
} from '@accountskit/accounting';
import { api } from '@accountskit/auth/client';
import type { WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Button, Input, PageHeader, Panel } from '@accountskit/ui';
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

type Paper = WorkpaperDetail<'ledger-cleanup'>;
const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

export default function NewLedgerCleanup({ searchParams }: { searchParams: Promise<{ paper?: string }> }) {
  return (
    <PaperForm<'ledger-cleanup'> searchParams={searchParams} back="All cleanups">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { base, home, company } = useAssistant();
  const router = useRouter();
  const sheets = useSheets(tallyMasters);
  const [title, setTitle] = useState(old?.title ?? `Ledgers of ${company.name}`.slice(0, 120));
  const [chosen, setChosen] = useState<Chosen<LedgerListColumn> | null>(null);
  const [busy, setBusy] = useState<'file' | 'save' | null>(null);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const { list, problem } = useMemo(() => {
    if (!chosen) return { list: null, problem: '' };
    try {
      return { list: readLedgers(chosen.rows, chosen.layout), problem: '' };
    } catch (e) {
      if (!(e instanceof FileProblem)) throw e;
      // The list of columns names the missing ones itself.
      return { list: null, problem: e.message.startsWith('Choose the column for') ? '' : e.message };
    }
  }, [chosen]);
  const has = (k: LedgerListColumn) => chosen?.layout.columns[k] !== undefined;
  const choose = async (f: File) => {
    setBusy('file');
    setFailed('');
    try {
      setChosen(bestSheet(f.name, await sheets(f), LEDGER_LIST_COLUMNS));
    } catch (e) {
      setChosen(null);
      setFailed((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const submit = async () => {
    setBusy('save');
    setError('');
    const data = { source: chosen!.name.slice(0, 200), sided: list!.sided, ledgers: list!.ledgers };
    try {
      if (old) {
        await api('PATCH', `${base}/${old.id}`, { version: old.version, title: title.trim(), data });
        await reload();
        router.push(`${home}/${old.id}`);
      } else {
        const { id } = await api<{ id: string }>('POST', base, {
          tool: 'ledger-cleanup',
          title: title.trim(),
          data: { ...data, plans: {} },
        });
        router.push(`${home}/${id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  /** What cannot be checked with this file. */
  const without = [
    !has('group') && 'Without groups, nobody can tell whether a ledger is in the right one.',
    list &&
      !list.sided &&
      'The balances do not say which ones are credits, so unusual balances are not shown.',
    list?.ledgers.every((l) => l.moved === null) &&
      'Without debit and credit totals, unused ledgers are not found.',
  ].filter(Boolean);
  return (
    <>
      <PageHeader
        title={old ? 'Change the list' : 'New cleanup'}
        description={
          old
            ? 'Your decisions stay. Those for ledgers that are gone from the new list count as done.'
            : `The ledgers of ${company.name}. The file is read in your browser; the ledgers in it, with their balances, are saved with the cleanup.`
        }
      />
      <StartPage
        need={[
          'The list of ledgers, as Excel or CSV, or from Tally as XML',
          'Group, GSTIN and balances help',
        ]}
        get={[
          'Doubles, wrong groups and unused ledgers',
          'A decision for each of them',
          'The plan, as CSV, to carry out in your books',
        ]}
      >
        <Panel title="List of ledgers">
          <FilePick
            label="List of ledgers"
            accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt,.xml"
            busy={busy === 'file'}
            name={chosen?.name ?? null}
            note={
              list
                ? count(list.ledgers.length, 'ledger')
                : chosen
                  ? undefined
                  : 'Excel, CSV, or the list of accounts from Tally as XML. Group, GSTIN and balances help.'
            }
            onFile={(f) => void choose(f)}
          />
          {(failed || problem) && (
            <div className="mt-3">
              <Alert tone="danger">{failed || problem}</Alert>
            </div>
          )}
          {chosen && <ColumnChoice chosen={chosen} wanted={LEDGER_LIST_COLUMNS} onChange={setChosen} />}
          {list && <Problems list={list.problems} />}
          {list && list.groups > 0 && (
            <div className="mt-3">
              <Alert tone="info">Left out: {count(list.groups, 'row')} with the name of a Tally group.</Alert>
            </div>
          )}
          {list && without.length > 0 && (
            <div className="mt-3">
              <Alert tone="info">{without.join(' ')}</Alert>
            </div>
          )}
        </Panel>
        <Panel title="Name">
          <Input
            label="Name of this cleanup"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Panel>
        {list && list.ledgers.length > 10_000 && (
          <Alert tone="danger">These are more than 10,000 ledgers. Choose a shorter list.</Alert>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex justify-end">
          <Button
            busy={busy === 'save'}
            disabled={!list || list.ledgers.length > 10_000 || !title.trim() || busy !== null}
            onClick={() => void submit()}
          >
            Check
          </Button>
        </div>
      </StartPage>
    </>
  );
}
