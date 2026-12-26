'use client';
import { FileText, Upload } from 'lucide-react';
import { useDeferredValue, useEffect, useEffectEvent, useRef, useState } from 'react';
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
  when,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export default function Documents() {
  const { ws, company, can } = useWorkspace();
  const base = `/workspaces/${ws.id}/files`;
  const [q, setQ] = useState('');
  const [of, setOf] = useState('');
  const search = useDeferredValue(q.trim());
  const filtered = Boolean(search || of);
  const files = usePages<FileItem>(
    `${base}?${new URLSearchParams({ ...(search && { q: search }), ...(of && { companyId: of }) })}`,
  );
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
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
  const download = async (f: FileItem) => {
    setError('');
    try {
      window.location.assign((await api<{ path: string }>('POST', `${base}/${f.id}/download`)).path);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const button = can('documents.upload') && (
    <Button size="sm" busy={busy} onClick={() => input.current?.click()}>
      {!busy && <Upload size={16} aria-hidden />}
      {busy ? 'Uploading' : 'Upload'}
    </Button>
  );
  // The whole window takes the file. While a question is open, a drop does nothing.
  const onDrag = useEffectEvent((e: DragEvent) => {
    if (e.type === 'dragleave') {
      if (!e.relatedTarget) setOver(false); // out of the window, not over to another part of the page
      return;
    }
    if (!e.dataTransfer?.types.includes('Files') || !can('documents.upload') || remove) return;
    e.preventDefault();
    if (e.type === 'dragover') {
      e.dataTransfer.dropEffect = 'copy';
      setOver(true);
      return;
    }
    setOver(false);
    const [first, second] = e.dataTransfer.files;
    if (busy) setError('Wait until the first file is uploaded, then drop the next one.');
    else if (second) setError('Drop one file at a time. Nothing was uploaded.');
    else if (first) void upload(first);
  });
  useEffect(() => {
    const stop = new AbortController();
    for (const type of ['dragover', 'dragleave', 'drop'] as const)
      window.addEventListener(type, (e) => onDrag(e), { signal: stop.signal });
    return () => stop.abort();
  }, []);
  return (
    <>
      {over && (
        <div className="ak-fade pointer-events-none fixed inset-x-3 top-19 bottom-3 z-20 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-primary-light/95 px-6 text-center lg:left-67">
          <div className="flex flex-col items-center gap-2">
            <span className="grid size-14 place-items-center rounded-full bg-canvas text-primary shadow-card">
              <Upload size={24} strokeWidth={1.75} aria-hidden />
            </span>
            <p className="mt-1 text-md font-semibold text-primary-pressed">Drop the file to upload it</p>
            <p className="text-sm text-body">Filed under {company ? company.name : 'the whole workspace'}</p>
          </div>
        </div>
      )}
      <PageHeader
        title="Documents"
        description={
          <>
            Private to this workspace. New files are filed under{' '}
            {company ? <b className="text-ink">{company.name}</b> : 'the whole workspace'}. PDF, XLSX, CSV,
            TXT, XML, PNG or JPG, up to 10 MB.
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
      <div className="mb-5 flex flex-wrap gap-3">
        <SearchBar label="Search by file name" value={q} onChange={setQ} />
        {ws.companies.length > 0 && (
          <MiniSelect
            label="Show documents of"
            value={of}
            onChange={(e) => setOf(e.target.value)}
            className="h-12!"
          >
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
                head={['Name', 'Company', 'Added by', 'Added', { label: 'Size', numeric: true }, '']}
              >
                {list.map((f) => (
                  <tr key={f.id}>
                    <Td className="max-w-72 font-semibold break-words text-ink">{f.name}</Td>
                    <Td>
                      {f.companyId
                        ? (ws.companies.find((c) => c.id === f.companyId)?.name ?? '')
                        : 'Whole workspace'}
                    </Td>
                    <Td>{f.uploadedBy}</Td>
                    <Td className="whitespace-nowrap">{when(f.createdAt)}</Td>
                    <Td numeric className="whitespace-nowrap">
                      {size(f.sizeBytes)}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="tertiary"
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
