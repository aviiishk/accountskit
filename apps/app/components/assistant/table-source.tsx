'use client';
import { CircleCheck, FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  guessLayout,
  missingColumns,
  parseCsv,
  type Layout,
  type Rows,
  type Wanted,
} from '@accountskit/accounting';
import { Alert, Button, MiniSelect, size } from '@accountskit/ui';
import { bytesOf, type Sheet } from '@/components/document-reader';
import { useAssistant } from './tool';

export const MAX_TABLE_BYTES = 10 * 1024 * 1024;
/** Some programs, and Tally among them, write text with two bytes for each letter and say so at the beginning. */
async function readText(file: File): Promise<string> {
  const bytes = await bytesOf(file);
  const wide =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
  return new TextDecoder(wide).decode(bytes);
}
/** Text files are read here; a spreadsheet goes to the frame on the tools' own origin. */
export function useSheets(readXml?: (text: string) => Rows) {
  const { readSheets } = useAssistant();
  return async (file: File): Promise<Sheet[]> => {
    if (file.size > MAX_TABLE_BYTES)
      throw new Error(
        `This file has ${size(file.size)}, and files can be up to 10 MB. Export a shorter period, or delete sheets that are not needed.`,
      );
    if (!file.size) throw new Error('This file is empty. Export it again and choose the new one.');
    if (/\.(csv|txt|tsv)$/i.test(file.name))
      return [{ name: file.name, rows: parseCsv(await readText(file)) }];
    if (readXml && /\.xml$/i.test(file.name))
      return [{ name: file.name, rows: readXml(await readText(file)) }];
    if (/\.(xlsx|xls|xlsm|ods)$/i.test(file.name)) return readSheets(file);
    throw new Error(
      readXml
        ? 'This kind of file cannot be read here. Choose an Excel, CSV or XML file.'
        : 'This kind of file cannot be read here. Choose an Excel or CSV file.',
    );
  };
}

/** A file box that looks like one, works with the keyboard, and says what was chosen. */
export function FilePick({
  label,
  accept,
  name,
  note,
  busy = false,
  onFile,
}: {
  label: string;
  accept: string;
  name: string | null;
  note?: string | undefined;
  busy?: boolean;
  onFile: (f: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border border-dashed px-4 py-4 transition-colors duration-150 ${over ? 'border-primary bg-primary-light' : 'border-hairline bg-surface'}`}
    >
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-full ${name ? 'bg-success-pale text-success-deep' : 'bg-primary-light text-primary'}`}
      >
        {name ? <CircleCheck size={20} aria-hidden /> : <FileUp size={20} aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 basis-48 text-sm" aria-live="polite">
        <p className="font-semibold break-words text-ink">{name ?? label}</p>
        {note && <p className="text-body">{note}</p>}
      </div>
      <Button size="sm" variant="secondary" busy={busy} onClick={() => input.current?.click()}>
        {name ? 'Choose another' : 'Choose file'}
      </Button>
      <input
        ref={input}
        type="file"
        className="hidden"
        aria-label={label}
        accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

export interface Chosen<K extends string> {
  name: string;
  sheets: Sheet[];
  sheet: number;
  rows: Rows;
  layout: Layout<K>;
}
/** The sheet that has the most of the wanted columns. */
export function bestSheet<K extends string>(name: string, sheets: Sheet[], wanted: Wanted<K>[]): Chosen<K> {
  const all = sheets.map((s, sheet) => ({
    name,
    sheets,
    sheet,
    rows: s.rows,
    layout: guessLayout(s.rows, wanted),
  }));
  const found = (c: Chosen<K>) =>
    Object.keys(c.layout.columns).length - missingColumns(c.layout, wanted).length * 10;
  const best = all.sort((a, b) => found(b) - found(a))[0];
  if (!best || !best.rows.length)
    throw new Error('There are no rows in this file. Export it again and choose the new one.');
  return best;
}

/** Which column is what. It opens by itself when something important was not found. */
export function ColumnChoice<K extends string>({
  chosen,
  wanted,
  onChange,
  open: needed = false,
}: {
  chosen: Chosen<K>;
  wanted: Wanted<K>[];
  onChange: (c: Chosen<K>) => void;
  /** Something else is wrong with the columns, so they have to be seen. */
  open?: boolean;
}) {
  const { rows, layout } = chosen;
  const missing = missingColumns(layout, wanted);
  const [open, setOpen] = useState(false);
  const shown = open || needed || missing.length > 0;
  const width = Math.max(...rows.slice(layout.header, layout.header + 20).map((r) => r.length), 0);
  const nameOf = (c: number) => {
    const head = rows[layout.header]?.[c] || (layout.header > 0 ? rows[layout.header - 1]?.[c] : '');
    const example = rows.slice(layout.header + 1, layout.header + 15).find((r) => r[c])?.[c];
    return `${head || `Column ${c + 1}`}${example ? ` (${example.slice(0, 24)})` : ''}`;
  };
  return (
    <div className="mt-3">
      {missing.length > 0 && (
        <div className="mb-3">
          <Alert tone="warning">
            Not found in this file: {missing.map((m) => m.label).join(', ')}. Choose the columns below.
          </Alert>
        </div>
      )}
      {!missing.length && !needed && (
        <Button size="sm" variant="tertiary" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Hide columns' : 'Check columns'}
        </Button>
      )}
      {shown && (
        <div className="mt-2 grid gap-x-6 gap-y-3 rounded-md border border-hairline p-4 sm:grid-cols-2">
          {chosen.sheets.length > 1 && (
            <Line label="Sheet">
              <MiniSelect
                label="Sheet"
                className="w-full"
                value={chosen.sheet}
                onChange={(e) => {
                  const sheet = Number(e.target.value);
                  const next = chosen.sheets[sheet]!.rows;
                  onChange({ ...chosen, sheet, rows: next, layout: guessLayout(next, wanted) });
                }}
              >
                {chosen.sheets.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </MiniSelect>
            </Line>
          )}
          <Line label="Row with the column names">
            <MiniSelect
              label="Row with the column names"
              className="w-full"
              value={layout.header}
              onChange={(e) => onChange({ ...chosen, layout: { ...layout, header: Number(e.target.value) } })}
            >
              {rows.slice(0, 40).map((r, i) => (
                <option key={i} value={i}>
                  {i + 1}: {r.filter(Boolean).join(', ').slice(0, 60) || 'empty'}
                </option>
              ))}
            </MiniSelect>
          </Line>
          {wanted.map((w) => (
            <Line key={w.key} label={w.label + (w.required ? '' : ' (if there is one)')}>
              <MiniSelect
                label={w.label}
                className="w-full"
                value={layout.columns[w.key] ?? ''}
                onChange={(e) => {
                  setOpen(true); // the last missing column must not close the list under the hand
                  const columns = { ...layout.columns };
                  if (e.target.value === '') delete columns[w.key];
                  else columns[w.key] = Number(e.target.value);
                  onChange({ ...chosen, layout: { ...layout, columns } });
                }}
              >
                <option value="">{w.required ? 'Choose' : 'None'}</option>
                {Array.from({ length: width }, (_, c) => (
                  <option key={c} value={c}>
                    {nameOf(c)}
                  </option>
                ))}
              </MiniSelect>
            </Line>
          ))}
        </div>
      )}
    </div>
  );
}
const Line = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 text-sm">
    <span className="mb-1 block text-muted" aria-hidden>
      {label}
    </span>
    {children}
  </div>
);

/** Rows of a file that could not be used, or only in part. */
export function Problems({ list }: { list: { row: number; message: string }[] }) {
  if (!list.length) return null;
  return (
    <div className="mt-3">
      <Alert
        tone="warning"
        title={list.length === 1 ? '1 row needs a look' : `${list.length} rows need a look`}
      >
        <ul className="mt-1 space-y-0.5">
          {list.slice(0, 8).map((p, i) => (
            <li key={i}>
              Row {p.row}: {p.message}
            </li>
          ))}
          {list.length > 8 && <li>and {list.length - 8} more</li>}
        </ul>
      </Alert>
    </div>
  );
}
