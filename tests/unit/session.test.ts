import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  createSession({
    name: 'ak_test',
    actions: [
      'sign-in',
      'sign-up',
      'recover',
      'sign-out',
      'resend',
      'verify',
      'recovery-codes',
      'two-step-off',
    ],
  });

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

describe('two-step verification', () => {
  const raised = jwt({ exp: Date.now() / 1000 + 600, aal: 'aal2' });
  const factorId = '33333333-3333-4333-8333-333333333333';
  const signedIn = { cookie: `ak_test_at=${fresh}; ak_test_rt=r` };
  const act = (action: string) => session().auth(post('/a', { factorId, code: '123456' }, signedIn), action);
  const upstream = (api: () => Response) => (url: string) =>
    url.includes('/me/two-step')
      ? api()
      : url.includes('refresh_token')
        ? Response.json({ access_token: fresh, refresh_token: 'plain' })
        : Response.json({ id: 'c', access_token: raised, refresh_token: 'raised' });
  const steps = () => calls.map((c) => `${c.init.method} ${c.url.replace(/^http:\/\//, '')}`);

  it('tells the sign-in page that a code is needed', async () => {
    const user = { factors: [{ id: factorId, status: 'verified', factor_type: 'totp' }] };
    answer = () => Response.json({ access_token: fresh, refresh_token: 'r', user });
    const signIn = async () =>
      (await session().auth(post('/a', { email: 'two@b.test', password: 'x' }), 'sign-in')).json();
    expect(await signIn()).toEqual({ factorId });
    user.factors[0]!.status = 'unverified';
    expect(await signIn()).toEqual({ factorId: null });
  });
  it('records it with the API before it hands out the raised session', async () => {
    answer = upstream(() => new Response(null, { status: 204 }));
    const ok = await act('verify');
    expect(ok.status).toBe(200);
    expect(ok.headers.getSetCookie().join()).toContain(raised);
    const put = calls.find((c) => c.url.endsWith('/me/two-step'))!;
    expect(put.init).toMatchObject({
      method: 'PUT',
      body: '{"enabled":true}',
      headers: { authorization: `Bearer ${raised}` },
    });
    answer = upstream(() => Response.json({}, { status: 500 }));
    const down = await act('verify');
    expect([down.status, down.headers.getSetCookie()]).toEqual([500, []]);
  });
  it('turns off only with a code, and only when the API agrees', async () => {
    answer = upstream(() =>
      Response.json({ error: { code: 'STAFF_TWO_STEP', message: 'm' } }, { status: 409 }),
    );
    expect((await act('two-step-off')).status).toBe(409);
    expect(steps().some((s) => s.startsWith('DELETE'))).toBe(false);
    calls = [];
    answer = upstream(() => new Response(null, { status: 204 }));
    const off = await act('two-step-off');
    expect(steps()).toEqual([
      `POST auth.test/factors/${factorId}/challenge`,
      `POST auth.test/factors/${factorId}/verify`,
      'PUT api.test/api/v1/me/two-step',
      'DELETE auth.test/factors/recovery-codes',
      `DELETE auth.test/factors/${factorId}`,
      'POST auth.test/token?grant_type=refresh_token',
    ]);
    expect(off.headers.getSetCookie().join()).not.toContain(raised);
  });
});

describe('recovery codes', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const token = (amr: object[]) =>
    jwt({ exp: now() + 600, aal: 'aal2', email: `r${Math.random()}@b.test`, amr });
  const app = '33333333-3333-4333-8333-333333333333';
  const factors = [
    { id: 'list', status: 'verified', factor_type: 'recovery_code' },
    { id: app, status: 'verified', factor_type: 'totp' },
  ];
  const run = (action: string, access: string, body: object) =>
    session().auth(post('/a', body, { cookie: `ak_test_at=${access}; ak_test_rt=r` }), action);
  const paths = () => calls.map((c) => `${c.init.method} ${c.url.replace(/^http:\/\/[^/]+/, '')}`);
  /** Supabase Auth and our API as they answer when everything is right. `list` is false: there are no codes yet. */
  const upstream =
    (list = true) =>
    (url: string) => {
      if (url.endsWith('/user')) return Response.json({ factors });
      if (url.endsWith('/two-step')) return new Response(null, { status: 204 });
      if (/recovery-codes(\/regenerate)?$/.test(url)) {
        const asked = calls.at(-1)!.init.method;
        if (asked === 'GET')
          return list ? Response.json({ total: 10, remaining: 4 }) : Response.json({}, { status: 404 });
        return Response.json({ codes: ['aaaabbbbccccdddd'] });
      }
      return Response.json({ id: 'c', access_token: token([]), refresh_token: 'next' });
    };

  it('are made right after a code, and later only with a new one from the app', async () => {
    answer = upstream(false);
    const fresh = token([{ method: 'totp', timestamp: now() - 20 }]);
    expect(await (await run('recovery-codes', fresh, {})).json()).toEqual({ codes: ['aaaabbbbccccdddd'] });
    expect(paths()).toEqual(['GET /factors/recovery-codes', 'POST /factors/recovery-codes']);

    calls = [];
    answer = upstream();
    const old = token([{ method: 'totp', timestamp: now() - 3600 }]);
    expect((await run('recovery-codes', old, {})).status).toBe(400);
    const byList = token([{ method: 'mfa/recovery_code', timestamp: now() }]);
    expect((await run('recovery-codes', byList, { recovery: 'aaaabbbbccccdddd' })).status).toBe(400);
    expect(calls, 'nothing was asked for').toEqual([]);
    expect((await run('recovery-codes', old, { factorId: app, code: '123456' })).status).toBe(200);
    expect(paths().at(-1)).toBe('POST /factors/recovery-codes/regenerate');
  });
  it('sign in once, and say why when they do not', async () => {
    answer = upstream();
    const r = await run('verify', token([]), { recovery: 'aaaa-bbbb-cccc-dddd' });
    expect([r.status, r.headers.getSetCookie().length]).toEqual([200, 2]);
    const say = async (body: object, status: number) => {
      answer = () => Response.json(body, { status });
      const res = await run('verify', token([]), { recovery: 'aaaa-bbbb-cccc-dddd' });
      return [res.status, ((await res.json()) as { error: { code: string } }).error.code];
    };
    expect(await say({ error_code: 'mfa_verification_failed' }, 422)).toEqual([400, 'BAD_CODE']);
    expect(await say({ error_code: 'mfa_recovery_codes_locked' }, 429)).toEqual([429, 'RATE_LIMITED']);
    expect(await say({}, 500), 'a failure of the server is not a wrong code').toEqual([
      503,
      'AUTH_UNAVAILABLE',
    ]);
  });
  it('turn two-step verification off, each way in the order that Supabase Auth allows', async () => {
    const removed = () => paths().filter((x) => x.startsWith('DELETE'));
    answer = upstream();
    expect((await run('two-step-off', token([]), { recovery: 'aaaa-bbbb-cccc-dddd' })).status).toBe(200);
    expect(removed()).toEqual([`DELETE /factors/${app}`, 'DELETE /factors/recovery-codes']);
    calls = [];
    expect((await run('two-step-off', token([]), { factorId: app, code: '123456' })).status).toBe(200);
    expect(removed()).toEqual(['DELETE /factors/recovery-codes', `DELETE /factors/${app}`]);
  });
  it('say that they are not available where Supabase has them switched off', async () => {
    answer = (url) =>
      url.endsWith('/recovery-codes') && calls.at(-1)!.init.method === 'POST'
        ? Response.json({ error_code: 'mfa_recovery_codes_enroll_not_enabled' }, { status: 422 })
        : upstream(false)(url);
    const r = await run('recovery-codes', token([{ method: 'totp', timestamp: now() }]), {});
    expect([r.status, ((await r.json()) as { error: { code: string } }).error.code]).toEqual([
      409,
      'RECOVERY_UNAVAILABLE',
    ]);
  });
});

it('sends a confirmation link again without saying whether the address is waiting for one', async () => {
  const ask = async (status: number, email: string) => {
    answer = () => Response.json({ error_code: 'x' }, { status });
    const r = await session().auth(post('/a', { email }), 'resend');
    return [r.status, await r.text()];
  };
  const same = await ask(200, 'one@b.test');
  expect(await ask(429, 'two@b.test')).toEqual(same);
  expect(await ask(400, 'three@b.test')).toEqual(same);
  expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ type: 'signup', email: 'one@b.test' });
  calls = [];
  for (let i = 0; i < 9; i++) await ask(200, 'often@b.test');
  expect(calls.length, 'one address gets at most five in five minutes').toBe(5);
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

describe('when Supabase Auth answers "too many requests"', () => {
  // It counts per address, and this server is one address for everybody, so this can happen to people who did nothing.
  const busy = () => Response.json({ error_code: 'over_request_rate_limit' }, { status: 429 });
  it('keeps the session, so that nobody is signed out', async () => {
    const old = { cookie: `ak_test_at=${stale}; ak_test_rt=${Math.random()}` };
    answer = busy;
    const res = await session().proxy(new Request('http://app.test/api/v1/me', { headers: old }));
    expect([res.status, res.headers.getSetCookie()]).toEqual([503, []]);
    answer = () => Response.json({}, { status: 400 }); // a refusal, on the other hand, ends it
    const gone = { cookie: `ak_test_at=${stale}; ak_test_rt=${Math.random()}` };
    const out = await session().proxy(new Request('http://app.test/api/v1/me', { headers: gone }));
    expect([out.status, out.headers.getSetCookie().length]).toEqual([401, 2]);
  });
  it('does not blame the code, the link or the password', async () => {
    const s = createSession({ name: 'ak_test', actions: ['confirm', 'verify', 'password'] });
    const cookie = { cookie: `ak_test_at=${fresh}; ak_test_rt=r` };
    const factorId = '33333333-3333-4333-8333-333333333333';
    answer = busy;
    for (const [action, body] of [
      ['confirm', { token: 't'.repeat(30), type: 'signup' }],
      ['verify', { factorId, code: '123456' }],
      ['password', { password: 'long-enough-1', current: 'x' }],
    ] as const) {
      const res = await s.auth(post('/a', body, cookie), action);
      expect([action, res.status, ((await res.json()) as { error: { code: string } }).error.code]).toEqual([
        action,
        429,
        'RATE_LIMITED',
      ]);
    }
  });
});

it('says so when new accounts are closed', async () => {
  answer = () => Response.json({ error_code: 'signup_disabled' }, { status: 422 });
  const res = await session().auth(post('/a', { email: 'n@b.test', password: 'long-enough-1' }), 'sign-up');
  expect([res.status, ((await res.json()) as { error: { code: string } }).error.code]).toEqual([
    403,
    'SIGNUP_CLOSED',
  ]);
});
