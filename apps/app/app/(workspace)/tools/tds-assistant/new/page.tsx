'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  FileProblem,
  readPan,
  readTds,
  taxYearName,
  taxYearOf,
  TDS_COLUMNS,
  TDS_RULES,
  type TdsColumn,
  type TdsPayment,
} from '@accountskit/accounting';
import { api, useApi } from '@accountskit/auth/client';
import type { InvoiceRegister, WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Button, PageHeader, Panel, Segmented, Select } from '@accountskit/ui';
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

type Paper = WorkpaperDetail<'tds-assistant'>;
const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const FIRST = 2026;

export default function NewTdsCheck({ searchParams }: { searchParams: Promise<{ paper?: string }> }) {
  return (
    <PaperForm<'tds-assistant'> searchParams={searchParams} back="All checks">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { base, books, home, company } = useAssistant();
  const router = useRouter();
  const sheets = useSheets();
  const [now] = useState(() => Math.max(FIRST, taxYearOf(new Date().toISOString().slice(0, 10))));
  const [year, setYear] = useState(old?.data.year ?? now);
  const [from, to] = [`${year}-04-01`, `${year + 1}-03-31`];
  const [source, setSource] = useState<'file' | 'invoices'>('file');
  const [chosen, setChosen] = useState<Chosen<TdsColumn> | null>(null);
  const [busy, setBusy] = useState<'file' | 'save' | null>(null);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const register = useMemo(() => {
    if (!chosen) return null;
    try {
      return readTds(chosen.rows, chosen.layout);
    } catch (e) {
      if (!(e instanceof FileProblem)) throw e;
      return null; // the list of columns names what is missing
    }
  }, [chosen]);
  const approved = useApi<InvoiceRegister>(
    source === 'invoices' ? `${books}/invoices/register?from=${from}&to=${to}&all=1` : null,
  );
  const all: TdsPayment[] | null =
    source === 'file'
      ? (register?.payments ?? null)
      : (approved.data?.docs.map((d) => ({
          date: d.date!,
          name: d.name || d.gstin,
          pan: readPan(d.gstin),
          nature: '',
          number: d.number,
          amount: d.taxable,
          tds: 0,
        })) ?? null);
  const inYear = all?.filter((p) => p.date >= from && p.date <= to) ?? null;
  const outside = all && inYear ? all.length - inYear.length : 0;
  const choose = async (f: File) => {
    setBusy('file');
    setFailed('');
    try {
      setChosen(bestSheet(f.name, await sheets(f), TDS_COLUMNS));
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
    const data = {
      year,
      source: source === 'file' ? chosen!.name.slice(0, 200) : `Approved invoices of ${taxYearName(year)}`,
      payments: inYear!,
    };
    const title = `TDS ${taxYearName(year)}`;
    try {
      if (old) {
        await api('PATCH', `${base}/${old.id}`, { version: old.version, title, data });
        await reload();
        router.push(`${home}/${old.id}`);
      } else {
        const { id } = await api<{ id: string }>('POST', base, {
          tool: 'tds-assistant',
          title,
          data: { ...data, rules: TDS_RULES, checked: false, choices: {}, notes: {} },
        });
        router.push(`${home}/${id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  return (
    <>
      <PageHeader
        title={old ? 'Change the payments' : 'New check'}
        description={
          old
            ? 'What you chose for each payee, your rates and your notes stay.'
            : `Payments by ${company.name} to people and firms in India, without salaries. The file is read in your browser; the payments in it are saved with the check.`
        }
      />
      <StartPage
        need={[
          'Bills or payments from 1 April on',
          'Date, party and amount without GST',
          'If you have them: PAN, expense ledger and tax deducted',
        ]}
        get={[
          'Payees where too little or too much was deducted',
          'The bill with which a limit was passed',
          'The check, as CSV',
        ]}
      >
        <Panel
          title="1. Tax year"
          note="The limits count from April. So the list has to begin in April, too."
        >
          <div className="max-w-56">
            <Select label="Tax year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {Array.from({ length: Math.max(now, year) - FIRST + 1 }, (_, i) => FIRST + i).map((y) => (
                <option key={y} value={y}>
                  {taxYearName(y)}
                </option>
              ))}
            </Select>
          </div>
        </Panel>
        <Panel title="2. Bills and payments">
          <Segmented
            label="Where the payments come from"
            value={source}
            onChange={setSource}
            options={[
              ['file', 'A list'],
              ['invoices', 'Invoices approved here'],
            ]}
          />
          {source === 'file' ? (
            <div className="mt-4">
              <FilePick
                label="List of payments"
                accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt"
                busy={busy === 'file'}
                name={chosen?.name ?? null}
                note={
                  register
                    ? count(register.payments.length, 'payment')
                    : chosen
                      ? undefined
                      : 'Excel or CSV with date, payee and amount. PAN, kind of expense and TDS help.'
                }
                onFile={(f) => void choose(f)}
              />
              {failed && (
                <div className="mt-3">
                  <Alert tone="danger">{failed}</Alert>
                </div>
              )}
              {chosen && <ColumnChoice chosen={chosen} wanted={TDS_COLUMNS} onChange={setChosen} />}
              {register && <Problems list={register.problems} />}
            </div>
          ) : (
            <div className="mt-4 text-sm">
              {approved.error && <Alert tone="danger">{approved.error.message}</Alert>}
              {approved.data && (
                <Alert tone={approved.data.docs.length ? 'success' : 'warning'}>
                  {approved.data.docs.length
                    ? `${count(approved.data.docs.length, 'approved invoice')} in ${taxYearName(year)}. `
                    : `No approved invoice in ${taxYearName(year)}. `}
                  {approved.data.waiting > 0 &&
                    `${count(approved.data.waiting, 'invoice still waits', 'invoices still wait')} for approval. `}
                  Invoices do not say what was deducted, so each one counts as not deducted yet.
                </Alert>
              )}
            </div>
          )}
          {outside > 0 && (
            <div className="mt-3">
              <Alert tone="info">
                Left out: {count(outside, 'payment')} outside the tax year {taxYearName(year)}.
              </Alert>
            </div>
          )}
        </Panel>
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex justify-end">
          <Button
            busy={busy === 'save'}
            disabled={!inYear?.length || inYear.length > 10_000 || busy !== null}
            onClick={() => void submit()}
          >
            Check
          </Button>
        </div>
      </StartPage>
    </>
  );
}
