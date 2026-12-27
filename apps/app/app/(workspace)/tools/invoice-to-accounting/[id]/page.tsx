'use client';
import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkInvoice, GST_STATES, type FieldReading } from '@accountskit/accounting';
import { api, RequestError, useApi } from '@accountskit/auth/client';
import type { ExportFile, InvoiceDetail, InvoiceItem } from '@accountskit/contracts';
import {
  Alert,
  Button,
  Confirm,
  cx,
  Input,
  Loaded,
  Panel,
  Segmented,
  Select,
  Status,
  Textarea,
  useToast,
  when,
} from '@accountskit/ui';
import type { DocumentReader } from '@/components/document-reader';
import { fromDraft, toDraft, type Draft } from '@/components/invoice/draft';
import { Checked, COMPACT, DocumentView, History, Lines, Voucher } from '@/components/invoice/parts';
import { HOME, useInvoiceTool } from '@/components/invoice/tool';
import { day, saveFiles } from '@/components/save-files';
import { useWorkspace } from '@/components/workspace';

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { base } = useInvoiceTool();
  const one = useApi<InvoiceDetail>(`${base}/${id}`);
  return (
    <Loaded data={one.data} error={one.error} retry={one.mutate} back={{ href: HOME, label: 'All invoices' }}>
      {(invoice) => <Editor key={invoice.id} invoice={invoice} reload={one.mutate} />}
    </Loaded>
  );
}

type Field = InvoiceDetail['unchecked'][number];
type Head = Exclude<keyof Draft, 'lines'>;
const TODAY = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

function Editor({ invoice, reload }: { invoice: InvoiceDetail; reload: () => Promise<unknown> }) {
  const router = useRouter();
  const toast = useToast();
  const { can, ws } = useWorkspace();
  const { base, company, settings, reader: readerSrc } = useInvoiceTool();
  const url = `${base}/${invoice.id}`;
  const locked = invoice.status !== 'review' || !can('tools.launch');
  const saved = useMemo(() => toDraft(invoice.data), [invoice]);
  const [draft, setDraft] = useState(saved);
  const [unchecked, setUnchecked] = useState(invoice.unchecked);
  // A new version fills the form anew. Until then, what is being typed stays.
  const [version, setVersion] = useState(invoice.version);
  if (version !== invoice.version) {
    setVersion(invoice.version);
    setDraft(saved);
    setUnchecked(invoice.unchecked);
  }
  const dirty =
    unchecked.length !== invoice.unchecked.length || JSON.stringify(draft) !== JSON.stringify(saved);
  const { data, bad } = fromDraft(draft);
  const issues = checkInvoice(data, {
    today: TODAY(company.timezone),
    currency: company.currency,
    companyGstin: settings.companyGstin,
  });
  const errors = issues.filter((i) => i.level === 'error');
  const twins = invoice.duplicates;
  const approvedTwin = twins.find((t) => t.status !== 'review' && t.why !== 'amount');
  const wrong = Object.keys(bad).length > 0;

  // ---- the document
  const [view, setView] = useState<'form' | 'document'>('form');
  const reader = useRef<DocumentReader>(null);
  const place = useRef<FieldReading | null>(null);
  // The document may open after a field was chosen, or be hidden at that moment: the mark is then set again.
  const onReader = useCallback((r: DocumentReader) => {
    reader.current = r;
    r.highlight(place.current);
  }, []);
  useEffect(() => {
    if (view === 'document') reader.current?.highlight(place.current);
  }, [view]);
  const look = (reading: FieldReading | null, show = false) => {
    place.current = reading;
    reader.current?.highlight(reading);
    if (show) setView('document');
  };
  const compared = (f: Field) => setUnchecked((all) => all.filter((x) => x !== f));

  // ---- fields
  const set = (f: Head, v: string) => {
    setDraft((d) => ({ ...d, [f]: v }));
    // A field that somebody has corrected has been compared.
    compared(f as Field);
  };
  const problemOf = (f: string) =>
    bad[f] ? { level: 'error' as const, message: bad[f] } : issues.find((i) => i.field === f);
  const wrap = (f: Field, control: React.ReactNode, className?: string) => (
    <div className={className}>
      <Checked
        field={f}
        doubtful={!locked && unchecked.includes(f)}
        problem={locked ? undefined : problemOf(f)}
        reading={invoice.reading[f]}
        onCompared={compared}
        onLook={look}
      >
        {control}
      </Checked>
    </div>
  );
  const input = (f: Head & Field, label: string, more: object = {}, className?: string) =>
    wrap(
      f,
      <Input
        label={label}
        value={draft[f]}
        disabled={locked}
        onChange={(e) => set(f, e.target.value)}
        className={COMPACT}
        {...more}
      />,
      className,
    );
  const amount = (f: Head & Field, label: string, strong = false) =>
    wrap(
      f,
      <label className="flex items-center justify-between gap-3">
        <span className={cx('text-sm', strong ? 'font-bold text-ink' : 'text-body')}>{label}</span>
        <input
          inputMode="decimal"
          value={draft[f]}
          disabled={locked}
          onChange={(e) => set(f, e.target.value)}
          aria-invalid={bad[f] ? true : undefined}
          className={cx(
            'tnum h-11 w-40 max-w-[55%] rounded-sm border border-hairline bg-canvas px-3 text-right text-sm text-ink hover:border-muted-soft disabled:bg-surface-sunken',
            strong && 'font-bold',
          )}
        />
      </label>,
    );

  // ---- actions
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [ask, setAsk] = useState<'delete' | 'duplicate' | null>(null);
  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError({ code: e instanceof RequestError ? e.code : '', message: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    if (!dirty) return invoice.version;
    return (await api<{ version: number }>('PUT', url, { version: invoice.version, data, unchecked }))
      .version;
  };
  const approve = async (acceptDuplicate = false) => {
    const version = await save();
    try {
      await api('POST', `${url}/approve`, { version, acceptDuplicate });
      toast('Invoice approved');
    } finally {
      // Saving may have worked even when the approval did not.
      await reload();
    }
  };
  const download = async (format: 'tally' | 'csv') => {
    const r = await api<{ files: ExportFile[] }>('POST', `${base}/export`, { ids: [invoice.id], format });
    saveFiles(r.files);
    toast('Two files were downloaded');
    await reload();
  };
  const next = useApi<{ items: InvoiceItem[] }>(
    invoice.status === 'review' ? null : `${base}?status=review&limit=1`,
  );
  const nextId = next.data?.items[0]?.id;

  // ---- nothing typed is lost by a click on the menu or a closed tab
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const stop = new AbortController();
    window.addEventListener('beforeunload', (e) => e.preventDefault(), { signal: stop.signal });
    document.addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element).closest?.('a[href]');
        if (!a || a.getAttribute('target') || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const to = new URL((a as HTMLAnchorElement).href);
        if (to.origin !== location.origin || to.pathname === location.pathname) return;
        e.preventDefault();
        e.stopPropagation();
        setLeaving(to.pathname + to.search);
      },
      { capture: true, signal: stop.signal },
    );
    return () => stop.abort();
  }, [dirty]);

  const hasView = Boolean(invoice.file?.available && readerSrc);
  const title = invoice.data.invoiceNumber || invoice.file?.name || 'New invoice';
  return (
    <>
      <Link
        href={HOME}
        className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
      >
        <ArrowLeft size={16} aria-hidden />
        All invoices
      </Link>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-bold tracking-tight">
            <span className="min-w-0 break-words">{title}</span>
            <Status value={invoice.status} />
          </h1>
          <p className="mt-1 text-sm text-muted">
            {invoice.data.supplierName || 'Without a supplier'}
            {invoice.approvedAt &&
              `, approved by ${invoice.approvedBy ?? 'a former member'} on ${when(invoice.approvedAt)}`}
          </p>
        </div>
        {can('tools.launch') && invoice.status !== 'review' && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="tertiary"
              busy={busy === 'reopen'}
              disabled={busy !== null}
              onClick={() =>
                void act('reopen', async () => {
                  await api('POST', `${url}/reopen`, { version: invoice.version });
                  await reload();
                })
              }
            >
              Correct it
            </Button>
            <Button
              size="sm"
              variant="tertiary"
              busy={busy === 'csv'}
              disabled={busy !== null}
              onClick={() => void act('csv', () => download('csv'))}
            >
              Export as CSV
            </Button>
            <Button
              size="sm"
              variant={nextId ? 'secondary' : 'primary'}
              busy={busy === 'tally'}
              disabled={busy !== null}
              onClick={() => void act('tally', () => download('tally'))}
            >
              {busy !== 'tally' && <Download size={16} aria-hidden />}
              {invoice.status === 'exported' ? 'Export to Tally again' : 'Export to Tally'}
            </Button>
            {nextId && (
              <Button size="sm" onClick={() => router.push(`${HOME}/${nextId}`)}>
                Review the next one
              </Button>
            )}
          </div>
        )}
      </header>

      {hasView && (
        <div className="mb-4 xl:hidden">
          <Segmented
            label="Show"
            value={view}
            onChange={setView}
            options={[
              ['form', 'Details'],
              ['document', 'Document'],
            ]}
          />
        </div>
      )}
      <div className={cx(hasView && 'gap-5 xl:grid xl:grid-cols-2')}>
        {hasView && (
          <div
            className={cx(
              'h-[calc(100dvh-220px)] min-h-96 xl:sticky xl:top-[calc(var(--bar)+16px)] xl:block xl:h-[calc(100dvh-var(--bar)-32px)]',
              view === 'form' && 'max-xl:hidden',
            )}
          >
            <DocumentView file={invoice.file!} onReader={onReader} />
          </div>
        )}
        <div
          className={cx(
            'min-w-0 space-y-5',
            !hasView && 'max-w-3xl',
            hasView && view === 'document' && 'max-xl:hidden',
          )}
        >
          {invoice.file && !invoice.file.available && (
            <Alert tone="warning">
              The document {invoice.file.name} was deleted. The figures are still here.
            </Alert>
          )}
          {!locked && twins.length > 0 && (
            <Alert
              tone="warning"
              title={approvedTwin ? 'This bill is approved already' : 'This bill may be here twice'}
            >
              {twins.map((t) => (
                <Link key={t.id} href={`${HOME}/${t.id}`} className="block font-semibold underline">
                  {t.invoiceNumber || 'Without a number'}, {t.supplierName || 'without a supplier'}
                  {t.invoiceDate && `, ${day(t.invoiceDate)}`}
                  {t.why === 'file' && ' (the same file)'}
                  {t.why === 'amount' && ' (another number, but the same day and total)'}
                </Link>
              ))}
            </Alert>
          )}
          {!locked && (errors.length > 0 || unchecked.length > 0 || wrong) && (
            <Alert tone="warning" title="Before you approve">
              <ul className="list-disc space-y-0.5 pl-4">
                {Object.keys(bad).length > 0 && <li>Correct the fields marked in red.</li>}
                {!wrong && errors.map((e, i) => <li key={i}>{e.message}</li>)}
                {unchecked.length > 0 && (
                  <li>
                    {unchecked.length === 1
                      ? 'One field may have been misread. Compare it with the document.'
                      : `${unchecked.length} fields may have been misread. Compare them with the document.`}
                  </li>
                )}
              </ul>
            </Alert>
          )}

          <Panel title="Supplier and invoice">
            <div className="grid gap-4 sm:grid-cols-2">
              {input('supplierName', 'Supplier', { maxLength: 200 }, 'sm:col-span-2')}
              {input('supplierGstin', 'Supplier GSTIN', { maxLength: 20 })}
              {input('buyerGstin', 'Buyer GSTIN', { maxLength: 20 })}
              {input('invoiceNumber', 'Invoice number', { maxLength: 60 })}
              {input('invoiceDate', 'Invoice date', { type: 'date' })}
              {input('dueDate', 'Due date', { type: 'date' })}
              {wrap(
                'placeOfSupply',
                <Select
                  label="Place of supply"
                  value={draft.placeOfSupply}
                  disabled={locked}
                  onChange={(e) => set('placeOfSupply', e.target.value)}
                  className={COMPACT}
                >
                  <option value="">Not stated</option>
                  {Object.entries(GST_STATES)
                    .sort(([, a], [, b]) => a.localeCompare(b))
                    .map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                </Select>,
              )}
              {(draft.currency !== company.currency || invoice.data.currency !== company.currency) &&
                wrap(
                  'currency',
                  <Select
                    label="Currency"
                    value={draft.currency}
                    disabled={locked}
                    onChange={(e) => set('currency', e.target.value)}
                    className={COMPACT}
                  >
                    {[...new Set([company.currency, invoice.data.currency])].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>,
                )}
            </div>
          </Panel>

          <Panel title="Lines" note="Amounts before tax">
            {wrap(
              'lines',
              <Lines
                lines={draft.lines}
                bad={bad}
                locked={locked}
                ledger={draft.purchaseLedger || settings.purchaseLedger}
                onChange={(lines) => {
                  setDraft((d) => ({ ...d, lines }));
                  compared('lines');
                }}
              />,
            )}
            {!locked &&
              issues.filter((i) => i.field.startsWith('lines.') && i.level === 'warning').length > 0 && (
                <ul className="mt-2 space-y-1 text-caption text-warning-deep">
                  {issues
                    .filter((i) => i.field.startsWith('lines.') && i.level === 'warning')
                    .map((i, n) => (
                      <li key={n}>{i.message}</li>
                    ))}
                </ul>
              )}
          </Panel>

          <Panel title="Amounts">
            <div className="space-y-2">
              {amount('taxable', 'Amount before tax')}
              {amount('cgst', 'CGST')}
              {amount('sgst', 'SGST or UTGST')}
              {amount('igst', 'IGST')}
              {amount('cess', 'Cess')}
              {amount('roundOff', 'Round-off')}
              {amount('total', 'Total', true)}
            </div>
          </Panel>

          <Panel title="Booking" note="What an export will write in your books">
            <div className="mb-4 grid gap-4 sm:grid-cols-2">
              <Input
                label="Supplier ledger"
                value={draft.supplierLedger}
                placeholder={data.supplierName}
                disabled={locked}
                maxLength={100}
                onChange={(e) => setDraft((d) => ({ ...d, supplierLedger: e.target.value }))}
                className={COMPACT}
              />
              <Input
                label="Purchase or expense ledger"
                value={draft.purchaseLedger}
                placeholder={settings.purchaseLedger}
                disabled={locked}
                maxLength={100}
                onChange={(e) => setDraft((d) => ({ ...d, purchaseLedger: e.target.value }))}
                className={COMPACT}
              />
            </div>
            <Voucher data={data} />
            <div className="mt-4">
              <Textarea
                label="Note"
                hint="Added to the narration."
                rows={2}
                value={draft.note}
                disabled={locked}
                maxLength={500}
                onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
              />
            </div>
          </Panel>

          <Panel title="History">
            <History events={invoice.events} />
          </Panel>

          {error && (
            <Alert tone="danger">
              {error.message}
              {error.code === 'INVOICE_CHANGED' && (
                <Button size="sm" variant="secondary" className="mt-2 flex!" onClick={() => void reload()}>
                  Load it again
                </Button>
              )}
            </Alert>
          )}
          {!locked && (
            <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-hairline bg-canvas px-4 py-3 md:mx-0 md:rounded-md md:border md:shadow-card">
              <Button size="sm" variant="tertiary" className="mr-auto" onClick={() => setAsk('delete')}>
                Delete
              </Button>
              <Button
                size="sm"
                variant="secondary"
                busy={busy === 'save'}
                disabled={!dirty || wrong || busy !== null}
                onClick={() =>
                  void act('save', async () => {
                    await save();
                    await reload();
                    toast('Invoice saved');
                  })
                }
              >
                Save
              </Button>
              <Button
                size="sm"
                busy={busy === 'approve'}
                disabled={wrong || errors.length > 0 || unchecked.length > 0 || busy !== null}
                onClick={() => (approvedTwin ? setAsk('duplicate') : void act('approve', () => approve()))}
              >
                Approve
              </Button>
            </div>
          )}
        </div>
      </div>

      <Confirm
        open={ask === 'delete'}
        onClose={() => setAsk(null)}
        danger
        title="Delete this invoice?"
        body={
          invoice.file
            ? 'The figures disappear for everyone. The document stays under Documents.'
            : 'The figures disappear for everyone.'
        }
        action="Delete"
        onConfirm={async () => {
          await api('DELETE', url);
          toast('Invoice deleted');
          router.push(HOME);
        }}
      />
      <Confirm
        open={ask === 'duplicate'}
        onClose={() => setAsk(null)}
        title="Approve it a second time?"
        body={`Invoice ${approvedTwin?.invoiceNumber} from ${approvedTwin?.supplierName} is already approved. Go on only if this is a different bill.`}
        action="It is a different bill"
        onConfirm={() => approve(true)}
      />
      <Confirm
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        danger
        title="Leave without saving?"
        body={`Your changes to ${title} in ${ws.name} are not saved.`}
        action="Leave"
        onConfirm={async () => {
          setDraft(saved);
          setUnchecked(invoice.unchecked);
          router.push(leaving!);
        }}
      />
    </>
  );
}
