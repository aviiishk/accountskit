'use client';
import {
  ChevronDown,
  CircleCheck,
  FileInput,
  FileOutput,
  FileSearch,
  LoaderCircle,
  LockOpen,
  Pencil,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatMinor, invoiceEntries, type FieldReading, type InvoiceData } from '@accountskit/accounting';
import { api } from '@accountskit/auth/client';
import type { InvoiceDetail, InvoiceEvent } from '@accountskit/contracts';
import { Alert, Button, cx, Input, Timeline } from '@accountskit/ui';
import { ReaderFrame, type DocumentReader } from '@/components/document-reader';
import { useWorkspace } from '@/components/workspace';
import { EMPTY_LINE, labelOf, type DraftLine } from './draft';
import { useInvoiceTool } from './tool';

export const COMPACT = 'h-11! px-3! text-sm!';
type Compared = InvoiceDetail['unchecked'][number];

/** A field with what the checks say about it, and the question to compare it when it was hard to read. */
export function Checked({
  field,
  doubtful,
  problem,
  reading,
  onCompared,
  onLook,
  children,
}: {
  field: Compared;
  doubtful: boolean;
  problem?: { level: 'error' | 'warning'; message: string } | undefined;
  reading?: FieldReading | undefined;
  onCompared: (field: Compared) => void;
  onLook: (reading: FieldReading | null, show?: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div
      onFocus={() => onLook(reading ?? null)}
      className={cx('min-w-0', doubtful && 'rounded-sm bg-warning-pale p-3')}
    >
      {children}
      {problem && (
        <p
          className={cx(
            'mt-1.5 text-caption',
            problem.level === 'error' ? 'text-[#b91c1c]' : 'text-warning-deep',
          )}
        >
          {problem.message}
        </p>
      )}
      {doubtful && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3">
          <p className="text-caption text-warning-deep">Not certain. Compare it with the document.</p>
          <span className="flex flex-wrap">
            {reading && (
              <Button
                size="sm"
                variant="tertiary"
                className="px-3! xl:hidden"
                onClick={() => onLook(reading, true)}
              >
                Show it<span className="sr-only">: {labelOf(field)}</span>
              </Button>
            )}
            <Button size="sm" variant="tertiary" className="px-3!" onClick={() => onCompared(field)}>
              It is right<span className="sr-only">: {labelOf(field)}</span>
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}

export function Lines({
  lines,
  bad,
  locked,
  ledger,
  onChange,
}: {
  lines: DraftLine[];
  bad: Record<string, string>;
  locked: boolean;
  /** Where a line goes when it names no ledger. */
  ledger: string;
  onChange: (lines: DraftLine[]) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, k: keyof DraftLine, v: string) =>
    onChange(lines.map((l, n) => (n === i ? { ...l, [k]: v } : l)));
  return (
    <div>
      <ol className="divide-y divide-hairline-soft">
        {lines.map((l, i) => {
          const field = (k: keyof DraftLine, label: string, more: object = {}) => (
            <Input
              label={label}
              value={l[k]}
              disabled={locked}
              onChange={(e) => set(i, k, e.target.value)}
              error={bad[`lines.${i}.${k}`]}
              className={COMPACT}
              {...more}
            />
          );
          const shown = open === i || Object.keys(bad).some((f) => f.startsWith(`lines.${i}.`));
          return (
            <li key={i} className="py-1">
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => setOpen(shown ? null : i)}
                className="-mx-2 flex min-h-12 w-[calc(100%+16px)] items-center gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-surface"
              >
                <span className="tnum w-5 shrink-0 text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-ink">
                    {l.description || 'Without a description'}
                  </span>
                  <span className="tnum block text-caption text-muted">
                    {[
                      l.quantity &&
                        l.unitPrice &&
                        `${l.quantity} ${l.unit} x ${l.unitPrice}`.replace(/\s+/g, ' '),
                      l.gstRate && `GST ${l.gstRate}%`,
                      l.hsn && `HSN ${l.hsn}`,
                      l.ledger,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                <span className="tnum shrink-0 font-semibold text-ink">{l.amount}</span>
                <ChevronDown
                  size={17}
                  className={cx(
                    'shrink-0 text-muted transition-transform duration-150',
                    shown && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>
              {shown && (
                <div className="ak-fade grid grid-cols-2 gap-3 pt-2 pb-4 sm:grid-cols-4">
                  <div className="col-span-full">
                    {field('description', 'Description', { maxLength: 300 })}
                  </div>
                  {field('quantity', 'Quantity', { inputMode: 'decimal' })}
                  {field('unit', 'Unit', { maxLength: 20 })}
                  {field('unitPrice', 'Price', { inputMode: 'decimal' })}
                  {field('amount', 'Before tax', { inputMode: 'decimal' })}
                  {field('hsn', 'HSN or SAC', { maxLength: 12 })}
                  {field('gstRate', 'GST %', { inputMode: 'decimal' })}
                  <div className="col-span-2">
                    {field('ledger', 'Ledger', { maxLength: 100, placeholder: ledger })}
                  </div>
                  {!locked && (
                    <div className="col-span-full">
                      <Button
                        size="sm"
                        variant="tertiary"
                        className="-ml-4"
                        onClick={() => {
                          setOpen(null);
                          onChange(lines.filter((_, n) => n !== i));
                        }}
                      >
                        <Trash2 size={15} aria-hidden />
                        Remove line {i + 1}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!locked && lines.length < 200 && (
        <Button
          size="sm"
          variant="tertiary"
          className="-ml-4"
          onClick={() => {
            onChange([...lines, EMPTY_LINE]);
            setOpen(lines.length);
          }}
        >
          <Plus size={16} aria-hidden />
          Add a line
        </Button>
      )}
    </div>
  );
}

/** What the export will book, before anything is exported. */
export function Voucher({ data }: { data: InvoiceData }) {
  const { settings } = useInvoiceTool();
  const entries = invoiceEntries(data, settings);
  const debit = entries.reduce((sum, e) => sum + Math.max(0, e.amount), 0);
  const credit = entries.reduce((sum, e) => sum - Math.min(0, e.amount), 0);
  const cell = 'tnum py-2 pl-3 text-right align-top';
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-hairline text-caption text-muted">
          <th scope="col" className="py-2 text-left font-bold">
            Ledger
          </th>
          <th scope="col" className="py-2 pl-3 text-right font-bold">
            Debit
          </th>
          <th scope="col" className="py-2 pl-3 text-right font-bold">
            Credit
          </th>
        </tr>
      </thead>
      <tbody className="text-body">
        {entries.map((e, i) => (
          <tr key={i} className="border-b border-hairline-soft">
            <td className="py-2 break-words text-ink">{e.ledger || 'Supplier missing'}</td>
            <td className={cell}>{e.amount > 0 && formatMinor(e.amount)}</td>
            <td className={cell}>{e.amount < 0 && formatMinor(-e.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className={cx('font-bold', debit === credit ? 'text-ink' : 'text-[#b91c1c]')}>
        <tr>
          <td className="py-2">{debit === credit ? 'Total' : 'Debit and credit differ'}</td>
          <td className={cell}>{formatMinor(debit)}</td>
          <td className={cell}>{formatMinor(credit)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

const DID = {
  created: [FileInput, 'added the invoice'],
  changed: [Pencil, 'changed it'],
  approved: [CircleCheck, 'approved it'],
  reopened: [LockOpen, 'opened it for correction'],
  exported: [FileOutput, 'exported it'],
  deleted: [Trash2, 'deleted it'],
} as const;
export function History({ events }: { events: InvoiceEvent[] }) {
  const line = ({ field, from, to }: InvoiceEvent['changes'][number]) =>
    field === 'compared'
      ? `Compared with the document: ${(to ?? '').split(', ').map(labelOf).join(', ')}`
      : field === 'duplicateAccepted'
        ? `Although ${to} was already approved`
        : field === 'format'
          ? `As ${to}`
          : `${labelOf(field)}: ${from ?? 'empty'} → ${to ?? 'empty'}`;
  return (
    <Timeline
      items={events.map((e) => ({
        key: e.id,
        at: e.at,
        icon: DID[e.action][0],
        title: `${e.actor} ${DID[e.action][1]}`,
        detail: e.changes.length > 0 && (
          <>
            {e.changes.map((c, i) => (
              <span key={i} className="block">
                {line(c)}
              </span>
            ))}
          </>
        ),
      }))}
    />
  );
}

/** The document beside the form. The person's own access is checked by the API when the bytes are fetched. */
export function DocumentView({
  file,
  onReader,
}: {
  file: NonNullable<InvoiceDetail['file']>;
  onReader: (r: DocumentReader) => void;
}) {
  const { ws } = useWorkspace();
  const { reader: src } = useInvoiceTool();
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);
  const reader = useRef<DocumentReader>(null);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);
  const files = `/workspaces/${ws.id}/files/${file.id}`;
  useEffect(() => {
    if (!ready || !reader.current) return;
    let gone = false;
    void (async () => {
      try {
        const { path } = await api<{ path: string }>('POST', `${files}/download`);
        const res = await fetch(path);
        if (!res.ok) throw new Error('The document did not load. Reload the page and try again.');
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (gone) return;
        await reader.current!.show(bytes);
        if (gone) return;
        setShown(true);
        onReader(reader.current!);
      } catch (e) {
        if (!gone) setError((e as Error).message);
      }
    })();
    return () => {
      gone = true;
    };
  }, [ready, files, onReader]);
  const to = (z: number) => {
    setZoom(z);
    reader.current?.zoom(z);
  };
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border border-hairline bg-canvas shadow-card">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-hairline pr-2 pl-4">
        <p className="flex min-w-0 items-center gap-2 text-sm text-ink">
          <FileSearch size={16} className="shrink-0 text-muted" aria-hidden />
          <span className="truncate">{file.name}</span>
        </p>
        <div className="flex shrink-0">
          {(
            [
              ['Make smaller', ZoomOut, zoom / 1.5, zoom <= 1],
              ['Make larger', ZoomIn, zoom * 1.5, zoom >= 3],
            ] as const
          ).map(([label, Icon, z, off]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              disabled={off}
              onClick={() => to(z)}
              className="grid size-11 place-items-center rounded-full text-body hover:bg-surface-sunken disabled:text-muted-soft"
            >
              <Icon size={18} aria-hidden />
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <div className="p-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : (
        src && (
          <div className="relative flex min-h-0 flex-1 bg-surface-sunken">
            {!shown && (
              <p
                role="status"
                className="absolute inset-0 flex items-center justify-center gap-2.5 text-sm text-body"
              >
                <LoaderCircle size={18} className="ak-spin text-primary" aria-hidden />
                Opening the document
              </p>
            )}
            <ReaderFrame
              src={src}
              onReady={(r) => {
                reader.current = r;
                setReady(true);
              }}
              className={cx('min-h-0 w-full flex-1 border-0', !shown && 'invisible')}
            />
          </div>
        )
      )}
    </div>
  );
}
