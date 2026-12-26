'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { RequestError, useApi } from '@accountskit/auth/client';
import type { LedgerSettings } from '@accountskit/accounting';
import type { Company, ExportFile } from '@accountskit/contracts';
import { Alert, ButtonLink, Loading } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

export const HOME = '/tools/invoice-to-accounting';
interface Tool {
  company: Company;
  /** The API path of this company's invoices. */
  base: string;
  /** Address of the reader's frame. Null for people who may read invoices but not work on them. */
  reader: string | null;
  settings: LedgerSettings;
  reloadSettings: () => Promise<unknown>;
}
const ToolContext = createContext<Tool | null>(null);
export const useInvoiceTool = () => useContext(ToolContext)!;

/** Launches the tool once for all of its pages. The server decides whether it opens. */
export function InvoiceTool({ children }: { children: ReactNode }) {
  const { ws, company, can } = useWorkspace();
  const works = can('tools.launch');
  const books = company && `/workspaces/${ws.id}/companies/${company.id}`;
  const settings = useApi<LedgerSettings>(books && `${books}/invoice-settings`);
  const [launch, setLaunch] = useState<{ for?: string; src?: string; error?: string }>({});
  const companyId = company?.id;
  useEffect(() => {
    if (!companyId || !works) return;
    const stop = new AbortController();
    void (async () => {
      try {
        const res = await fetch('/api/launch/invoice-to-accounting', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ workspaceId: ws.id, companyId }),
          signal: stop.signal,
        });
        const body = await res.json();
        if (!res.ok) throw new RequestError(res.status, body.error.code, body.error.message);
        setLaunch({ for: companyId, src: body.src });
      } catch (e) {
        if (!stop.signal.aborted)
          setLaunch({
            for: companyId,
            error:
              e instanceof RequestError
                ? e.message
                : 'The tool did not open. Check your connection and try again.',
          });
      }
    })();
    return () => stop.abort();
  }, [ws.id, companyId, works]);
  const now = launch.for === companyId ? launch : {};
  const problem = !company
    ? 'Add a company first. Invoices belong to the books of one company.'
    : (now.error ?? (settings.data ? null : settings.error?.message));
  if (problem)
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 pt-6">
        <Alert tone="danger" title="This tool cannot be opened">
          {problem}
        </Alert>
        <ButtonLink href={company ? '/tools' : '/companies'} size="sm" variant="secondary">
          {company ? 'Back to tools' : 'Go to companies'}
        </ButtonLink>
      </div>
    );
  if (!settings.data || (works && !now.src)) return <Loading />;
  return (
    <ToolContext
      value={{
        company: company!,
        base: `${books}/invoices`,
        reader: now.src ?? null,
        settings: settings.data,
        reloadSettings: () => settings.mutate(),
      }}
    >
      {/* Another company is another set of books: nothing of the last one may stay on the page. */}
      <div key={company!.id}>{children}</div>
    </ToolContext>
  );
}

export function saveFiles(files: ExportFile[]) {
  files.forEach((f, i) => {
    // Browsers drop a second download that starts in the same moment.
    setTimeout(() => {
      const url = URL.createObjectURL(new Blob([f.content], { type: f.type }));
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }, i * 400);
  });
}
const DAY = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** A calendar day, the same everywhere: "05 Dec 2026". */
export const day = (iso: string) => DAY.format(new Date(iso));
