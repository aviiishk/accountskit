import { z } from 'zod';

/**
 * The session layer of the customer and admin apps. It runs only on the server.
 * Browser <-> this app: httpOnly cookies. This app <-> Supabase Auth and the API: tokens.
 */
interface Tokens {
  access_token: string;
  refresh_token: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- GoTrue's JSON; each use checks what it needs
type Upstream = { ok: boolean; status: number; body: any };

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v.replace(/\/$/, '');
};

const claims = (
  jwt: string,
): { exp?: number; aal?: string; email?: string; amr?: { method: string; timestamp: number }[] } => {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8'));
  } catch {
    return {};
  }
};

async function authApi(method: string, path: string, body?: unknown, token?: string): Promise<Upstream> {
  const key = process.env['AUTH_PUBLISHABLE_KEY'];
  const res = await fetch(env('AUTH_URL') + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(key ? { apikey: key } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* the status is enough */
  }
  return { ok: res.ok, status: res.status, body: json };
}

const reply = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message, requestId: '', details: null } },
    { status, headers: { 'cache-control': 'no-store' } },
  );

/** Supabase Auth counts requests per address, and sees this server as one address for everybody. */
const busy = () =>
  reply(429, 'RATE_LIMITED', 'Too many people are signing in right now. Wait a minute and try again.');

/** Only this site's own pages may change anything. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  try {
    return (
      origin !== null &&
      new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host'))
    );
  } catch {
    return false;
  }
}

const attempts = new Map<string, { start: number; count: number }>();
/** Slows password and code guessing. Supabase Auth has its own limits; this one is per server process. */
function tooMany(key: string, max = 10, windowMs = 5 * 60_000): boolean {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, a] of attempts) if (now - a.start > windowMs) attempts.delete(k);
  const a = attempts.get(key);
  if (!a || now - a.start > windowMs) {
    attempts.set(key, { start: now, count: 1 });
    return false;
  }
  return ++a.count > max;
}

const refreshing = new Map<string, Promise<Upstream>>();

const email = z
  .email()
  .max(254)
  .transform((v) => v.trim().toLowerCase());
const password = z.string().min(10, 'Use at least 10 characters.').max(72, 'Use at most 72 characters.');
const code = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.');
const factorId = z.uuid();
const fromApp = z.object({ factorId, code });
/** Letters and digits from the emailed or printed list. Supabase Auth ignores spaces, hyphens and capitals itself. */
const fromList = z.object({ recovery: z.string().trim().min(8, 'Enter a whole recovery code.').max(60) });
/** Right after a code was entered, a stolen open browser is not the worry. Later the code is asked for again. */
const JUST_NOW = 5 * 60;
/** The authenticator app that Supabase Auth has on record for this person, if any. */
const verifiedFactor = (user: { factors?: { id: string; status: string; factor_type: string }[] } | null) =>
  user?.factors?.find((f) => f.status === 'verified' && f.factor_type === 'totp')?.id ?? null;

export type Action =
  | 'sign-in'
  | 'sign-up'
  | 'resend'
  | 'sign-out'
  | 'confirm'
  | 'recover'
  | 'password'
  | 'email'
  | 'factors'
  | 'enroll'
  | 'verify'
  | 'recovery-codes'
  | 'two-step-off';

export function createSession(options: { name: string; actions: Action[] }) {
  const secure = process.env['NODE_ENV'] === 'production';
  const AT = `${secure ? '__Host-' : ''}${options.name}_at`;
  const RT = `${secure ? '__Host-' : ''}${options.name}_rt`;
  const cookie = (name: string, value: string, maxAge: number) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  const store = (h: Headers, t: Tokens) => {
    h.append('set-cookie', cookie(AT, t.access_token, 60 * 60));
    h.append('set-cookie', cookie(RT, t.refresh_token, 30 * 24 * 60 * 60));
  };
  const clear = (h: Headers) => {
    h.append('set-cookie', cookie(AT, '', 0));
    h.append('set-cookie', cookie(RT, '', 0));
  };
  const read = (req: Request) => {
    const all = new Map(
      (req.headers.get('cookie') ?? '')
        .split(/; */)
        .map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]),
    );
    return { access: all.get(AT), refresh: all.get(RT) };
  };

  /** A usable access token, refreshed when it is about to expire. New cookies are written to h. */
  async function accessToken(req: Request, h: Headers): Promise<string | null> {
    const { access, refresh } = read(req);
    if (access && (claims(access).exp ?? 0) * 1000 > Date.now() + 20_000) return access;
    if (!refresh) return null;
    // Requests that arrive together share one refresh, because a refresh token works once.
    let work = refreshing.get(refresh);
    if (!work) {
      work = authApi('POST', '/token?grant_type=refresh_token', { refresh_token: refresh });
      refreshing.set(refresh, work);
      void work.catch(() => {}).finally(() => setTimeout(() => refreshing.delete(refresh), 5_000));
    }
    const r = await work;
    if (!r.ok) {
      // "Not now" is not "no": the session stays, and the next request tries again.
      if (r.status >= 500 || r.status === 429) throw new Error('auth unavailable');
      clear(h);
      return null;
    }
    store(h, r.body);
    return r.body.access_token;
  }

  const done = (h: Headers, body: unknown = { ok: true }) => {
    h.set('cache-control', 'no-store');
    return Response.json(body, { headers: h });
  };

  async function act(action: Action, req: Request, input: Record<string, unknown>): Promise<Response> {
    const h = new Headers();
    const ip = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'local';
    switch (action) {
      case 'sign-in': {
        const b = z.object({ email, password: z.string().min(1).max(200) }).parse(input);
        if (tooMany(`in:${ip}:${b.email}`))
          return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait five minutes and try again.');
        const r = await authApi('POST', '/token?grant_type=password', b);
        if (!r.ok) {
          if (r.status === 429)
            return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes and try again.');
          if (r.status >= 500) throw new Error('auth unavailable');
          return r.body?.error_code === 'email_not_confirmed'
            ? reply(
                403,
                'EMAIL_NOT_CONFIRMED',
                'Confirm your email address first. We sent you a link when you signed up.',
              )
            : reply(401, 'BAD_CREDENTIALS', 'The email or password is not correct.');
        }
        store(h, r.body);
        // With two-step verification on, the API refuses this session until "verify" has raised it.
        return done(h, { factorId: verifiedFactor(r.body.user) });
      }
      case 'sign-up': {
        const b = z.object({ email, password }).parse(input);
        if (tooMany(`up:${ip}`, 20))
          return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait five minutes and try again.');
        const r = await authApi('POST', '/signup', b);
        if (!r.ok && r.body?.error_code === 'weak_password')
          return reply(400, 'WEAK_PASSWORD', 'Choose a stronger password.');
        if (r.body?.error_code === 'signup_disabled')
          return reply(403, 'SIGNUP_CLOSED', 'New accounts are not open yet.');
        if (!r.ok && r.body?.error_code !== 'user_already_exists')
          return r.status === 429
            ? reply(429, 'RATE_LIMITED', 'Too many emails. Wait a minute and try again.')
            : reply(502, 'AUTH_UNAVAILABLE', 'We could not create the account. Try again.');
        return done(h); // the same answer whether or not the address already has an account
      }
      case 'recover': {
        const b = z.object({ email }).parse(input);
        if (!tooMany(`re:${b.email}`, 5)) await authApi('POST', '/recover', b);
        return done(h); // never says whether the account exists
      }
      case 'resend': {
        const b = z.object({ email }).parse(input);
        if (tooMany(`rs:${ip}`, 20))
          return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait five minutes and try again.');
        if (!tooMany(`rs:${b.email}`, 5)) await authApi('POST', '/resend', { type: 'signup', ...b });
        return done(h); // like "recover": the same answer for every address
      }
      case 'confirm': {
        const b = z
          .object({
            token: z.string().min(20).max(200),
            type: z.enum(['signup', 'recovery', 'email', 'email_change', 'invite', 'magiclink']),
          })
          .parse(input);
        const r = await authApi('POST', '/verify', { type: b.type, token_hash: b.token });
        if (r.status === 429) return busy();
        if (r.status >= 500) throw new Error('auth unavailable');
        // A change of address is confirmed from both mailboxes. After the first one there is no new session yet.
        if (r.ok && b.type === 'email_change' && !r.body?.access_token)
          return done(h, { ok: true, other: true });
        if (!r.ok || !r.body?.access_token)
          return reply(400, 'LINK_INVALID', 'This link has expired or was already used.');
        store(h, r.body);
        return done(h);
      }
      case 'sign-out': {
        const token = await accessToken(req, new Headers()).catch(() => null);
        const everywhere = input['everywhere'] === true;
        if (token)
          await authApi('POST', `/logout?scope=${everywhere ? 'global' : 'local'}`, undefined, token).catch(
            () => {},
          );
        clear(h);
        return done(h);
      }
      default:
    }

    const token = await accessToken(req, h);
    if (!token) return reply(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    const me = claims(token);
    /** Checks a code of the authenticator app or of the recovery list. When it is right, the answer holds new tokens. */
    const secondStep = async (): Promise<Upstream | Response> => {
      const listed = 'recovery' in input ? fromList.parse(input) : null;
      const app = listed ? null : fromApp.parse(input);
      if (tooMany(`mfa:${me.email}`, 8))
        return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait five minutes and try again.');
      if (listed) {
        const r = await authApi('POST', '/factors/recovery-codes/verify', { code: listed.recovery }, token);
        if (r.body?.error_code === 'mfa_recovery_codes_locked')
          return reply(429, 'RATE_LIMITED', 'Too many wrong recovery codes. Wait 15 minutes and try again.');
        if (r.status === 429) return busy();
        if (r.status >= 500) throw new Error('auth unavailable');
        return r.ok ? r : reply(400, 'BAD_CODE', 'That recovery code is not correct, or it was used before.');
      }
      const c = await authApi('POST', `/factors/${app!.factorId}/challenge`, {}, token);
      const r = c.ok
        ? await authApi(
            'POST',
            `/factors/${app!.factorId}/verify`,
            { challenge_id: c.body.id, code: app!.code },
            token,
          )
        : c;
      if (r.status === 429) return busy();
      return r.ok ? r : reply(400, 'BAD_CODE', 'That code is not correct. Codes change every 30 seconds.');
    };
    switch (action) {
      case 'password': {
        const b = z.object({ password, current: z.string().max(200).optional() }).parse(input);
        // Fresh from an emailed link, the person has just proved who they are. Otherwise ask for the current password.
        const fromLink = me.amr?.some(
          (a) => (a.method === 'otp' || a.method === 'recovery') && Date.now() / 1000 - a.timestamp < 15 * 60,
        );
        if (!fromLink) {
          if (tooMany(`pw:${me.email}`))
            return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait five minutes and try again.');
          const known =
            b.current &&
            (await authApi('POST', '/token?grant_type=password', { email: me.email, password: b.current }));
          if (known && known.status === 429) return busy();
          if (!known || !known.ok)
            return reply(400, 'BAD_CREDENTIALS', 'Your current password is not correct.');
        }
        const r = await authApi('PUT', '/user', { password: b.password }, token);
        if (r.status === 429) return busy();
        if (r.body?.error_code === 'insufficient_aal')
          return reply(403, 'MFA_REQUIRED', 'Enter the code from your authenticator app first.');
        if (!r.ok)
          return reply(
            400,
            'WEAK_PASSWORD',
            r.body?.error_code === 'same_password'
              ? 'Choose a password you are not using now.'
              : 'Choose a stronger password.',
          );
        await authApi('POST', '/logout?scope=others', undefined, token);
        return done(h);
      }
      case 'email': {
        const b = z.object({ email, current: z.string().min(1).max(200) }).parse(input);
        if (b.email === me.email?.toLowerCase())
          return reply(400, 'SAME_EMAIL', 'This is already your sign-in address.');
        if (tooMany(`pw:${me.email}`))
          return reply(429, 'RATE_LIMITED', 'Too many attempts. Wait five minutes and try again.');
        const known = await authApi('POST', '/token?grant_type=password', {
          email: me.email,
          password: b.current,
        });
        if (known.status === 429) return busy();
        if (!known.ok) return reply(400, 'BAD_CREDENTIALS', 'Your current password is not correct.');
        const r = await authApi('PUT', '/user', { email: b.email }, token);
        if (r.status === 429) return busy();
        if (r.body?.error_code === 'insufficient_aal')
          return reply(403, 'MFA_REQUIRED', 'Enter the code from your authenticator app first.');
        // The person is signed in and gave their password, so the answer may say that the address is taken.
        if (r.body?.error_code === 'email_exists')
          return reply(409, 'EMAIL_IN_USE', 'This address already has an AccountsKit account.');
        if (!r.ok) return reply(400, 'EMAIL_REFUSED', 'This address cannot be used. Check it and try again.');
        return done(h);
      }
      case 'factors': {
        const r = await authApi('GET', '/user', undefined, token);
        if (!r.ok) return reply(502, 'AUTH_UNAVAILABLE', 'We could not load your security settings.');
        const app = verifiedFactor(r.body);
        const list = app ? await authApi('GET', '/factors/recovery-codes', undefined, token) : null;
        return done(h, {
          level: me.aal ?? 'aal1',
          factorId: app,
          recovery: list?.ok ? { total: list.body.total, remaining: list.body.remaining } : null,
        });
      }
      case 'enroll': {
        const user = await authApi('GET', '/user', undefined, token);
        const factors = (user.body?.factors ?? []) as { id: string; status: string }[];
        if (verifiedFactor(user.body))
          return reply(409, 'ALREADY_ENROLLED', 'Two-step verification is already on.');
        for (const f of factors.filter((x) => x.status !== 'verified'))
          await authApi('DELETE', `/factors/${f.id}`, undefined, token);
        const r = await authApi(
          'POST',
          '/factors',
          { factor_type: 'totp', friendly_name: 'Authenticator app', issuer: 'AccountsKit' },
          token,
        );
        if (!r.ok)
          return reply(502, 'AUTH_UNAVAILABLE', 'We could not start two-step verification. Try again.');
        const svg = String(r.body.totp.qr_code);
        return done(h, {
          factorId: r.body.id,
          secret: r.body.totp.secret,
          qr: svg.startsWith('data:')
            ? svg
            : `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
        });
      }
      case 'recovery-codes': {
        const fresh = me.amr?.some((a) => a.method === 'totp' && Date.now() / 1000 - a.timestamp < JUST_NOW);
        let open = token;
        const out = new Headers(h);
        if (!fresh || me.aal !== 'aal2') {
          fromApp.parse(input); // a recovery code cannot be exchanged for a new list
          const r = await secondStep();
          if (r instanceof Response) return r;
          open = r.body.access_token;
          store(out, r.body);
        }
        const old = await authApi('GET', '/factors/recovery-codes', undefined, open);
        const r = await authApi('POST', `/factors/recovery-codes${old.ok ? '/regenerate' : ''}`, {}, open);
        if (r.body?.error_code === 'mfa_recovery_codes_enroll_not_enabled')
          return reply(
            409,
            'RECOVERY_UNAVAILABLE',
            'Recovery codes are not switched on for AccountsKit yet.',
          );
        if (!r.ok || !Array.isArray(r.body?.codes)) throw new Error('auth unavailable');
        return done(out, { codes: r.body.codes });
      }
      case 'verify':
      case 'two-step-off': {
        const r = await secondStep();
        if (r instanceof Response) return r;
        const on = action === 'verify';
        // The API keeps its own record, so that it can refuse password-only sessions whoever obtained them.
        const saved = await fetch(env('API_URL') + '/api/v1/me/two-step', {
          method: 'PUT',
          headers: { authorization: `Bearer ${r.body.access_token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ enabled: on }),
          signal: AbortSignal.timeout(10_000),
          cache: 'no-store',
        });
        if (!saved.ok) {
          const { error: e } = (await saved.json().catch(() => ({}))) as {
            error?: { code: string; message: string };
          };
          return reply(saved.status, e?.code ?? 'API_UNAVAILABLE', e?.message ?? 'Try again in a minute.');
        }
        const out = new Headers();
        store(out, r.body);
        if (on) return done(out);
        const app =
          'recovery' in input
            ? verifiedFactor((await authApi('GET', '/user', undefined, r.body.access_token)).body)
            : String(input['factorId']);
        const dropApp = async () => {
          const gone = app
            ? await authApi('DELETE', `/factors/${app}`, undefined, r.body.access_token)
            : { ok: false };
          if (!gone.ok) throw new Error('auth unavailable'); // the next sign-in still asks for the code
        };
        const dropList = () => authApi('DELETE', '/factors/recovery-codes', undefined, r.body.access_token);
        // Whatever this session was opened with goes last: once it is gone, the session may not remove the other.
        if ('recovery' in input) {
          await dropApp();
          await dropList(); // newer versions of Supabase Auth have already removed it together with the app
        } else {
          const list = await dropList();
          if (!list.ok && list.status !== 404) throw new Error('auth unavailable');
          await dropApp();
        }
        const plain = await authApi('POST', '/token?grant_type=refresh_token', {
          refresh_token: r.body.refresh_token,
        });
        const last = new Headers();
        if (plain.ok) store(last, plain.body);
        else clear(last);
        return done(last);
      }
      default:
        return reply(404, 'NOT_FOUND', 'Not found.');
    }
  }

  /** POST /api/auth/:action */
  async function auth(req: Request, action: string): Promise<Response> {
    if (!sameOrigin(req)) return reply(403, 'CROSS_ORIGIN', 'This request did not come from this site.');
    if (!options.actions.includes(action as Action)) return reply(404, 'NOT_FOUND', 'Not found.');
    try {
      const text = await req.text();
      if (text.length > 4096) return reply(413, 'TOO_LARGE', 'This is too large.');
      const input: unknown = text ? JSON.parse(text) : {};
      return await act(
        action as Action,
        req,
        typeof input === 'object' && input ? (input as Record<string, unknown>) : {},
      );
    } catch (e) {
      if (e instanceof z.ZodError)
        return Response.json(
          {
            error: {
              code: 'VALIDATION_FAILED',
              message: e.issues[0]?.message ?? 'Check the form.',
              requestId: '',
              details: e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
            },
          },
          { status: 400 },
        );
      if (e instanceof SyntaxError) return reply(400, 'VALIDATION_FAILED', 'The request is not valid.');
      return reply(503, 'AUTH_UNAVAILABLE', 'Sign-in is not available right now. Try again in a minute.');
    }
  }

  /** Sends one request to the API as the signed-in user. */
  async function callApi(
    req: Request,
    path: string,
    init: { method: string; body?: RequestInit['body']; contentType?: string | null },
    h: Headers,
  ): Promise<Response | null> {
    const token = await accessToken(req, h);
    if (!token) return null;
    return fetch(env('API_URL') + path, {
      method: init.method,
      body: init.body ?? null,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.contentType ? { 'content-type': init.contentType } : {}),
      },
      signal: AbortSignal.timeout(30_000),
      cache: 'no-store',
      redirect: 'manual',
    });
  }

  /** Forwards /api/v1/* to the API and adds the token. */
  async function proxy(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const write = req.method !== 'GET' && req.method !== 'HEAD';
    if (write && !sameOrigin(req))
      return reply(403, 'CROSS_ORIGIN', 'This request did not come from this site.');
    if (Number(req.headers.get('content-length') ?? 0) > 11 * 1024 * 1024)
      return reply(413, 'TOO_LARGE', 'Files can be up to 10 MB.');
    const h = new Headers({ 'cache-control': 'no-store' });
    try {
      const body = write ? await req.arrayBuffer() : null;
      const res = await callApi(
        req,
        url.pathname + url.search,
        {
          method: req.method,
          body: body?.byteLength ? body : null,
          contentType: req.headers.get('content-type'),
        },
        h,
      );
      if (!res) {
        const out = reply(401, 'UNAUTHENTICATED', 'Sign in to continue.');
        for (const c of h.getSetCookie()) out.headers.append('set-cookie', c);
        return out;
      }
      for (const k of [
        'content-type',
        'content-disposition',
        'retry-after',
        'x-request-id',
        'x-content-type-options',
      ]) {
        const v = res.headers.get(k);
        if (v) h.set(k, v);
      }
      return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: h });
    } catch {
      return reply(503, 'API_UNAVAILABLE', 'AccountsKit is not reachable right now. Try again in a minute.');
    }
  }

  return { auth, proxy, callApi, hasSession: (req: Request) => Boolean(read(req).refresh) };
}

/** A strict Content-Security-Policy with a fresh nonce for each page. */
export function pagePolicy(nonce: string, dev: boolean, frames = "'none'"): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    `frame-src ${frames}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}
export const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];
