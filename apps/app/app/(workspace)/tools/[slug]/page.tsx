'use client';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApi } from '@accountskit/auth/client';
import type { Tool } from '@accountskit/contracts';
import { useLaunch } from '@/components/launch';
import { ToolProblem } from '@/components/tool-problem';
import { useWorkspace } from '@/components/workspace';

/** Asks the server to launch the tool, then shows it in a frame. The server decides; this page only waits. */
export default function ToolHost() {
  const { slug } = useParams<{ slug: string }>();
  const { ws } = useWorkspace();
  const { src, error, again } = useLaunch(slug, true);
  const frame = useRef<HTMLIFrameElement>(null);
  /** The address that has answered, and the one that has not in time. Another company brings another address. */
  const [ready, setReady] = useState<string | null>(null);
  const [silent, setSilent] = useState<string | null>(null);
  const tools = useApi<Tool[]>(`/workspaces/${ws.id}/tools`);
  const name = tools.data?.find((t) => t.slug === slug)?.name ?? 'Tool';
  useEffect(() => {
    if (!src) return;
    const stop = new AbortController();
    const late = setTimeout(() => setSilent(src), 25_000);
    window.addEventListener(
      'message',
      (e) => {
        if (e.source !== frame.current?.contentWindow || e.data !== 'accountskit:tool-ready') return;
        clearTimeout(late);
        setReady(src);
      },
      { signal: stop.signal },
    );
    return () => {
      clearTimeout(late);
      stop.abort();
    };
  }, [src]);
  const lost = src !== null && silent === src && ready !== src;
  return (
    <div data-fill className="flex flex-col bg-canvas">
      <h1 className="sr-only">{name}</h1>
      {error || lost ? (
        <div className="flex-1 overflow-y-auto bg-surface">
          <ToolProblem error={error ?? { status: 504, message: '' }} again={again} />
        </div>
      ) : (
        <div className="relative min-h-0 flex-1">
          {ready !== src || !src ? (
            <div
              role="status"
              className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-canvas px-6 text-center text-sm text-muted"
            >
              <span className="flex items-center gap-2.5">
                <LoaderCircle size={20} className="ak-spin text-primary" aria-hidden />
                Opening the tool
              </span>
            </div>
          ) : null}
          {src && (
            <iframe
              ref={frame}
              src={src}
              title={name}
              allow="clipboard-write"
              // Its own origin keeps the tool away from this page. The sandbox also stops it from navigating this tab.
              // Forms are for the tool's password box; its own policy stops them from being sent anywhere.
              sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
              className="absolute inset-0 size-full border-0"
            />
          )}
        </div>
      )}
      {src && !error && (
        <p className="flex min-h-7 shrink-0 items-center gap-1.5 border-t border-hairline bg-surface px-4 text-caption text-muted max-md:justify-end">
          <ShieldCheck size={14} className="shrink-0" aria-hidden />
          Runs in your browser. Statements are not sent to AccountsKit.
        </p>
      )}
    </div>
  );
}
