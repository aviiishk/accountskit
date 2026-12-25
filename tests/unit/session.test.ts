import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { safeNext } from '../../packages/auth/src/safe-next.ts';
import { createSession, sameOrigin } from '../../packages/auth/src/server.ts';

const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const fresh = jwt({ exp: Date.now() / 1000 + 600 });
const stale = jwt({ exp: Date.now() / 1000 - 5 });
const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://app.test${path}`, {
    method: 'POST',
    headers: { host: 'app.test', origin: 'http://app.test', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

let calls: { url: string; init: RequestInit }[] = [];
let answer: (url: string) => Response = () => Response.json({});
beforeEach(() => {
  calls = [];
  vi.stubEnv('AUTH_URL', 'http://auth.test');
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer(url);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const session = () =>
  createSession({ name: 'ak_test', actions: ['sign-in', 'sign-up', 'recover', 'sign-out'] });

it('accepts changes only from its own pages', () => {
  expect(sameOrigin(post('/x'))).toBe(true);
  expect(sameOrigin(post('/x', undefined, { origin: 'http://evil.test' }))).toBe(false);
  expect(sameOrigin(post('/x', undefined, { origin: 'null' }))).toBe(false);
  expect(sameOrigin(post('/x', undefined, { 'sec-fetch-site': 'cross-site' }))).toBe(false);
  expect(
    sameOrigin(new Request('http://app.test/x', { method: 'POST', headers: { host: 'app.test' } })),
  ).toBe(false);
});

it('keeps tokens in httpOnly cookies and never puts them in the answer', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  answer = () => Response.json({ access_token: fresh, refresh_token: 'refresh-secret' });
  const res = await session().auth(post('/a', { email: 'A@b.test', password: 'whatever-1' }), 'sign-in');
  const cookies = res.headers.getSetCookie();
  expect(res.status).toBe(200);
  expect(cookies).toHaveLength(2);
  for (const c of cookies)
    expect(c).toMatch(/^__Host-.*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  const body = await res.text();
  expect(body).not.toContain('refresh-secret');
  expect(body).not.toContain(fresh);
});

it('refuses other sites and actions that this app does not offer', async () => {
  const s = session();
  expect((await s.auth(post('/a', {}, { origin: 'http://evil.test' }), 'sign-out')).status).toBe(403);
  expect((await s.auth(post('/a', {}), 'enroll')).status).toBe(404);
  expect((await s.proxy(post('/api/v1/me', {}, { origin: 'http://evil.test' }))).status).toBe(403);
  expect(calls).toHaveLength(0);
});

it('does not reveal whether an address has an account', async () => {
  answer = () => Response.json({ error_code: 'user_already_exists' }, { status: 422 });
  const known = await session().auth(post('/a', { email: 'k@b.test', password: 'long-enough-1' }), 'sign-up');
  answer = () => Response.json({ id: 'x' });
  const unknown = await session().auth(
    post('/a', { email: 'u@b.test', password: 'long-enough-1' }),
    'sign-up',
  );
  expect([known.status, await known.text()]).toEqual([unknown.status, await unknown.text()]);
});

it('slows down password guessing', async () => {
  answer = () => Response.json({}, { status: 400 });
  const s = session();
  const codes: number[] = [];
  for (let i = 0; i < 12; i++)
    codes.push((await s.auth(post('/a', { email: 'guess@b.test', password: `p${i}` }), 'sign-in')).status);
  expect(codes.slice(0, 10)).toEqual(Array(10).fill(401));
  expect(codes.slice(10)).toEqual([429, 429]);
});

it('forwards requests with the token, and drops the cookies', async () => {
  answer = () => Response.json({ ok: 1 }, { headers: { 'set-cookie': 'x=1', 'x-request-id': 'r1' } });
  const res = await session().proxy(
    new Request('http://app.test/api/v1/me?a=1', {
      headers: { cookie: `ak_test_at=${fresh}; ak_test_rt=r` },
    }),
  );
  expect(calls[0]!.url).toBe('http://api.test/api/v1/me?a=1');
  expect(calls[0]!.init.headers).toEqual({ authorization: `Bearer ${fresh}` });
  expect(res.headers.get('set-cookie')).toBeNull();
  expect(res.headers.get('x-request-id')).toBe('r1');
});

it('requests that arrive together share one refresh, because a refresh token works once', async () => {
  answer = (url) =>
    url.includes('refresh_token')
      ? Response.json({ access_token: fresh, refresh_token: 'r2' })
      : Response.json({ ok: 1 });
  const s = session();
  const get = () =>
    new Request('http://app.test/api/v1/me', { headers: { cookie: `ak_test_at=${stale}; ak_test_rt=one` } });
  const all = await Promise.all([s.proxy(get()), s.proxy(get()), s.proxy(get())]);
  expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(calls.filter((c) => c.url.includes('refresh_token'))).toHaveLength(1);
});

it('clears the cookies when the refresh token is refused, but not when sign-in is down', async () => {
  const get = (rt: string) =>
    new Request('http://app.test/api/v1/me', {
      headers: { cookie: `ak_test_at=${stale}; ak_test_rt=${rt}` },
    });
  answer = () => Response.json({}, { status: 400 });
  const refused = await session().proxy(get('bad'));
  expect(refused.status).toBe(401);
  expect(refused.headers.getSetCookie().every((c) => c.includes('Max-Age=0'))).toBe(true);
  answer = () => Response.json({}, { status: 502 });
  const down = await session().proxy(get('later'));
  expect(down.status).toBe(503);
  expect(down.headers.getSetCookie()).toEqual([]);
});

it('returns people only to pages of this site after sign-in', () => {
  expect(safeNext('/documents?a=1')).toBe('/documents?a=1');
  for (const bad of [
    null,
    '',
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/\t/evil.test',
    'javascript:alert(1)',
  ])
    expect(safeNext(bad), String(bad)).toBe('/');
});
