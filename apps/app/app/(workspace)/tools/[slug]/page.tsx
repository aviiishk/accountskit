'use client';
import { ChevronRight, LoaderCircle, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RequestError, useApi } from '@accountskit/auth/client';
import type { Tool } from '@accountskit/contracts';
import { Alert, ButtonLink } from '@accountskit/ui';
import { useWorkspace } from '@/components/workspace';

/** Asks the server to launch the tool, then shows it in a frame. The server decides; this page only waits. */
export default function ToolHost() {
  const { slug } = useParams<{ slug: string }>();
  const { ws, company } = useWorkspace();
  const [state, setState] = useState<{ src?: string; error?: string }>({});
  const [ready, setReady] = useState(false);
  const tools = useApi<Tool[]>(`/workspaces/${ws.id}/tools`);
  const name = tools.data?.find((t) => t.slug === slug)?.name ?? 'Tool';
  const companyId = company?.id ?? null;
  useEffect(() => {
    const stop = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/launch/${slug}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ workspaceId: ws.id, companyId }),
          signal: stop.signal,
        });
        const body = await res.json();
        if (!res.ok) throw new RequestError(res.status, body.error.code, body.error.message);
        setState({ src: body.src });
      } catch (e) {
        if (!stop.signal.aborted)
          setState({
            error:
              e instanceof RequestError
                ? e.message
                : 'The tool did not open. Check your connection and try again.',
          });
      }
    })();
    return () => stop.abort();
  }, [slug, ws.id, companyId]);
  return (
    <div className="fixed inset-x-0 top-16 bottom-0 z-30 flex flex-col bg-canvas lg:top-0 lg:left-64">
      <h1 className="sr-only">{name}</h1>
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 border-b border-hairline bg-canvas px-4 md:px-6">
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center gap-1 text-sm">
            <li>
              <Link
                href="/tools"
                className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
              >
                My Tools
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight size={15} className="text-muted" />
            </li>
            <li aria-current="page" className="text-ink">
              {company?.name ?? ws.name}
            </li>
          </ol>
        </nav>
        <p className="hidden items-center gap-1.5 text-caption text-muted md:flex">
          <ShieldCheck size={15} aria-hidden />
          Runs in your browser. Statements are not sent to AccountsKit.
        </p>
      </div>
      {state.error ? (
        <div className="mx-auto w-full max-w-lg space-y-4 p-6">
          <Alert tone="danger" title="This tool cannot be opened">
            {state.error}
          </Alert>
          <ButtonLink href="/tools" size="sm" variant="secondary">
            Back to tools
          </ButtonLink>
        </div>
      ) : (
        <div className="relative flex-1">
          {!ready && (
            <div
              role="status"
              className="absolute inset-0 grid place-items-center bg-canvas text-sm text-muted"
            >
              <span className="flex items-center gap-2.5">
                <LoaderCircle size={20} className="ak-spin text-primary" aria-hidden />
                Opening the tool
              </span>
            </div>
          )}
          {state.src && (
            <iframe
              src={state.src}
              title={name}
              onLoad={() => setReady(true)}
              allow="clipboard-write"
              // Its own origin keeps the tool away from this page. The sandbox also stops it from navigating this tab.
              // Forms are for the tool's password box; its own policy stops them from being sent anywhere.
              sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
              className="absolute inset-0 size-full border-0"
            />
          )}
        </div>
      )}
    </div>
  );
}
