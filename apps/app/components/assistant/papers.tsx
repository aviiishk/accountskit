'use client';
import {
  ArrowLeft,
  CheckCheck,
  Download,
  FilePlus2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useState, type ReactNode } from 'react';
import { api, RequestError, useApi, usePages } from '@accountskit/auth/client';
import type { ExportFile, WorkpaperDetail, WorkpaperItem, WorkpaperTool } from '@accountskit/contracts';
import {
  Alert,
  Button,
  ButtonLink,
  Confirm,
  Empty,
  Loaded,
  More,
  PageHeader,
  Status,
  Table,
  Td,
  Timeline,
  useToast,
  when,
} from '@accountskit/ui';
import { saveFiles } from '@/components/save-files';
import { useAssistant } from './tool';

/** The first page of an assistant tool: what was done before, and a button for the next one. */
export function PaperList({
  title,
  description,
  start,
  empty,
  icon,
  columns,
  cells,
}: {
  title: string;
  description: ReactNode;
  start: string;
  empty: ReactNode;
  icon: LucideIcon;
  columns: (string | { label: string; numeric?: boolean })[];
  cells: (summary: WorkpaperItem['summary']) => ReactNode[];
}) {
  const { base, slug, home, works } = useAssistant();
  const list = usePages<WorkpaperItem>(`${base}?tool=${slug}`);
  const button = works && (
    <ButtonLink href={`${home}/new`} size="sm">
      <Plus size={16} aria-hidden />
      {start}
    </ButtonLink>
  );
  return (
    <>
      <PageHeader title={title} description={description} actions={list.items?.length ? button : undefined} />
      <Loaded data={list.items} error={list.error} retry={list.refresh}>
        {(items) =>
          items.length === 0 ? (
            <Empty icon={icon} title="Nothing here yet" action={button}>
              {works ? empty : 'Results appear here when someone who works on these books saves them.'}
            </Empty>
          ) : (
            <>
              <Table label={title} head={['Name', ...columns, 'Status', 'Last change']}>
                {items.map((i) => (
                  <tr key={i.id}>
                    <Td className="max-w-80">
                      <Link
                        href={`${home}/${i.id}`}
                        className="inline-flex min-h-11 items-center font-semibold break-words text-primary hover:underline md:min-h-9"
                      >
                        {i.title}
                      </Link>
                    </Td>
                    {cells(i.summary).map((c, n) => (
                      <Td key={n} numeric={typeof columns[n] === 'object' && columns[n].numeric}>
                        {c}
                      </Td>
                    ))}
                    <Td>
                      <Status value={i.status} />
                    </Td>
                    <Td className="text-muted">
                      {when(i.updatedAt)}, {i.updatedBy}
                    </Td>
                  </tr>
                ))}
              </Table>
              <More more={list.more} busy={list.loadingMore} />
            </>
          )
        }
      </Loaded>
    </>
  );
}

type Paper<T extends WorkpaperTool> = WorkpaperDetail<T>;
const Back = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link
    href={href}
    className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
  >
    <ArrowLeft size={16} aria-hidden />
    {children}
  </Link>
);
/** The page that starts a result, or changes the files of the one in `?paper=`. */
export function PaperForm<T extends WorkpaperTool>({
  searchParams,
  back,
  children,
}: {
  searchParams: Promise<{ paper?: string }>;
  back: string;
  children: (old: Paper<T> | null, reload: () => Promise<unknown>) => ReactNode;
}) {
  const { base, home, works } = useAssistant();
  const { paper } = use(searchParams);
  const old = useApi<Paper<T>>(paper && works ? `${base}/${paper}` : null);
  const reload = () => old.mutate();
  return (
    <>
      <Back href={paper ? `${home}/${paper}` : home}>{paper ? 'Back' : back}</Back>
      {!works ? (
        <Alert tone="info">You can look at saved results, but your role cannot make new ones.</Alert>
      ) : paper ? (
        <Loaded
          data={old.data}
          error={old.error}
          retry={reload}
          back={{ href: home, label: 'Saved results' }}
        >
          {(p) =>
            p.status === 'done' ? (
              <Alert tone="info">This is finished. Open it again before you change its files.</Alert>
            ) : (
              children(p, reload)
            )
          }
        </Loaded>
      ) : (
        children(null, reload)
      )}
    </>
  );
}

export interface PaperActions<T extends WorkpaperTool> {
  paper: Paper<T>;
  /** Finished, or this person may only look. */
  locked: boolean;
  /** Saves some parts of the content. Answers whether it worked; the page shows why not. */
  save: (data: Partial<Paper<T>['data']>, title?: string) => Promise<boolean>;
  saving: boolean;
}
/** One saved result: its name, its state, what can be done with it, and its history. */
export function PaperPage<T extends WorkpaperTool>({
  id,
  back,
  note,
  children,
}: {
  id: string;
  back: string;
  note: (p: Paper<T>) => ReactNode;
  children: (a: PaperActions<T>) => ReactNode;
}) {
  const { base, home, works } = useAssistant();
  const url = `${base}/${id}`;
  const load = useApi<Paper<T>>(url);
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const act = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(e as RequestError);
      return false;
    } finally {
      setBusy(null);
    }
  };
  return (
    <Loaded
      data={load.data}
      error={load.error}
      retry={() => load.mutate()}
      back={{ href: home, label: back }}
    >
      {(paper) => {
        const locked = !works || paper.status === 'done';
        const { version } = paper;
        return (
          <>
            <Back href={home}>{back}</Back>
            <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-bold tracking-tight break-words">
                  <span className="min-w-0">{paper.title}</span>
                  <Status value={paper.status} />
                </h1>
                <p className="mt-1.5 text-sm text-muted">{note(paper)}</p>
              </div>
              {works && (
                <div className="flex flex-wrap gap-2">
                  {paper.status === 'open' ? (
                    <>
                      <Button size="sm" variant="tertiary" onClick={() => setAsk(true)}>
                        Delete
                      </Button>
                      <ButtonLink href={`${home}/new?paper=${id}`} size="sm" variant="tertiary">
                        Change files
                      </ButtonLink>
                      <Button
                        size="sm"
                        variant="tertiary"
                        busy={busy === 'finish'}
                        disabled={busy !== null}
                        onClick={() =>
                          void act('finish', async () => {
                            await api('POST', `${url}/finish`, { version });
                            await load.mutate();
                          })
                        }
                      >
                        Mark as finished
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="tertiary"
                      busy={busy === 'reopen'}
                      disabled={busy !== null}
                      onClick={() =>
                        void act('reopen', async () => {
                          await api('POST', `${url}/reopen`, { version });
                          await load.mutate();
                        })
                      }
                    >
                      Open again
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="max-sm:order-first max-sm:w-full"
                    busy={busy === 'export'}
                    disabled={busy !== null}
                    onClick={() =>
                      void act('export', async () => {
                        const { files } = await api<{ files: ExportFile[] }>('POST', `${url}/export`);
                        saveFiles(files);
                        toast(`${files.length} files saved to your downloads`);
                        await load.mutate();
                      })
                    }
                  >
                    <Download size={16} aria-hidden />
                    Export
                  </Button>
                </div>
              )}
            </header>
            {error && (
              <div className="mb-5">
                <Alert tone="danger">
                  {error.message}
                  {error.code === 'WORKPAPER_CHANGED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2 flex!"
                      onClick={() => {
                        setError(null);
                        void load.mutate();
                      }}
                    >
                      Load it again
                    </Button>
                  )}
                </Alert>
              </div>
            )}
            {children({
              paper,
              locked,
              saving: busy === 'save',
              save: (data, title) =>
                act('save', async () => {
                  const r = await api<{ version: number }>('PATCH', url, {
                    version,
                    data,
                    ...(title && { title }),
                  });
                  // The rest of the content is thousands of rows that have not changed: no need to fetch them again.
                  await load.mutate(
                    { ...paper, ...r, ...(title && { title }), data: { ...paper.data, ...data } },
                    { revalidate: false },
                  );
                }),
            })}
            <section aria-label="History" className="mt-8 max-w-2xl">
              <h2 className="mb-3 text-base font-semibold">History</h2>
              <Timeline
                items={paper.events.map((e) => ({
                  key: e.id,
                  at: e.at,
                  icon: DID[e.action][0],
                  title: `${e.actor} ${DID[e.action][1]}`,
                }))}
              />
            </section>
            <Confirm
              open={ask}
              onClose={() => setAsk(false)}
              danger
              title={`Delete ${paper.title}?`}
              body="It disappears for everyone, with its notes."
              action="Delete"
              onConfirm={async () => {
                await api('DELETE', url);
                toast('Deleted');
                router.push(home);
              }}
            />
          </>
        );
      }}
    </Loaded>
  );
}
const DID: Record<WorkpaperDetail['events'][number]['action'], [LucideIcon, string]> = {
  created: [FilePlus2, 'started it'],
  changed: [Pencil, 'changed it'],
  finished: [CheckCheck, 'marked it as finished'],
  reopened: [RotateCcw, 'opened it again'],
  exported: [Download, 'exported it'],
  deleted: [Trash2, 'deleted it'],
};
