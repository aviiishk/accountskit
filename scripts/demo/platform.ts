import { SignJWT } from 'jose';
import { createApp } from '../../apps/api/src/app.ts';
import { createPool } from '../../packages/database/src/index.ts';
import { storageFromConfig } from '../../packages/files/src/index.ts';
import { createLogger } from '../../packages/observability/src/index.ts';
import type { DemoTarget } from './guard.ts';

/**
 * The real API, in this process: the same routes, permission checks, database role and row-level security as the server
 * that `npm run dev:api` starts. Demo data therefore obeys the same rules as anything a person enters.
 */
export function openPlatform({ config }: DemoTarget) {
  const pool = createPool(config.DATABASE_URL, 4);
  const storage = storageFromConfig(config);
  const app = createApp({
    config,
    pool,
    storage,
    billing: null,
    rateLimit: 100_000,
    logger: createLogger('demo', { write: (l) => void (l.includes('"level":"error"') && console.error(l)) }),
  });
  return {
    storage,
    async call<T = void>(token: string, method: string, path: string, body?: unknown): Promise<T> {
      const form = body instanceof FormData;
      const res = await app.request('/api/v1' + path, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body === undefined || form ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }),
      });
      const json = (res.status === 204 ? undefined : await res.json()) as
        { error?: { message: string } } | undefined;
      if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${json?.error?.message ?? ''}`);
      return json as T;
    },
    /** The content of a document, from the signed path that the API gives. */
    text: async (token: string, path: string) =>
      (await app.request(path, { headers: { authorization: `Bearer ${token}` } })).text(),
    close: () => pool.end(),
  };
}

/** Supabase Auth, as the apps and as its administrator. The administrator's token is signed with the local secret. */
export function openAuth({ authUrl, jwtSecret }: DemoTarget) {
  const send = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await fetch(authUrl + path, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      throw new Error('Supabase Auth does not answer. Start it with: npm run stack:up');
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- GoTrue's JSON
    return { ok: res.ok, status: res.status, body: (await res.json().catch(() => null)) as any };
  };
  const must = async (...args: Parameters<typeof send>) => {
    const r = await send(...args);
    if (!r.ok)
      throw new Error(
        `Supabase Auth refused ${args[0]} ${args[1].split('?')[0]}: ${r.status} ${r.body?.msg}`,
      );
    return r.body;
  };
  return {
    send,
    must,
    admin: async (method: string, path: string, body?: unknown) =>
      must(
        method,
        '/admin' + path,
        await new SignJWT({ role: 'service_role' })
          .setProtectedHeader({ alg: 'HS256' })
          .setExpirationTime('1m')
          .sign(new TextEncoder().encode(jwtSecret)),
        body,
      ),
  };
}
