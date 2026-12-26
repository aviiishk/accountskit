'use client';
import { useEffect, useState } from 'react';
import { RequestError } from '@accountskit/auth/client';
import { useWorkspace } from './workspace';

/**
 * Launches a tool once for all of its pages. The server decides whether it opens, and gives the address of the frame that
 * reads files. People who may only look at its results do not launch it.
 */
export function useLaunch(slug: string) {
  const { ws, company, can } = useWorkspace();
  const works = can('tools.launch');
  const companyId = company?.id;
  const [launch, setLaunch] = useState<{ for?: string; src?: string; error?: string }>({});
  useEffect(() => {
    if (!companyId || !works) return;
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
  }, [slug, ws.id, companyId, works]);
  const now = launch.for === companyId ? launch : {};
  return { works, src: now.src ?? null, error: now.error ?? null };
}
