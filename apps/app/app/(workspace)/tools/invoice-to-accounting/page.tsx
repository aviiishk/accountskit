'use client';
import { CircleAlert, CircleCheck, Clock, LoaderCircle, Receipt, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useRef, useState } from 'react';
import { formatMinor, readInvoice } from '@accountskit/accounting';
import { api, RequestError, useApi, usePages } from '@accountskit/auth/client';
import type { ExportFile, InvoiceCounts, InvoiceItem, InvoiceStatus } from '@accountskit/contracts';
import {
  Alert,
  Button,
  Empty,
  Loaded,
  More,
  PageHeader,
  Panel,
  SearchBar,
  Segmented,
  Status,
  Table,
  Td,
  useToast,
} from '@accountskit/ui';
import { bytesOf, inTime, ReaderFrame, type DocumentReader } from '@/components/document-reader';
import { DropFiles } from '@/components/drop-files';
import { LedgerDialog } from '@/components/invoice/ledger-dialog';
import { HOME, useInvoiceTool } from '@/components/invoice/tool';
import { day, saveFiles } from '@/components/save-files';
import { useWorkspace } from '@/components/workspace';

interface Job {
  key: number;
  file: File;
  state: 'waiting' | 'working' | 'done' | 'failed';
  note: string;
  invoice?: string;
  /** The document is stored already: trying again must not store it twice. */
  stored?: string;
  /** The file is fine and the connection was not, so the same file can be tried again. */
  again?: boolean;
}
const LIMIT = 10 * 1024 * 1024;
const NOTHING = readInvoice([]).data;

export default function Invoices() {
  const { ws, can } = useWorkspace();
  const { base, company, reader: src, settings } = useInvoiceTool();
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim());
  const list = usePages<InvoiceItem>(
    `${base}?${new URLSearchParams({ ...(status !== 'all' && { status }), ...(search && { q: search }) })}`,
  );
  const counts = useApi<{ counts: InvoiceCounts }>(`${base}?limit=1`);
  const n = counts.data?.counts;
  const works = can('tools.launch');
  const refresh = () => Promise.all([list.refresh(), counts.mutate()]);
  const toast = useToast();
  const router = useRouter();

  // ---- reading files, one after the other: OCR keeps a processor busy
  const reader = useRef<PromiseWithResolvers<DocumentReader>>(null);
  reader.current ??= Promise.withResolvers<DocumentReader>();
  const input = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const line = useRef(Promise.resolve());
  const next = useRef(0);
  const change = (key: number, to: Partial<Job>) =>
    setJobs((all) => all.map((j) => (j.key === key ? { ...j, ...to } : j)));
  const work = async ({ key, file, stored: before }: Job) => {
    try {
      if (file.size > LIMIT) throw new Error('Files can be up to 10 MB. Scan it at a lower quality.');
      if (!/\.(pdf|png|jpe?g)$/i.test(file.name))
        throw new Error('This kind of file cannot be read. Add a PDF, PNG or JPG.');
      change(key, { state: 'working', note: 'Reading' });
      const bytes = await bytesOf(file);
      const pages = await (
        await inTime(reader.current!.promise)
      ).read(bytes, (note) => change(key, { note }));
      const { data, fields } = readInvoice(pages, settings);
      change(key, { note: 'Saving' });
      const form = new FormData();
      form.set('file', file);
      form.set('companyId', company.id);
      const stored = before ?? (await api<{ id: string }>('POST', `/workspaces/${ws.id}/files`, form)).id;
      change(key, { stored });
      const { id } = await api<{ id: string }>('POST', base, { fileId: stored, data, reading: fields });
      change(key, {
        state: 'done',
        note:
          data.total || data.invoiceNumber ? 'Ready to review' : 'Nothing was recognised. Enter it by hand.',
        invoice: id,
      });
      await refresh();
    } catch (e) {
      // After a timeout it is not known whether it was saved, so the person looks first.
      const again = e instanceof RequestError && e.code !== 'TIMEOUT' && (e.status === 0 || e.status >= 500);
      change(key, { state: 'failed', note: (e as Error).message, again });
    }
  };
  const add = (files: File[]) => {
    const fresh = files.map((file): Job => ({
      key: next.current++,
      file,
      state: 'waiting',
      note: 'Waiting',
    }));
    setJobs((all) => [...all.filter((j) => j.state !== 'done'), ...fresh]);
    for (const job of fresh) line.current = line.current.then(() => work(job));
  };
  const retry = (job: Job) => {
    change(job.key, { state: 'waiting', note: 'Waiting' });
    line.current = line.current.then(() => work(job));
  };
  const busy = jobs.some((j) => j.state === 'waiting' || j.state === 'working');

  const [ledgers, setLedgers] = useState(false);
  const [exporting, setExporting] = useState<'tally' | 'csv' | null>(null);
  const [exported, setExported] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (format: 'tally' | 'csv') => {
    setExporting(format);
    setExported(null);
    try {
      const r = await api<{ count: number; more: number; files: ExportFile[] }>('POST', `${base}/export`, {
        ids: 'approved',
        format,
      });
      saveFiles(r.files);
      setExported({
        ok: true,
        text:
          `${r.count} ${r.count === 1 ? 'invoice was' : 'invoices were'} written to two files. ` +
          (format === 'tally'
            ? 'In Tally Prime, import the file that starts with 1 as masters, then the one that starts with 2 as transactions.'
            : 'One has a row for each invoice, the other a row for each line.') +
          (r.more ? ' More invoices are waiting: export again for the next 500.' : ''),
      });
      await refresh();
    } catch (e) {
      setExported({ ok: false, text: (e as Error).message });
    } finally {
      setExporting(null);
    }
  };
  const byHand = async () => {
    try {
      const { id } = await api<{ id: string }>('POST', base, {
        fileId: null,
        data: { ...NOTHING, currency: company.currency },
        reading: {},
      });
      router.push(`${HOME}/${id}`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      {src && <ReaderFrame hidden src={src} onReady={(r) => reader.current!.resolve(r)} />}
      <DropFiles
        enabled={works && !ledgers}
        title="Drop purchase invoices to read them"
        note={`For the books of ${company.name}`}
        onFiles={add}
      />
      <PageHeader
        title="Invoice to Accounting"
        description={
          <>
            Purchase invoices of <b className="text-ink">{company.name}</b>. Add a PDF or a photo, compare it
            with what was read, then export it to your books.
          </>
        }
        actions={
          works && (
            <>
              <Button size="sm" variant="tertiary" onClick={() => setLedgers(true)}>
                Ledger names
              </Button>
              <Button size="sm" variant="tertiary" onClick={() => void byHand()}>
                Enter by hand
              </Button>
              <Button size="sm" className="max-md:order-first" onClick={() => input.current?.click()}>
                <Upload size={16} aria-hidden />
                Add invoices
              </Button>
            </>
          )
        }
      />
      {works && (
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          aria-label="Choose invoices to read"
          accept=".pdf,.png,.jpg,.jpeg"
          onChange={(e) => {
            add([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      )}

      {jobs.length > 0 && (
        <Panel
          title={busy ? 'Reading your files' : 'Files you added'}
          note={busy ? 'Keep this page open until they are read.' : undefined}
          className="mb-5"
          actions={
            !busy && (
              <Button size="sm" variant="tertiary" onClick={() => setJobs([])}>
                Clear list
              </Button>
            )
          }
        >
          <ul aria-live="polite" className="divide-y divide-hairline-soft">
            {jobs.map((j) => (
              <li key={j.key} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                {j.state === 'waiting' && <Clock size={18} className="shrink-0 text-muted" aria-hidden />}
                {j.state === 'working' && (
                  <LoaderCircle size={18} className="ak-spin shrink-0 text-primary" aria-hidden />
                )}
                {j.state === 'done' && (
                  <CircleCheck size={18} className="shrink-0 text-success-deep" aria-hidden />
                )}
                {j.state === 'failed' && (
                  <CircleAlert size={18} className="shrink-0 text-[#b91c1c]" aria-hidden />
                )}
                <span className="min-w-0 flex-1 basis-40 break-words text-ink">{j.file.name}</span>
                <span className={j.state === 'failed' ? 'text-[#b91c1c]' : 'text-muted'}>{j.note}</span>
                {j.state === 'failed' && j.again && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Try ${j.file.name} again`}
                    onClick={() => retry(j)}
                  >
                    Try again
                  </Button>
                )}
                {j.invoice && (
                  <Link
                    href={`${HOME}/${j.invoice}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline md:min-h-9"
                    aria-label={`Review ${j.file.name}`}
                  >
                    Review
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {exported && (
        <div className="mb-5">
          <Alert tone={exported.ok ? 'success' : 'danger'}>{exported.text}</Alert>
        </div>
      )}
      {works && n && n.approved > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-canvas px-5 py-3 shadow-card">
          <p className="text-sm text-ink">
            <b>{n.approved}</b> approved {n.approved === 1 ? 'invoice is' : 'invoices are'} ready to export.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              busy={exporting === 'tally'}
              disabled={exporting !== null}
              onClick={() => void run('tally')}
            >
              Export to Tally
            </Button>
            <Button
              size="sm"
              variant="tertiary"
              busy={exporting === 'csv'}
              disabled={exporting !== null}
              onClick={() => void run('csv')}
            >
              Export as CSV
            </Button>
          </div>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Show"
            value={status}
            onChange={setStatus}
            options={[
              ['all', 'All'],
              ['review', n?.review ? `To review (${n.review})` : 'To review'],
              ['approved', n?.approved ? `Approved (${n.approved})` : 'Approved'],
              ['exported', 'Exported'],
            ]}
          />
        </div>
        <SearchBar label="Search supplier, number or file" value={q} onChange={setQ} />
      </div>
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty
              icon={Receipt}
              title={search || status !== 'all' ? 'No invoice matches' : 'No invoices yet'}
            >
              {search || status !== 'all'
                ? 'Try another word or another status.'
                : works
                  ? 'Add a PDF, PNG or JPG of a purchase invoice, or drop it anywhere on this page. Scans and photos are read too.'
                  : 'Invoices appear here when someone who works on these books adds them.'}
            </Empty>
          ) : (
            <>
              <Table
                label="Invoices"
                head={['Supplier', 'Invoice number', 'Date', { label: 'Total', numeric: true }, 'Status']}
              >
                {items.map((i) => (
                  <tr key={i.id}>
                    <Td className="max-w-72">
                      <Link
                        href={`${HOME}/${i.id}`}
                        className="inline-flex min-h-11 items-center font-semibold break-words text-primary hover:underline md:min-h-9"
                      >
                        {i.supplierName || i.fileName || 'Without a supplier'}
                      </Link>
                    </Td>
                    <Td className="break-words">{i.invoiceNumber}</Td>
                    <Td className="whitespace-nowrap">{i.invoiceDate && day(i.invoiceDate)}</Td>
                    <Td numeric className="whitespace-nowrap">
                      {i.total !== 0 &&
                        `${i.currency === company.currency ? '' : `${i.currency} `}${formatMinor(i.total)}`}
                    </Td>
                    <Td>
                      <span className="flex flex-wrap items-center gap-2">
                        <Status value={i.status} />
                        {i.status === 'review' && i.unchecked > 0 && (
                          <span className="text-caption text-muted">
                            {i.unchecked} {i.unchecked === 1 ? 'field' : 'fields'} to compare
                          </span>
                        )}
                      </span>
                    </Td>
                  </tr>
                ))}
              </Table>
              <More more={list.more} busy={list.loadingMore} />
            </>
          )
        }
      </Loaded>
      {works && <LedgerDialog open={ledgers} onClose={() => setLedgers(false)} />}
    </>
  );
}
