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

async function send<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, credentials: 'same-origin' });
  } catch {
    throw new RequestError(0, 'OFFLINE', 'No connection. Check your internet and try again.');
  }
  const body = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (res.ok) return body as T;
  const e = body?.error;
  throw new RequestError(
    res.status,
    e?.code ?? 'UNKNOWN',
    e?.message ?? 'Something went wrong. Try again.',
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
