'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  readGstr2bJson,
  readGstr2bSheets,
  readRegister,
  REGISTER_COLUMNS,
  type Gstr2b,
  type LedgerSettings,
  type RegisterColumn,
} from '@accountskit/accounting';
import { api, useApi } from '@accountskit/auth/client';
import type { InvoiceRegister, WorkpaperDetail } from '@accountskit/contracts';
import { Alert, Button, Input, PageHeader, Panel, Segmented, Select } from '@accountskit/ui';
import { PaperForm } from '@/components/assistant/papers';
import {
  bestSheet,
  ColumnChoice,
  FilePick,
  useSheets,
  type Chosen,
} from '@/components/assistant/table-source';
import { useAssistant } from '@/components/assistant/tool';
import { day, month as monthName } from '@/components/save-files';

type Paper = WorkpaperDetail<'gst-reconciliation'>;
const lastDay = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

export default function NewGstReconciliation({
  searchParams,
}: {
  searchParams: Promise<{ paper?: string }>;
}) {
  return (
    <PaperForm<'gst-reconciliation'> searchParams={searchParams} back="All comparisons">
      {(old, reload) => <Form old={old} reload={reload} />}
    </PaperForm>
  );
}

function Form({ old, reload }: { old: Paper | null; reload: () => Promise<unknown> }) {
  const { base, books: path, home, company } = useAssistant();
  const router = useRouter();
  const sheets = useSheets();
  const settings = useApi<LedgerSettings>(`${path}/invoice-settings`);

  // ---- GSTR-2B
  const [portal, setPortal] = useState<{ name: string; file: Gstr2b } | null>(null);
  const [portalError, setPortalError] = useState('');
  const [period, setPeriod] = useState(old?.data.period ?? '');
  const [dates, setDates] = useState(
    old ? { from: `${old.data.period}-01`, to: lastDay(old.data.period) } : { from: '', to: '' },
  );
  const [busy, setBusy] = useState<'portal' | 'books' | 'save' | null>(null);
  const setMonth = (m: string) => {
    setPeriod(m);
    if (/^20\d\d-\d\d$/.test(m)) setDates({ from: `${m}-01`, to: lastDay(m) });
  };
  const choosePortal = async (f: File) => {
    setBusy('portal');
    setPortalError('');
    try {
      if (f.size > 10 * 1024 * 1024) throw new Error('Files can be up to 10 MB.');
      const file = /\.json$/i.test(f.name)
        ? readGstr2bJson(await f.text())
        : readGstr2bSheets(await sheets(f));
      if (file.docs.length > 10_000) throw new Error('This file has more than 10,000 documents.');
      setPortal({ name: f.name, file });
      if (file.period) setMonth(file.period);
    } catch (e) {
      setPortal(null);
      setPortalError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const own = settings.data?.companyGstin;
  const otherCompany = portal?.file.gstin && own && portal.file.gstin !== own ? portal.file.gstin : null;

  // ---- the books
  const [source, setSource] = useState<'keep' | 'invoices' | 'file'>(old ? 'keep' : 'invoices');
  const [chosen, setChosen] = useState<Chosen<RegisterColumn> | null>(null);
  const [booksError, setBooksError] = useState('');
  const validDates = dates.from !== '' && dates.to !== '' && dates.from <= dates.to;
  const approved = useApi<InvoiceRegister>(
    source === 'invoices' && validDates
      ? `${path}/invoices/register?from=${dates.from}&to=${dates.to}`
      : null,
  );
  const chooseBooks = async (f: File) => {
    setBusy('books');
    setBooksError('');
    try {
      setChosen(bestSheet(f.name, await sheets(f), REGISTER_COLUMNS));
    } catch (e) {
      setChosen(null);
      setBooksError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const register = useMemo(() => {
    if (!chosen) return null;
    try {
      return readRegister(chosen.rows, chosen.layout);
    } catch {
      return null; // a column is still missing, and the choice below says which
    }
  }, [chosen]);
  const books = (() => {
    if (source === 'keep') return old!.data.books;
    if (source === 'invoices')
      return approved.data && validDates
        ? { source: `Approved invoices, ${day(dates.from)} to ${day(dates.to)}`, docs: approved.data.docs }
        : null;
    return register && validDates
      ? {
          source: chosen!.name.slice(0, 200),
          docs: register.docs.filter((d) => !d.date || (d.date >= dates.from && d.date <= dates.to)),
        }
      : null;
  })();
  const outside = source === 'file' && register && books ? register.docs.length - books.docs.length : 0;

  const [tolerance, setTolerance] = useState(String(old?.data.tolerance ?? 100));
  const [error, setError] = useState('');
  const portalData = portal
    ? { source: portal.name.slice(0, 200), docs: portal.file.docs }
    : old?.data.portal;
  const ready = portalData && books && books.docs.length <= 10_000 && /^20\d\d-\d\d$/.test(period);
  const submit = async () => {
    setBusy('save');
    setError('');
    try {
      const data = { period, tolerance: Number(tolerance), books, portal: portalData };
      if (old) {
        await api('PATCH', `${base}/${old.id}`, { version: old.version, data });
        await reload();
        router.push(`${home}/${old.id}`);
      } else {
        const { id } = await api<{ id: string }>('POST', base, {
          tool: 'gst-reconciliation',
          title: monthName(period),
          data: { ...data, confirmed: [], rejected: [], notes: {} },
        });
        router.push(`${home}/${id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const problems = source === 'file' ? (register?.problems ?? []) : [];

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={old ? `Change the files of ${old.title}` : 'New comparison'}
        description={
          old
            ? 'Your notes and decisions stay with the documents that are still there.'
            : `For the books of ${company.name}. The files are read in your browser; the documents in them are saved with the comparison.`
        }
      />
      <div className="space-y-5">
        <Panel title="1. GSTR-2B" note="From the GST portal: Returns, GSTR-2B, Download. JSON or Excel.">
          <FilePick
            label="GSTR-2B file"
            accept=".json,.xlsx,.xls"
            busy={busy === 'portal'}
            name={portal?.name ?? old?.data.portal.source ?? null}
            note={
              portal
                ? count(portal.file.docs.length, 'invoice or note', 'invoices and notes')
                : old
                  ? `${count(old.data.portal.docs.length, 'invoice or note', 'invoices and notes')}, from before`
                  : 'JSON, XLSX or XLS, up to 10 MB'
            }
            onFile={(f) => void choosePortal(f)}
          />
          {portalError && <Below tone="danger">{portalError}</Below>}
          {otherCompany && (
            <Below tone="warning">
              This file belongs to GSTIN {otherCompany}, but {company.name} has {own}. Check that it is the
              right one.
            </Below>
          )}
          {portal && portal.file.leftOut.length > 0 && (
            <Below tone="info">
              Not compared: {portal.file.leftOut.map((x) => `${x.count} ${x.what}`).join(', ')}. Check these
              on the portal.
            </Below>
          )}
          {portalData && (
            <div className="mt-4 max-w-56">
              <Input
                label="Month"
                type="month"
                value={period}
                min="2017-07"
                onChange={(e) => setMonth(e.target.value)}
                className="h-11!"
              />
            </div>
          )}
        </Panel>

        <Panel title="2. Your purchases">
          <div className="max-w-full overflow-x-auto">
            <Segmented
              label="Where the purchases come from"
              value={source}
              onChange={setSource}
              options={[
                ...(old ? ([['keep', 'As before']] as const) : []),
                ['invoices', 'Invoices approved here'],
                ['file', 'A purchase register'],
              ]}
            />
          </div>
          {source === 'keep' && (
            <p className="mt-4 text-sm">
              {old!.data.books.source}: {count(old!.data.books.docs.length, 'document')}
            </p>
          )}
          {source === 'file' && (
            <div className="mt-4">
              <FilePick
                label="Purchase register"
                accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt"
                busy={busy === 'books'}
                name={chosen?.name ?? null}
                note={
                  chosen
                    ? register
                      ? count(register.docs.length, 'document') + ' read'
                      : undefined
                    : "Excel or CSV, with a column for the supplier's GSTIN"
                }
                onFile={(f) => void chooseBooks(f)}
              />
              {booksError && <Below tone="danger">{booksError}</Below>}
              {chosen && <ColumnChoice chosen={chosen} wanted={REGISTER_COLUMNS} onChange={setChosen} />}
            </div>
          )}
          {source !== 'keep' && (
            <>
              <div className="mt-4 grid max-w-md gap-4 sm:grid-cols-2">
                <Input
                  label="Invoices dated from"
                  type="date"
                  value={dates.from}
                  onChange={(e) => setDates({ ...dates, from: e.target.value })}
                  className="h-11!"
                />
                <Input
                  label="To"
                  type="date"
                  value={dates.to}
                  onChange={(e) => setDates({ ...dates, to: e.target.value })}
                  className="h-11!"
                  error={dates.from && dates.to && !validDates ? 'Choose a later day.' : undefined}
                />
              </div>
              <p className="mt-2 text-caption text-muted">
                Suppliers sometimes report late. Start a few months earlier to find those invoices as well.
              </p>
            </>
          )}
          {source === 'invoices' && !validDates && (
            <p className="mt-4 text-sm">Choose the GSTR-2B file or the days first.</p>
          )}
          {source === 'invoices' && approved.error && <Below tone="danger">{approved.error.message}</Below>}
          {source === 'invoices' && approved.data && validDates && (
            <Below tone={approved.data.docs.length ? 'success' : 'warning'}>
              {approved.data.docs.length
                ? `${count(approved.data.docs.length, 'approved invoice')} with a GSTIN.`
                : 'No approved invoice with a GSTIN on these days. Approve invoices in Invoice to Accounting, or use a purchase register.'}
              {approved.data.waiting > 0 &&
                ` ${count(approved.data.waiting, 'invoice still waits', 'invoices still wait')} for approval and ${approved.data.waiting === 1 ? 'is' : 'are'} not included.`}
              {approved.data.unregistered > 0 &&
                ` ${count(approved.data.unregistered, 'invoice has', 'invoices have')} no supplier GSTIN and cannot be in GSTR-2B.`}
            </Below>
          )}
          {source === 'file' && register && (outside > 0 || register.unregistered > 0) && (
            <Below tone="info">
              Left out:{' '}
              {[
                outside > 0 && `${count(outside, 'document')} from other days`,
                register.unregistered > 0 && `${count(register.unregistered, 'purchase')} without a GSTIN`,
              ]
                .filter(Boolean)
                .join(', ')}
              .
            </Below>
          )}
          {problems.length > 0 && (
            <div className="mt-3">
              <Alert tone="warning" title={count(problems.length, 'row needs a look', 'rows need a look')}>
                <ul className="mt-1 space-y-0.5">
                  {problems.slice(0, 8).map((p, i) => (
                    <li key={i}>
                      Row {p.row}: {p.message}
                    </li>
                  ))}
                  {problems.length > 8 && <li>and {problems.length - 8} more</li>}
                </ul>
              </Alert>
            </div>
          )}
        </Panel>

        <Panel title="3. How exact">
          <div className="max-w-xs">
            <Select
              label="Differences to ignore"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
              hint="For each amount. Suppliers round differently."
              className="h-11!"
            >
              <option value="0">None</option>
              <option value="100">Up to 1.00</option>
              <option value="500">Up to 5.00</option>
              <option value="1000">Up to 10.00</option>
            </Select>
          </div>
        </Panel>
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex justify-end">
          <Button busy={busy === 'save'} disabled={!ready || busy !== null} onClick={() => void submit()}>
            Compare
          </Button>
        </div>
      </div>
    </div>
  );
}
const Below = ({
  tone,
  children,
}: {
  tone: 'danger' | 'warning' | 'info' | 'success';
  children: React.ReactNode;
}) => (
  <div className="mt-3">
    <Alert tone={tone}>{children}</Alert>
  </div>
);
