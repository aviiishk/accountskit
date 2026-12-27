'use client';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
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
    <div data-fill className="flex flex-col bg-canvas">
      <h1 className="sr-only">{name}</h1>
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
        <div className="relative min-h-0 flex-1">
          {!ready && (
            <div
              role="status"
              className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-canvas px-6 text-center text-sm text-muted"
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
      <p className="flex min-h-7 shrink-0 items-center gap-1.5 border-t border-hairline bg-surface px-4 text-caption text-muted">
        <ShieldCheck size={14} className="shrink-0" aria-hidden />
        Runs in your browser. Statements are not sent to AccountsKit.
      </p>
    </div>
  );
}
