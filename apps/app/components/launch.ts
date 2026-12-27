'use client';
import { useEffect, useState } from 'react';
import { RequestError, toSignIn } from '@accountskit/auth/client';
import { useWorkspace } from './workspace';

/**
 * Launches a tool once for all of its pages. The server decides whether it opens, and gives the address of the frame it
 * runs in. People who may only look at its results do not launch it, unless `always` is set.
 */
export function useLaunch(slug: string, always = false) {
  const { ws, company, can } = useWorkspace();
  const works = can('tools.launch');
  const companyId = company?.id ?? null;
  const start = always || (works && companyId !== null);
  const [turn, setTurn] = useState(0);
  const key = `${ws.id}/${companyId}/${turn}`;
  const [launch, setLaunch] = useState<{ for?: string; src?: string; error?: RequestError }>({});
  useEffect(() => {
    if (!start) return;
    const stop = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/launch/${slug}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ workspaceId: ws.id, companyId }),
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(40_000)]),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok)
          throw new RequestError(
            res.status,
            body?.error?.code ?? 'UNKNOWN',
            body?.error?.message ?? '',
            {},
            body?.error?.requestId,
          );
        setLaunch({ for: key, src: body.src });
      } catch (e) {
        if (stop.signal.aborted) return;
        if (e instanceof RequestError && e.status === 401) return toSignIn('ended');
        const error =
          e instanceof RequestError
            ? e
            : (e as Error).name === 'TimeoutError'
              ? new RequestError(408, 'TIMEOUT', '')
              : new RequestError(0, 'OFFLINE', '');
        setLaunch({ for: key, error });
      }
    })();
    return () => stop.abort();
  }, [slug, ws.id, companyId, key, start]);
  const now = launch.for === key ? launch : {};
  return {
    works,
    src: now.src ?? null,
    error: now.error ?? null,
    again: () => setTurn((n) => n + 1),
  };
}
