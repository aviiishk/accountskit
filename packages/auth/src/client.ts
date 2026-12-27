'use client';
import useSWR, { type SWRConfiguration } from 'swr';
import useSWRInfinite from 'swr/infinite';

export class RequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly requestId: string;
  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> = {},
    requestId = '',
  ) {
    super(message);
    this.name = 'RequestError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
  }
}

/** Tells the frame of the page how the connection is. The name is `NET_EVENT` in `@accountskit/ui`. */
const tell = (now: 'ok' | 'lost' | 'ended') =>
  window.dispatchEvent(new CustomEvent('ak:net', { detail: now }));
/** For answers without a body of ours, such as those of a proxy in between. */
const PLAIN: Record<number, string> = {
  408: 'This took too long. Try again.',
  413: 'This is too large.',
  429: 'Too many requests. Wait a minute and try again.',
  502: 'AccountsKit cannot be reached right now. Try again in a minute.',
  503: 'AccountsKit is not available right now. Try again in a few minutes.',
  504: 'AccountsKit took too long to answer. Try again in a minute.',
};

async function send<T>(url: string, init: RequestInit): Promise<T> {
  const read = init.method === 'GET';
  // The server gives up after 30 seconds. An upload may need longer on a slow line.
  const seconds = init.body instanceof FormData ? 300 : 40;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(seconds * 1000),
    });
  } catch (e) {
    if ((e as Error).name === 'TimeoutError')
      throw new RequestError(
        408,
        'TIMEOUT',
        read
          ? 'There was no answer in time. Try again.'
          : 'There was no answer in time. It may still have been saved, so look before you send it again.',
      );
    tell('lost');
    throw new RequestError(0, 'OFFLINE', 'No connection. Check your internet and try again.');
  }
  tell(res.status >= 502 && res.status <= 504 ? 'lost' : 'ok');
  const body = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (res.ok) return body as T;
  const e = body?.error;
  // A page that is loading goes to the sign-in page by itself. One that was saving stays, with what was typed.
  if (res.status === 401 && !read && url.startsWith('/api/v1')) tell('ended');
  throw new RequestError(
    res.status,
    e?.code ?? 'UNKNOWN',
    // This sentence asks people to quote the ID. Beside a form there is no other place where they could read it.
    e?.code === 'INTERNAL' && e.requestId
      ? `Something went wrong. Try again. If it continues, quote the request ID ${e.requestId}.`
      : (e?.message ?? PLAIN[res.status] ?? 'Something went wrong. Try again.'),
    Object.fromEntries((e?.details ?? []).map((d: { path: string; message: string }) => [d.path, d.message])),
    e?.requestId ?? '',
  );
}

export const api = <T = void>(method: string, path: string, json?: unknown) =>
  send<T>('/api/v1' + path, {
    method,
    ...(json instanceof FormData
      ? { body: json }
      : json === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) }),
  });
export const authAction = <T = void>(action: string, json: unknown = {}) =>
  send<T>('/api/auth/' + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(json),
  });

/**
 * Leaves for another page with a full load, which drops everything held in memory. It never settles, so that the button
 * stays busy until the browser has gone. A browser that later brings this page back from memory loads it again.
 */
export function leave(to: string, replace = false): Promise<never> {
  window.addEventListener('pageshow', (e) => e.persisted && window.location.reload());
  window.location[replace ? 'replace' : 'assign'](to);
  return new Promise(() => {});
}
/** Leaves the app for the sign-in page, which says why: the session is over, or its second step is missing. */
export function toSignIn(why: 'ended' | 'code') {
  const here = window.location.pathname + window.location.search;
  const q = new URLSearchParams({ ...(here !== '/' && { next: here }), why });
  window.location.assign(`/sign-in?${q}`);
}
const load = async <T>(path: string): Promise<T> => {
  try {
    return await api<T>('GET', path);
  } catch (e) {
    if (e instanceof RequestError && e.status === 401) toSignIn('ended');
    else if (e instanceof RequestError && e.code === 'MFA_REQUIRED') toSignIn('code');
    throw e;
  }
};
const settings: SWRConfiguration = {
  shouldRetryOnError: (e) => e instanceof RequestError && (e.status === 0 || e.status >= 500),
  errorRetryCount: 2,
};
/** The path includes the workspace, so one workspace's data is never shown for another. */
export const useApi = <T>(path: string | null) => useSWR<T, RequestError>(path, load, settings);

export function usePages<T>(path: string | null) {
  const r = useSWRInfinite<{ items: T[]; nextCursor: string | null }, RequestError>(
    (i, previous) =>
      path === null || (i > 0 && !previous?.nextCursor)
        ? null
        : `${path}${path.includes('?') ? '&' : '?'}limit=25${i > 0 ? `&cursor=${encodeURIComponent(previous!.nextCursor!)}` : ''}`,
    load,
    // Coming back to a list shows it at once and then asks again: something may have changed on the page in between.
    { ...settings, revalidateFirstPage: false, revalidateOnMount: true },
  );
  return {
    items: r.data?.flatMap((p) => p.items),
    error: r.error,
    refresh: () => r.mutate(),
    more: r.data?.at(-1)?.nextCursor ? () => r.setSize(r.size + 1) : null,
    loadingMore: r.isValidating && r.size > (r.data?.length ?? 0),
  };
}

export { safeNext } from './safe-next.ts';
export { useForm } from './use-form.ts';
