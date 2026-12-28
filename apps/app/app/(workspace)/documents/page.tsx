'use client';
import { FileImage, FileSpreadsheet, FileText, FileCode, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { FileItem } from '@accountskit/contracts';
import { api, usePages } from '@accountskit/auth/client';
import {
  Alert,
  Button,
  Confirm,
  Empty,
  PageHeader,
  Table,
  Td,
  useToast,
  Loaded,
  MiniSelect,
  More,
  SearchBar,
  size,
  useSearch,
  when,
} from '@accountskit/ui';
import { DropFiles } from '@/components/drop-files';
import { saveFrom } from '@/components/save-files';
import { useWorkspace } from '@/components/workspace';

const KINDS = [
  [/^(xlsx|csv)$/, FileSpreadsheet],
  [/^(png|jpe?g)$/, FileImage],
  [/^xml$/, FileCode],
] as const;
/** What kind of file it is, by its ending: a sign and the ending itself, never by colour alone. */
function FileKind({ name }: { name: string }) {
  const end = name.includes('.') ? name.split('.').at(-1)!.toLowerCase() : '';
  const Icon = KINDS.find(([of]) => of.test(end))?.[1] ?? FileText;
  return (
    <span
      aria-hidden
      className="grid h-10 w-9 shrink-0 place-content-center justify-items-center gap-0.5 rounded-[6px] bg-surface-sunken text-body"
    >
      <Icon size={16} strokeWidth={1.75} />
      <span className="text-[10px] leading-none font-bold uppercase">{end.slice(0, 4)}</span>
    </span>
  );
}

export default function Documents() {
  const { ws, company, can } = useWorkspace();
  const base = `/workspaces/${ws.id}/files`;
  const [q, setQ, search] = useSearch();
  const [of, setOf] = useState('');
  const filtered = Boolean(search || of);
  const files = usePages<FileItem>(
    `${base}?${new URLSearchParams({ ...(search && { q: search }), ...(of && { companyId: of }) })}`,
  );
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remove, setRemove] = useState<FileItem | null>(null);
  const toast = useToast();
  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Files can be up to 10 MB.');
      const form = new FormData();
      form.set('file', file);
      if (company) form.set('companyId', company.id);
      await api('POST', base, form);
      await files.refresh();
      toast(`${file.name} uploaded`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const [fetching, setFetching] = useState<string | null>(null);
  const download = async (f: FileItem) => {
    if (fetching) return;
    setError('');
    setFetching(f.id);
    try {
      await saveFrom((await api<{ path: string }>('POST', `${base}/${f.id}/download`)).path, f.name);
    } catch (e) {
      setError(`${f.name} was not downloaded. ${(e as Error).message}`);
    } finally {
      setFetching(null);
    }
  };
  const button = can('documents.upload') && (
    <Button size="sm" busy={busy} onClick={() => input.current?.click()}>
      {!busy && <Upload size={16} aria-hidden />}
      {busy ? 'Uploading' : 'Upload'}
    </Button>
  );
  const drop = ([first, second]: File[]) => {
    if (busy) setError('Wait until the first file is uploaded, then drop the next one.');
    else if (second) setError('Drop one file at a time. Nothing was uploaded.');
    else if (first) void upload(first);
  };
  return (
    <>
      <DropFiles
        enabled={can('documents.upload') && !remove}
        title="Drop the file to upload it"
        note={`Filed under ${company ? company.name : 'the whole workspace'}`}
        onFiles={drop}
      />
      <PageHeader
        title="Documents"
        description={
          <>
            Private to this workspace. New files are filed under{' '}
            {company ? <b className="text-ink">{company.name}</b> : 'the whole workspace'}. PDF, Excel, CSV,
            text, XML or picture, up to 10 MB.
          </>
        }
        actions={button}
      />
      <input
        ref={input}
        type="file"
        className="hidden"
        aria-label="Choose a file to upload"
        accept=".pdf,.xlsx,.csv,.txt,.xml,.png,.jpg,.jpeg"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="flex min-w-0 flex-1 basis-64 md:max-w-sm">
          <SearchBar label="Search by file name" value={q} onChange={setQ} />
        </div>
        {ws.companies.length > 0 && (
          <MiniSelect label="Show documents of" value={of} onChange={(e) => setOf(e.target.value)}>
            <option value="">All companies</option>
            <option value="none">Whole workspace</option>
            {ws.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </MiniSelect>
        )}
      </div>
      <Loaded data={files.items} error={files.error} retry={files.refresh}>
        {(list) =>
          list.length === 0 && filtered ? (
            <Empty icon={FileText} title="No document matches">
              Try another name or company.
            </Empty>
          ) : list.length === 0 ? (
            <Empty icon={FileText} title="No documents yet">
              Statements you open in Statement to Tally are not stored here. Only files you upload on this
              page are.
            </Empty>
          ) : (
            <>
              <Table
                label="Documents"
                head={['Name', 'Company', 'Added', { label: 'Size', numeric: true }, '']}
              >
                {list.map((f) => (
                  <tr key={f.id}>
                    <Td className="max-w-96">
                      <div className="flex items-center gap-3">
                        <FileKind name={f.name} />
                        <span className="min-w-0 font-semibold break-words text-ink">{f.name}</span>
                      </div>
                    </Td>
                    <Td>
                      {f.companyId
                        ? (ws.companies.find((c) => c.id === f.companyId)?.name ?? '')
                        : 'Whole workspace'}
                    </Td>
                    <Td>
                      <span className="whitespace-nowrap">{when(f.createdAt)}</span>
                      <span className="block text-caption text-muted">{f.uploadedBy}</span>
                    </Td>
                    <Td numeric className="whitespace-nowrap">
                      {size(f.sizeBytes)}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="tertiary"
                        busy={fetching === f.id}
                        onClick={() => void download(f)}
                        aria-label={`Download ${f.name}`}
                      >
                        Download
                      </Button>
                      {can('documents.delete') && (
                        <Button
                          size="sm"
                          variant="tertiary"
                          onClick={() => setRemove(f)}
                          aria-label={`Delete ${f.name}`}
                        >
                          Delete
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </Table>
              <More more={files.more} busy={files.loadingMore} />
            </>
          )
        }
      </Loaded>
      <Confirm
        open={remove !== null}
        onClose={() => setRemove(null)}
        danger
        title={`Delete ${remove?.name}?`}
        body="It disappears for everyone in the workspace."
        action="Delete"
        onConfirm={async () => {
          await api('DELETE', `${base}/${remove!.id}`);
          await files.refresh();
          toast('Document deleted');
        }}
      />
    </>
  );
}
