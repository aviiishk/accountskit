'use client';
import { Copy, SearchX } from 'lucide-react';
import { use, useDeferredValue, useMemo, useState } from 'react';
import {
  formatMinor,
  GST_ACTIONS,
  GST_STATUS_NAMES,
  gstDifference,
  gstMessage,
  gstTotals,
  reconcileGst,
  signed,
  taxOf,
  type GstAction,
  type GstDoc,
  type GstField,
  type GstPair,
  type GstStatus,
} from '@accountskit/accounting';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  Empty,
  MiniSelect,
  More,
  SearchBar,
  Select,
  StatCell,
  StatStrip,
  Table,
  Td,
  Textarea,
  useToast,
  type Tone,
} from '@accountskit/ui';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { useAssistant } from '@/components/assistant/tool';
import { day, month } from '@/components/save-files';

type Actions = PaperActions<'gst-reconciliation'>;
const TONES: Record<GstStatus, Tone> = {
  match: 'success',
  different: 'warning',
  possible: 'info',
  books: 'danger',
  portal: 'danger',
};
const KIND = { invoice: 'Invoice', credit: 'Credit note', debit: 'Debit note' };
type Show = GstStatus | 'open' | 'all';

export default function GstReconciliationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'gst-reconciliation'>
      id={id}
      back="All comparisons"
      note={(p) => `${month(p.data.period)}: ${p.data.books.source}, compared with ${p.data.portal.source}`}
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const pairs = useMemo(() => reconcileGst(data.books.docs, data.portal.docs, data), [data]);
  const totals = useMemo(() => gstTotals(pairs), [pairs]);
  const all = Object.values(totals);
  const books = all.reduce((n, t) => n + t.books, 0);
  const portal = all.reduce((n, t) => n + t.portal, 0);
  const open = pairs.length - totals.match.count;
  const blocked = pairs.filter((p) => p.portal?.itc === false);

  const [show, setShow] = useState<Show>(open ? 'open' : 'all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const [limit, setLimit] = useState(100);
  const [chosen, setChosen] = useState<string | null>(null);
  const list = pairs.filter(
    (p) =>
      (show === 'all' || (show === 'open' ? p.status !== 'match' : p.status === show)) &&
      (!search ||
        [p.books, p.portal].some(
          (d) => d && `${d.name} ${d.gstin} ${d.number}`.toLowerCase().includes(search),
        )),
  );
  const pair = pairs.find((p) => p.key === chosen);
  const amount = (d: GstDoc | null) =>
    d ? formatMinor(signed(d, taxOf(d))) : <span className="text-muted">missing</span>;
  return (
    <>
      <StatStrip label="Result">
        <StatCell
          label="Matched"
          value={totals.match.count}
          note={`of ${pairs.length.toLocaleString('en-IN')}`}
        />
        <StatCell label="To check" value={open} />
        <StatCell label="GST in the books" value={formatMinor(books)} />
        <StatCell label="GST in GSTR-2B" value={formatMinor(portal)} />
        <StatCell label="Difference" value={formatMinor(books - portal)} />
      </StatStrip>
      {blocked.length > 0 && (
        <div className="mt-4">
          <Alert tone="warning">
            GSTR-2B marks the credit of {blocked.length} {blocked.length === 1 ? 'document' : 'documents'} as
            not available, with GST of{' '}
            {formatMinor(blocked.reduce((n, p) => n + signed(p.portal!, taxOf(p.portal!)), 0))}. Open a
            document to see the reason.
          </Alert>
        </div>
      )}
      <div className="mt-6 mb-4 flex flex-wrap items-center gap-3">
        <SearchBar label="Search supplier, GSTIN or number" value={q} onChange={setQ} />
        <MiniSelect
          label="Show"
          value={show}
          onChange={(e) => {
            setShow(e.target.value as Show);
            setLimit(100);
          }}
          className="h-12!"
        >
          <option value="open">To check ({open})</option>
          {(['possible', 'different', 'books', 'portal', 'match'] as const).map((s) => (
            <option key={s} value={s}>
              {GST_STATUS_NAMES[s]} ({totals[s].count})
            </option>
          ))}
          <option value="all">All ({pairs.length})</option>
        </MiniSelect>
      </div>
      {list.length === 0 ? (
        <Empty
          icon={SearchX}
          title={!search && show === 'open' ? 'Everything matches' : 'No document matches'}
        >
          {!search && show === 'open'
            ? 'Each purchase is in GSTR-2B with the same amounts.'
            : 'Try another word or another result.'}
        </Empty>
      ) : (
        <>
          <Table
            label="Documents"
            head={[
              'Supplier',
              'Document',
              { label: 'GST in the books', numeric: true },
              { label: 'GST in GSTR-2B', numeric: true },
              'Result',
              'Next step',
            ]}
          >
            {list.slice(0, limit).map((p) => {
              const d = (p.books ?? p.portal)!;
              const note = data.notes[p.key];
              return (
                <tr key={p.key}>
                  <Td className="max-w-64">
                    <span className="block font-semibold break-words text-ink">
                      {d.name || p.portal?.name}
                    </span>
                    <span className="block text-caption text-muted">{d.gstin}</span>
                  </Td>
                  <Td>
                    <button
                      type="button"
                      onClick={() => setChosen(p.key)}
                      className="min-h-11 text-left font-semibold break-words text-primary hover:underline md:min-h-9"
                    >
                      {d.number}
                    </button>
                    <span className="block text-caption text-muted">
                      {d.kind !== 'invoice' && `${KIND[d.kind]}, `}
                      {d.date ? day(d.date) : 'no date'}
                    </span>
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {amount(p.books)}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    {amount(p.portal)}
                  </Td>
                  <Td>
                    <span className="block">
                      <Badge tone={TONES[p.status]}>{GST_STATUS_NAMES[p.status]}</Badge>
                      {(p.differences.length > 0 || p.repeated) && (
                        <span className="mt-1 block text-caption text-body">
                          {[
                            ...p.differences.map(gstDifference),
                            ...(p.repeated ? ['Entered more than once'] : []),
                          ].join(', ')}
                        </span>
                      )}
                    </span>
                  </Td>
                  <Td className="max-w-56 break-words">
                    {note && (note.action || note.text) && (
                      <span>
                        {note.action && <b className="block text-ink">{GST_ACTIONS[note.action]}</b>}
                        {note.text}
                      </span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
          <More more={list.length > limit ? () => setLimit(limit + 200) : null} busy={false} />
        </>
      )}
      <Dialog
        open={pair !== undefined}
        onClose={() => setChosen(null)}
        title={
          pair ? `${KIND[(pair.books ?? pair.portal)!.kind]} ${(pair.books ?? pair.portal)!.number}` : ''
        }
        description={pair && (pair.books?.name || pair.portal?.name)}
      >
        {pair && <Detail key={pair.key} pair={pair} pairs={pairs} close={() => setChosen(null)} {...a} />}
      </Dialog>
    </>
  );
}

const ROWS: (GstField | 'total')[] = [
  'gstin',
  'number',
  'date',
  'taxable',
  'igst',
  'cgst',
  'sgst',
  'cess',
  'total',
];
function Detail({
  pair,
  pairs,
  close,
  paper,
  locked,
  saving,
  save,
}: Actions & { pair: GstPair; pairs: GstPair[]; close: () => void }) {
  const { data } = paper;
  const { company } = useAssistant();
  const toast = useToast();
  const old = data.notes[pair.key];
  const [action, setAction] = useState<GstAction | ''>(old?.action ?? '');
  const [text, setText] = useState(old?.text ?? '');
  const [failed, setFailed] = useState(false);
  const { books, portal } = pair;
  const show = (d: GstDoc | null, f: (typeof ROWS)[number]) => {
    if (!d) return '';
    if (f === 'gstin' || f === 'number') return d[f];
    if (f === 'date') return d.date ? day(d.date) : 'none';
    return formatMinor(signed(d, d[f]));
  };
  const done = (ok: boolean) => (ok ? close() : setFailed(true));
  const isKey = ([b, p]: [string, string]) => b === pair.key && p === pair.portalKey;
  const decide = async (together: boolean) => {
    const key: [string, string] = [pair.key, pair.portalKey!];
    const others = (l: [string, string][]) => l.filter((x) => !isKey(x));
    done(
      await save({
        confirmed: together ? [...others(data.confirmed), key] : others(data.confirmed),
        rejected: together ? others(data.rejected) : [...others(data.rejected), key],
      }),
    );
  };
  const message = books && gstMessage(pairs, books.gstin, month(data.period), company.name);
  return (
    <div className="space-y-5">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-hairline text-left text-caption text-muted">
            <th scope="col" className="py-2 font-bold">
              <span className="sr-only">Field</span>
            </th>
            <th scope="col" className="px-2 py-2 text-right font-bold">
              Books
            </th>
            <th scope="col" className="py-2 text-right font-bold">
              GSTR-2B
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.filter((f) => f === 'taxable' || [books, portal].some((d) => d && d[f])).map((f) => {
            const differs = f !== 'total' && pair.differences.includes(f);
            return (
              <tr key={f} className={`border-b border-hairline-soft ${differs ? 'bg-warning-pale' : ''}`}>
                <th scope="row" className="py-2 pl-1 text-left font-normal text-body">
                  {f === 'total' ? 'Total' : gstDifference(f)}
                  {differs && <span className="sr-only"> (different)</span>}
                </th>
                {[books, portal].map((d, i) => (
                  <td
                    key={i}
                    className={`tnum px-2 py-2 text-right text-ink last:pr-1 ${f === 'gstin' || f === 'number' ? 'break-all' : ''}`}
                  >
                    {d ? show(d, f) : i === 0 || books ? <span className="text-muted">missing</span> : ''}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {portal && (portal.itc === false || portal.reverse || portal.amended) && (
        <Alert tone={portal.itc === false ? 'warning' : 'info'}>
          {[
            portal.itc === false && `GSTR-2B marks this credit as not available. ${portal.reason ?? ''}`,
            portal.reverse && 'Reverse charge: you pay this tax yourself.',
            portal.amended && 'The supplier corrected this document later.',
          ]
            .filter(Boolean)
            .join(' ')}
        </Alert>
      )}
      {pair.repeated && (
        <Alert tone="warning">This number from this supplier stands in the books more than once.</Alert>
      )}
      {!locked && pair.status === 'possible' && (
        <div className="rounded-md border border-hairline p-4">
          <p className="mb-3 text-sm text-ink">Are these two the same document?</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => void decide(true)}>
              Yes, the same
            </Button>
            <Button size="sm" variant="tertiary" disabled={saving} onClick={() => void decide(false)}>
              No, keep them apart
            </Button>
          </div>
        </div>
      )}
      {!locked && books && portal && pair.status !== 'possible' && (
        <Button size="sm" variant="tertiary" disabled={saving} onClick={() => void decide(false)}>
          These are not the same document
        </Button>
      )}
      <Select
        label="Next step"
        value={action}
        disabled={locked}
        onChange={(e) => setAction(e.target.value as GstAction | '')}
        className="h-11!"
      >
        <option value="">None</option>
        {Object.entries(GST_ACTIONS).map(([k, name]) => (
          <option key={k} value={k}>
            {name}
          </option>
        ))}
      </Select>
      <Textarea
        label="Note"
        rows={2}
        maxLength={500}
        value={text}
        disabled={locked}
        onChange={(e) => setText(e.target.value)}
      />
      {failed && <Alert tone="danger">This was not saved. Close this window to see why.</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        {message && (
          <Button
            size="sm"
            variant="tertiary"
            className="mr-auto"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(message);
                toast('Message copied. Paste it into an email.');
              } catch {
                toast('Your browser did not allow copying.');
              }
            }}
          >
            <Copy size={16} aria-hidden />
            Copy a message for the supplier
          </Button>
        )}
        {!locked && (
          <Button
            size="sm"
            busy={saving}
            disabled={saving || (action === (old?.action ?? '') && text === (old?.text ?? ''))}
            onClick={async () => {
              const notes = { ...data.notes };
              if (action || text.trim()) notes[pair.key] = { action: action || null, text: text.trim() };
              else delete notes[pair.key];
              done(await save({ notes }));
            }}
          >
            Save
          </Button>
        )}
      </div>
    </div>
  );
}
