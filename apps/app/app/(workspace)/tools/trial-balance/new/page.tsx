'use client';
import { useMemo, useState } from 'react';
import {
  formatMinor,
  LEDGER_LIST_COLUMNS,
  readLedgers,
  tallyMasters,
  trialTotals,
  type TrialLine,
} from '@accountskit/accounting';
import type { WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Input, PageHeader, Panel } from '@accountskit/ui';
import { count, FileStep, SaveRow, useSave, useTable } from '@/components/assistant/one-file';
import { PaperForm } from '@/components/assistant/papers';
import { StartPage } from '@/components/assistant/start';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

type Paper = WorkpaperDetail<'trial-balance'>;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export default function NewTrialBalance({ searchParams }: { searchParams: Promise<{ paper?: string }> }) {
  return (
    <PaperForm<'trial-balance'> searchParams={searchParams} back="All reviews">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { company } = useAssistant();
  const file = useTable(LEDGER_LIST_COLUMNS, readLedgers, tallyMasters);
  const [asOf, setAsOf] = useState(old?.data.asOf ?? today());
  const saving = useSave('trial-balance', old, reload);
  const { table, chosen } = file;
  const { lines, twice } = useMemo((): { lines: TrialLine[] | null; twice: string[] } => {
    if (!table) return { lines: chosen ? null : (old?.data.lines ?? null), twice: [] };
    const names = Map.groupBy(table.ledgers, (l) => l.name.toLowerCase());
    return {
      lines: table.ledgers.map(({ name, group, main, opening, closing }) => ({
        name,
        group,
        main,
        opening,
        closing,
      })),
      twice: [...names.values()].filter((l) => l.length > 1).map((l) => l[0]!.name),
    };
  }, [table, chosen, old]);
  const totals = lines && trialTotals(lines);
  const problem =
    table && !table.sided
      ? 'The balances do not say which ones are credits. Use a file with a debit and a credit column, or with Dr and Cr behind the amounts.'
      : twice.length
        ? `${twice.slice(0, 3).join(', ')}: this name is in the list more than once. Export the trial balance with one line for each ledger.`
        : lines && lines.length > 10_000
          ? 'These are more than 10,000 ledgers.'
          : '';
  return (
    <>
      <PageHeader
        title={old ? 'Change the trial balance' : 'New review'}
        description={
          old
            ? 'Your answers stay with the ledgers that are still in the list.'
            : `The trial balance of ${company.name}. The file is read in your browser; the ledgers and their balances are saved with the review.`
        }
      />
      <StartPage
        need={[
          'The trial balance, as Excel, CSV or XML from Tally',
          'One line for each ledger, with its group',
        ]}
        get={[
          'Whether it agrees, and where to look if not',
          'Balances that deserve a question, with what may explain them',
          'The list of questions, with your answers',
        ]}
      >
        <Panel title="Trial balance">
          <FileStep
            file={file}
            label="Trial balance"
            accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt,.xml"
            empty="Excel, CSV, or the list of accounts from Tally as XML"
            was={old?.data.source}
            found={(t) => count(t.ledgers.length, 'ledger')}
          />
          {table && table.groups > 0 && (
            <div className="mt-3">
              <Alert tone="info">
                Left out: {count(table.groups, 'row')} with the total of a group. The ledgers in it are
                counted.
              </Alert>
            </div>
          )}
        </Panel>
        <Panel title="Day of the balances">
          <div className="max-w-xs">
            <Input label="As of" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </div>
        </Panel>
        {problem ? (
          <Alert tone="danger">{problem}</Alert>
        ) : (
          totals && (
            <Alert tone={totals.difference ? 'warning' : 'success'}>
              Debit <b className="tnum">{formatMinor(totals.debit)}</b>, credit{' '}
              <b className="tnum">{formatMinor(totals.credit)}</b>.{' '}
              {totals.difference
                ? `They differ by ${formatMinor(Math.abs(totals.difference))}. The review shows where to look.`
                : 'They agree.'}
            </Alert>
          )
        )}
        <SaveRow
          saving={saving}
          ready={!!lines && !problem && asOf !== ''}
          onSave={() =>
            void saving.save(
              `Trial balance as of ${day(asOf)}`,
              { source: (chosen?.name ?? old!.data.source).slice(0, 200), asOf, lines: lines! },
              { notes: {} },
            )
          }
        >
          Review it
        </SaveRow>
      </StartPage>
    </>
  );
}
