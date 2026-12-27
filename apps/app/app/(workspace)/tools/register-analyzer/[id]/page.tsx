'use client';
import { CheckCheck, SearchX } from 'lucide-react';
import { use, useDeferredValue, useMemo, useState } from 'react';
import {
  checkRegister,
  formatMinor,
  minorToText,
  parseMinor,
  REGISTER_CHECKS,
  REGISTER_FIELDS,
  registerTotals,
  type RegisterCheck,
  type RegisterDoc,
  type RegisterField,
  type RegisterFix,
  type RegisterRow,
  type RegisterSum,
} from '@accountskit/accounting';
import { Alert, Button, cx, Dialog, Empty, Input, More, SearchBar, Segmented } from '@accountskit/ui';
import { count } from '@/components/assistant/one-file';
import { PaperPage, type PaperActions } from '@/components/assistant/papers';
import { day, month } from '@/components/save-files';

type Actions = PaperActions<'register-analyzer'>;
type Show = 'open' | 'accepted' | 'corrected' | 'all';
const AMOUNTS = ['taxable', 'igst', 'cgst', 'sgst', 'cess', 'total'] as const;
const FIELDS = Object.keys(REGISTER_FIELDS) as RegisterField[];
const isAmount = (f: RegisterField): f is (typeof AMOUNTS)[number] =>
  (AMOUNTS as readonly RegisterField[]).includes(f);
const shown = (d: RegisterDoc, f: RegisterField) => {
  const v = d[f];
  if (v === null || v === '') return 'Empty';
  return typeof v === 'number' ? formatMinor(v) : f === 'date' ? day(v) : v;
};

export default function RegisterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PaperPage<'register-analyzer'>
      id={id}
      back="All checks"
      note={(p) =>
        `${count(p.data.docs.length, 'line')} from ${p.data.source}${p.data.gstin ? `, checked for ${p.data.gstin}` : ''}`
      }
    >
      {(a) => <Result {...a} />}
    </PaperPage>
  );
}

function Result(a: Actions) {
  const { data } = a.paper;
  const rows = useMemo(() => checkRegister(data), [data]);
  const totals = useMemo(() => registerTotals(rows), [rows]);
  const [show, setShow] = useState<Show>(totals.open ? 'open' : 'all');
  const [kind, setKind] = useState<RegisterCheck | null>(null);
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const [limit, setLimit] = useState(50);
  const [chosen, setChosen] = useState<string | null>(null);
  const openRows = rows.filter((r) => r.status === 'open');
  const kinds = (Object.keys(REGISTER_CHECKS) as RegisterCheck[])
    .map((k) => ({ k, n: openRows.filter((r) => r.findings.some((f) => f.kind === k)).length }))
    .filter((x) => x.n)
    .sort((x, y) => y.n - x.n);
  const list = rows.filter(
    (r) =>
      (show === 'all' || (show === 'corrected' ? r.changed.length > 0 : r.status === show)) &&
      (show !== 'open' || !kind || r.findings.some((f) => f.kind === kind)) &&
      (!search || `${r.doc.name} ${r.doc.number} ${r.doc.gstin}`.toLowerCase().includes(search)),
  );
  const row = rows.find((r) => r.key === chosen);
  const { all } = totals;
  const tax = all.igst + all.cgst + all.sgst;
  return (
    <>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-6">
          <section
            aria-label="Totals"
            className="ak-paper overflow-hidden rounded-md border border-hairline [--rule-gap:32px]"
          >
            <h2 className="flex h-8 items-center px-5 text-sm font-semibold">
              {data.side === 'sales' ? 'Sales' : 'Purchases'}
            </h2>
            <dl className="tnum text-sm">
              {(
                [
                  ['Taxable', all.taxable],
                  ['IGST', all.igst],
                  ['CGST', all.cgst],
                  ['SGST', all.sgst],
                  ['Cess', all.cess],
                ] as const
              )
                .filter(([k, n]) => k === 'Taxable' || n)
                .map(([k, n]) => (
                  <div key={k} className="flex h-8 items-center justify-between gap-3 px-5">
                    <dt>{k}</dt>
                    <dd className="font-semibold text-ink">{formatMinor(n)}</dd>
                  </div>
                ))}
              <div className="flex h-12 items-center justify-between gap-3 bg-canvas px-5 font-bold text-ink">
                <dt>Together</dt>
                <dd className="ak-total py-0.5">{formatMinor(all.taxable + tax + all.cess)}</dd>
              </div>
            </dl>
            <p className="bg-canvas px-5 pb-4 text-[13px]">
              With your corrections. Notes and returns are taken off.
            </p>
          </section>
          {kinds.length > 0 && (
            <section aria-labelledby="kinds">
              <h2 id="kinds" className="mb-2 text-sm font-semibold">
                What needs a look
              </h2>
              <ul className="border-t border-hairline">
                {kinds.map(({ k, n }) => (
                  <li key={k} className="border-b border-hairline">
                    <button
                      type="button"
                      aria-pressed={show === 'open' && kind === k}
                      onClick={() => {
                        setShow('open');
                        setKind(kind === k && show === 'open' ? null : k);
                      }}
                      className={cx(
                        'flex min-h-11 w-full items-center justify-between gap-3 px-2 text-left text-sm transition-colors duration-150 -outline-offset-2 hover:bg-surface-sunken md:min-h-9',
                        show === 'open' &&
                          kind === k &&
                          'bg-primary-light! font-semibold text-primary-pressed',
                      )}
                    >
                      {REGISTER_CHECKS[k]}
                      <span className="tnum font-semibold">{n.toLocaleString('en-IN')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
        <section aria-label="Lines of the register" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <SearchBar label="Search party, number or GSTIN" value={q} onChange={setQ} />
            <div className="max-w-full overflow-x-auto">
              <Segmented<Show>
                label="Show"
                value={show}
                options={[
                  ['open', `To check (${totals.open})`],
                  ['accepted', `Accepted (${totals.accepted})`],
                  ['corrected', `Corrected (${totals.corrected})`],
                  ['all', `All (${rows.length})`],
                ]}
                onChange={(v) => {
                  setShow(v);
                  setKind(null);
                  setLimit(50);
                }}
              />
            </div>
          </div>
          {list.length === 0 ? (
            show === 'open' && !search ? (
              <Empty icon={CheckCheck} title="Nothing left to check">
                Export the register: you get the corrected lines, the findings and a list of all changes.
              </Empty>
            ) : (
              <Empty icon={SearchX} title="No line matches">
                Try another word, or show all lines.
              </Empty>
            )
          ) : (
            <>
              <ul className="divide-y divide-hairline-soft rounded-md border border-hairline bg-canvas shadow-card">
                {list.slice(0, limit).map((r) => (
                  <Line key={r.key} r={r} reason={data.accepted[r.key]} open={() => setChosen(r.key)} />
                ))}
              </ul>
              <More more={list.length > limit ? () => setLimit(limit + 100) : null} busy={false} />
            </>
          )}
        </section>
      </div>
      <div className="mt-10 grid items-start gap-6 xl:grid-cols-2">
        <Sums
          label="By rate"
          rows={totals.rates.map((r) => ({
            key: String(r.rate),
            name: r.rate === null ? 'Other rates' : `${r.rate}%`,
            sum: r,
          }))}
        />
        <Sums
          label="By month"
          rows={totals.months.map((m) => ({
            key: m.month,
            name: m.month ? month(m.month) : 'No date',
            sum: m,
          }))}
        />
      </div>
      <Dialog
        open={row !== undefined}
        onClose={() => setChosen(null)}
        title={row ? `Row ${row.doc.row}: ${row.doc.number || 'no number'}` : ''}
        description={row?.doc.name}
      >
        {row && <Correct key={row.key} r={row} close={() => setChosen(null)} {...a} />}
      </Dialog>
    </>
  );
}

/** One line of the register, with what is wrong in it under it and the figures that it is about. */
function Line({ r, reason, open }: { r: RegisterRow; reason: string | undefined; open: () => void }) {
  const { doc } = r;
  const name = `row ${doc.row}, ${doc.number || 'no number'}`;
  return (
    <li className="px-4 py-3.5 md:px-5">
      <div className="flex items-start gap-3 md:gap-5">
        <span className="tnum w-9 shrink-0 pt-0.5 text-right text-[13px] text-muted" title="Row in your file">
          {doc.row}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="min-w-0 break-words">
              <b className="font-semibold text-ink">{doc.name || 'No party'}</b>{' '}
              <span className="whitespace-nowrap">{doc.number || 'No number'}</span>
              <span className="text-muted">
                {doc.date ? `, ${day(doc.date)}` : ', no date'}
                {doc.note && ', note'}
              </span>
            </p>
            <span className="tnum font-semibold whitespace-nowrap text-ink">
              {formatMinor(doc.total ?? doc.taxable + doc.igst + doc.cgst + doc.sgst + doc.cess)}
            </span>
          </div>
          {r.findings.length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {r.findings.map((f) => (
                <li key={f.kind + f.field} className="text-pretty">
                  <b
                    className={cx(
                      'font-semibold',
                      r.status === 'accepted' ? 'text-body' : 'text-warning-deep',
                    )}
                  >
                    {REGISTER_CHECKS[f.kind]}.
                  </b>{' '}
                  {f.text}
                </li>
              ))}
            </ul>
          )}
          {r.changed.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {r.changed.map((f) => (
                <li key={f}>
                  {REGISTER_FIELDS[f]}: <s className="tnum text-muted">{shown(r.before, f)}</s>{' '}
                  <b className="tnum font-semibold text-success-deep">{shown(doc, f)}</b>
                </li>
              ))}
            </ul>
          )}
          {r.status === 'accepted' && (
            <p className="mt-1.5 text-ink">Accepted as it is{reason ? `: ${reason}` : ''}</p>
          )}
        </div>
        <button
          type="button"
          onClick={open}
          aria-label={`${r.status === 'open' ? 'Correct' : 'Open'} ${name}`}
          className="-my-2 min-h-11 shrink-0 text-sm font-semibold text-primary hover:underline"
        >
          {r.status === 'open' ? 'Correct' : 'Open'}
        </button>
      </div>
    </li>
  );
}

function Correct({ r, close, paper, locked, saving, save }: Actions & { r: RegisterRow; close: () => void }) {
  const { fixes, accepted } = paper.data;
  const start = Object.fromEntries(
    FIELDS.map((f) => {
      const v = r.doc[f];
      return [f, typeof v === 'number' ? minorToText(v) : (v ?? '')];
    }),
  ) as Record<RegisterField, string>;
  const [text, setText] = useState(start);
  const [reason, setReason] = useState(accepted[r.key] ?? '');
  const [failed, setFailed] = useState(false);
  const wrong = (f: RegisterField) =>
    isAmount(f) && !(f === 'total' && !text[f].trim()) && (parseMinor(text[f]) ?? -1) < 0;
  const bad = FIELDS.some(wrong);
  const about = new Set(r.findings.map((f) => f.field));
  const store = async (data: Parameters<typeof save>[0]) => ((await save(data)) ? close() : setFailed(true));
  const correct = () => {
    const fix: RegisterFix = {};
    for (const f of FIELDS) {
      const typed = text[f].trim();
      const v = isAmount(f) ? (typed ? parseMinor(typed) : null) : f === 'date' ? typed || null : typed;
      // Only what differs from the file is a correction.
      if (v !== r.before[f]) Object.assign(fix, { [f]: f === 'gstin' ? typed.toUpperCase() : v });
    }
    const { [r.key]: _old, ...rest } = fixes;
    const { [r.key]: _reason, ...others } = accepted;
    return store({ fixes: Object.keys(fix).length ? { ...rest, [r.key]: fix } : rest, accepted: others });
  };
  const field = (f: RegisterField) => (
    <Input
      key={f}
      label={REGISTER_FIELDS[f]}
      type={f === 'date' ? 'date' : 'text'}
      inputMode={isAmount(f) ? 'decimal' : undefined}
      maxLength={f === 'gstin' ? 15 : f === 'number' ? 60 : 200}
      value={text[f]}
      disabled={locked}
      className={about.has(f) && text[f] === start[f] ? 'border-warning!' : undefined}
      onChange={(e) => setText({ ...text, [f]: e.target.value })}
      error={wrong(f) ? 'Enter an amount such as 1250.50.' : undefined}
      hint={
        String(r.doc[f] ?? '') !== String(r.before[f] ?? '') || text[f] !== start[f]
          ? `In your file: ${shown(r.before, f)}`
          : undefined
      }
    />
  );
  return (
    <div className="space-y-5">
      {r.findings.length > 0 && (
        <ul className="space-y-1.5 rounded-sm bg-warning-pale px-4 py-3 text-sm text-ink">
          {r.findings.map((f) => (
            <li key={f.kind + f.field}>
              <b className="font-semibold">{REGISTER_CHECKS[f.kind]}.</b> {f.text}
            </li>
          ))}
        </ul>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void correct();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">{FIELDS.slice(0, 4).map(field)}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{FIELDS.slice(4).map(field)}</div>
        {!locked && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-muted">
              Your file stays as it is. Changes are listed in the export.
            </p>
            <Button
              size="sm"
              type="submit"
              busy={saving}
              disabled={saving || bad || FIELDS.every((f) => text[f] === start[f])}
            >
              Save the correction
            </Button>
          </div>
        )}
      </form>
      {(r.status === 'open' || r.status === 'accepted') && !locked && (
        <section aria-labelledby="accept" className="border-t border-hairline pt-4">
          <h3 id="accept" className="text-sm font-semibold">
            Or is the line right as it is?
          </h3>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <Input
                label="Reason"
                value={reason}
                maxLength={500}
                placeholder="For example: Two rates on one invoice"
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={saving || (r.status === 'accepted' && reason.trim() === accepted[r.key])}
              onClick={() => void store({ accepted: { ...accepted, [r.key]: reason.trim() } })}
            >
              Accept it
            </Button>
            {r.status === 'accepted' && (
              <Button
                size="sm"
                variant="tertiary"
                disabled={saving}
                onClick={() => {
                  const { [r.key]: _old, ...rest } = accepted;
                  void store({ accepted: rest });
                }}
              >
                Check it again
              </Button>
            )}
          </div>
        </section>
      )}
      {failed && <Alert tone="danger">This was not saved. Close this window to see why.</Alert>}
    </div>
  );
}

function Sums({ label, rows }: { label: string; rows: { key: string; name: string; sum: RegisterSum }[] }) {
  return (
    <section aria-label={label} className="min-w-0">
      <h2 className="mb-3 text-base font-semibold">{label}</h2>
      <div
        className="overflow-x-auto rounded-md border border-hairline bg-canvas"
        tabIndex={0}
        role="group"
        aria-label={`Table: ${label}`}
      >
        <table className="tnum w-full text-[13px] whitespace-nowrap">
          <thead>
            <tr className="border-b border-hairline bg-surface">
              {[label === 'By rate' ? 'Rate' : 'Month', 'Lines', 'Taxable', 'IGST', 'CGST', 'SGST'].map(
                (h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={cx(
                      'px-3 py-2.5 font-semibold text-body first:pl-4 last:pr-4',
                      i ? 'text-right' : 'text-left',
                    )}
                  >
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, name, sum }) => (
              <tr key={key} className="border-b border-hairline-soft last:border-0">
                <th scope="row" className="py-2.5 pr-3 pl-4 text-left font-normal text-ink">
                  {name}
                </th>
                {[
                  sum.count.toLocaleString('en-IN'),
                  ...[sum.taxable, sum.igst, sum.cgst, sum.sgst].map((n) => (n ? formatMinor(n) : '')),
                ].map((v, i) => (
                  <td key={i} className="px-3 py-2.5 text-right last:pr-4">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
