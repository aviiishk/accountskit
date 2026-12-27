'use client';
import { useCallback, useMemo, useState } from 'react';
import {
  isGstin,
  readRegisterLines,
  registerColumns,
  type Layout,
  type LedgerSettings,
  type RegisterColumn,
  type RegisterSide,
  type Rows,
} from '@accountskit/accounting';
import { useApi } from '@accountskit/auth/client';
import type { WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Input, PageHeader, Panel, Segmented, Select } from '@accountskit/ui';
import { count, FileStep, SaveRow, useSave, useTable } from '@/components/assistant/one-file';
import { PaperForm } from '@/components/assistant/papers';
import { StartPage } from '@/components/assistant/start';
import { useAssistant } from '@/components/assistant/tool';
import { day } from '@/components/save-files';

type Paper = WorkpaperDetail<'register-analyzer'>;

export default function NewRegisterCheck({ searchParams }: { searchParams: Promise<{ paper?: string }> }) {
  return (
    <PaperForm<'register-analyzer'> searchParams={searchParams} back="All checks">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}
/** The months that the register is about. One line from another month is a finding, not a longer period. */
function monthsOf(docs: { date: string | null }[]): { from: string; to: string } | null {
  const months = Map.groupBy(
    docs.flatMap((d) => (d.date ? [d.date.slice(0, 7)] : [])),
    (m) => m,
  );
  const most = Math.max(...[...months.values()].map((l) => l.length));
  const busy = [...months].filter(([, l]) => l.length * 10 >= most).map(([m]) => m);
  busy.sort();
  if (!busy.length) return null;
  const [y, m] = busy.at(-1)!.split('-').map(Number) as [number, number];
  return {
    from: `${busy[0]}-01`,
    to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
  };
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { books, company } = useAssistant();
  const settings = useApi<LedgerSettings>(`${books}/invoice-settings`);
  const [side, setSide] = useState<RegisterSide>(old?.data.side ?? 'sales');
  const wanted = useMemo(() => registerColumns(side), [side]);
  const read = useCallback(
    (rows: Rows, layout: Layout<RegisterColumn>) => readRegisterLines(rows, layout, side),
    [side],
  );
  const file = useTable(wanted, read);
  const [typed, setTyped] = useState<string | null>(old?.data.gstin ?? null);
  const [dates, setDates] = useState<{ from: string; to: string } | null>(
    old ? { from: old.data.from, to: old.data.to } : null,
  );
  const [tolerance, setTolerance] = useState(String(old?.data.tolerance ?? 100));
  const saving = useSave('register-analyzer', old, reload);
  const docs = file.table?.docs ?? (file.chosen ? null : old?.data.docs) ?? null;
  const gstin = typed ?? settings.data?.companyGstin ?? '';
  const { from, to } = dates ?? (docs && monthsOf(docs)) ?? { from: '', to: '' };
  const wrongGstin = gstin !== '' && !isGstin(gstin);
  const wrongDates = from !== '' && to !== '' && from > to;
  const name = side === 'sales' ? 'Sales' : 'Purchases';
  return (
    <>
      <PageHeader
        title={old ? 'Change the register' : 'New check'}
        description={
          old
            ? 'Your corrections stay with the lines that are still in the same row.'
            : `A register of ${company.name}. The file is read in your browser and stays as it is; its lines are saved with the check.`
        }
      />
      <StartPage
        need={[
          'The sales or purchase register, as Excel or CSV',
          'Date, party, number, taxable amount and taxes in columns',
        ]}
        get={[
          'Each line with a problem, and what the problem is',
          'Corrections with the old value beside them',
          'The corrected register and a list of all changes',
        ]}
      >
        <Panel
          title="Register"
          actions={
            <Segmented
              label="Kind of register"
              value={side}
              options={[
                ['sales', 'Sales'],
                ['purchase', 'Purchases'],
              ]}
              onChange={setSide}
            />
          }
        >
          <FileStep
            file={file}
            label="Register"
            empty="XLSX, XLS or CSV"
            was={old?.data.source}
            found={(t) => count(t.docs.length, 'line')}
          />
        </Panel>
        <Panel title="What to check against">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="First day"
              type="date"
              value={from}
              onChange={(e) => setDates({ from: e.target.value, to })}
            />
            <Input
              label="Last day"
              type="date"
              value={to}
              onChange={(e) => setDates({ from, to: e.target.value })}
              error={wrongDates ? 'The last day comes before the first day.' : undefined}
            />
            <Input
              label={`GSTIN of ${company.name}`}
              value={gstin}
              maxLength={15}
              onChange={(e) => setTyped(e.target.value.toUpperCase().trim())}
              hint="Tells whether IGST, or CGST and SGST, is usual for a line. You can leave it empty."
              error={wrongGstin ? 'This is not a valid GSTIN. Check it for a typing mistake.' : undefined}
            />
            <Select
              label="Rounding to ignore"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
              hint="Smaller differences between the sum and the total are not listed."
            >
              <option value="0">None</option>
              <option value="100">Up to 1 rupee</option>
              <option value="500">Up to 5 rupees</option>
              <option value="1000">Up to 10 rupees</option>
            </Select>
          </div>
        </Panel>
        {docs && docs.length > 10_000 && (
          <Alert tone="danger">These are more than 10,000 lines. Choose a shorter time.</Alert>
        )}
        <SaveRow
          saving={saving}
          ready={!!docs && docs.length <= 10_000 && !!from && !!to && !wrongDates && !wrongGstin}
          onSave={() =>
            void saving.save(
              `${name}, ${day(from)} to ${day(to)}`,
              {
                source: (file.chosen?.name ?? old!.data.source).slice(0, 200),
                side,
                gstin,
                from,
                to,
                tolerance: Number(tolerance),
                docs: docs!,
              },
              { fixes: {}, accepted: {} },
            )
          }
        >
          Check the lines
        </SaveRow>
      </StartPage>
    </>
  );
}
