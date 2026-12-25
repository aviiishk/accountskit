'use client';
import { FileText, Upload } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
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
  More,
  size,
  when,
} from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export default function Documents() {
  const { ws, company, can } = useWorkspace();
  const base = `/workspaces/${ws.id}/files`;
  const files = usePages<FileItem>(base);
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
  const drop = can('documents.upload') && {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const f = e.dataTransfer.files[0];
      if (f && !busy) void upload(f);
    },
  };
  return (
    <div className="relative min-h-[60dvh]" {...drop}>
      {over && (
        <div className="ak-fade pointer-events-none absolute -inset-3 z-10 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-primary-light/90 text-md font-semibold text-primary-pressed">
          Drop the file to upload it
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
      <Loaded data={files.items} error={files.error} retry={files.refresh}>
        {(list) =>
          list.length === 0 ? (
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
    </div>
  );
}
