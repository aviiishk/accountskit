'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { FileProblem, type Layout, type Rows, type Wanted } from '@accountskit/accounting';
import { api } from '@accountskit/auth/client';
import type { WorkpaperData, WorkpaperDetail, WorkpaperTool } from '@accountskit/contracts';
import { Alert, Button } from '@accountskit/ui';
import { bestSheet, ColumnChoice, FilePick, Problems, useSheets, type Chosen } from './table-source';
import { useAssistant } from './tool';

export const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** One table from one file: choosing it, its columns, and what the tool's own code reads from it. */
export function useTable<K extends string, T>(
  wanted: Wanted<K>[],
  read: (rows: Rows, layout: Layout<K>) => T,
  /** For files from Tally. */
  readXml?: (text: string) => Rows,
) {
  const sheets = useSheets(readXml);
  const [chosen, setChosen] = useState<Chosen<K> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const result = useMemo((): { table: T | null; problem: string } => {
    if (!chosen) return { table: null, problem: '' };
    try {
      return { table: read(chosen.rows, chosen.layout), problem: '' };
    } catch (e) {
      if (!(e instanceof FileProblem)) throw e;
      // The list of columns names the missing ones itself.
      return { table: null, problem: e.message.startsWith('Choose the column for') ? '' : e.message };
    }
  }, [chosen, read]);
  return {
    wanted,
    chosen,
    setChosen,
    busy,
    table: result.table,
    problem: failed || result.problem,
    choose: async (f: File) => {
      setBusy(true);
      setFailed('');
      try {
        setChosen(bestSheet(f.name, await sheets(f), wanted));
      } catch (e) {
        setChosen(null);
        setFailed((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
  };
}
export function FileStep<K extends string, T extends { problems: { row: number; message: string }[] }>({
  file: f,
  label,
  empty,
  found,
  was,
  accept = '.xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt',
  children,
}: {
  file: ReturnType<typeof useTable<K, T>>;
  label: string;
  /** What to choose, before there is a file. */
  empty: string;
  found: (t: T) => string;
  /** The file from before, when an old result is changed. */
  was?: string | undefined;
  accept?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <FilePick
        label={label}
        accept={accept}
        busy={f.busy}
        name={f.chosen?.name ?? was ?? null}
        note={f.table ? found(f.table) : f.chosen ? undefined : was ? 'The file from before' : empty}
        onFile={(x) => void f.choose(x)}
      />
      {f.problem && (
        <div className="mt-3">
          <Alert tone="danger">{f.problem}</Alert>
        </div>
      )}
      {f.chosen && (
        <ColumnChoice chosen={f.chosen} wanted={f.wanted} onChange={f.setChosen} open={f.problem !== ''} />
      )}
      {f.table && <Problems list={f.table.problems} />}
      {children}
    </>
  );
}

/** Saves a new result, or the changed files of an old one, and opens it. */
export function useSave<T extends WorkpaperTool>(
  tool: T,
  old: WorkpaperDetail<T> | null,
  reload: () => Promise<unknown>,
) {
  const { base, home } = useAssistant();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return {
    busy,
    error,
    /** `fresh` is what a new result starts with, such as empty notes. An old one keeps its own. */
    save: async (title: string, data: Partial<WorkpaperData[T]>, fresh: Partial<WorkpaperData[T]>) => {
      setBusy(true);
      setError('');
      try {
        if (old) {
          await api('PATCH', `${base}/${old.id}`, { version: old.version, title, data });
          await reload();
          router.push(`${home}/${old.id}`);
        } else {
          const { id } = await api<{ id: string }>('POST', base, {
            tool,
            title,
            data: { ...data, ...fresh },
          });
          router.push(`${home}/${id}`);
        }
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
      }
    },
  };
}
export function SaveRow({
  saving,
  ready,
  onSave,
  children,
}: {
  saving: { busy: boolean; error: string };
  ready: boolean;
  onSave: () => void;
  children: string;
}) {
  return (
    <>
      {saving.error && <Alert tone="danger">{saving.error}</Alert>}
      <div className="flex justify-end">
        <Button busy={saving.busy} disabled={!ready || saving.busy} onClick={onSave}>
          {children}
        </Button>
      </div>
    </>
  );
}
