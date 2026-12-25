import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  databaseProblem,
  ENV_VARIABLES,
  loadApiConfig,
  loadAdminAppConfig,
  loadCustomerAppConfig,
  loadWebsiteConfig,
  loadWorkerConfig,
} from '../../packages/config/src/index.ts';
import { storageKeyHeaders } from '../../packages/files/src/index.ts';
import { demoTarget } from '../../scripts/demo/guard.ts';
import {
  checkBrowserSafety,
  checkCloudinary,
  checkPrograms,
  checkServices,
  checkSignInSettings,
  checkStorage,
  cloudinaryCredits,
} from '../../scripts/env-check.ts';
import { refusal } from '../../scripts/migrate.ts';

const read = (file: string) => readFileSync(file, 'utf8');
const LOCAL = parseEnv(read('.env.example')) as NodeJS.ProcessEnv;
const names = ENV_VARIABLES.map((v) => v.name);
/** Names that a file sets or offers in a comment. */
const offered = (file: string) => [...read(file).matchAll(/^(?:# )?([A-Z][A-Z_]+)=/gm)].map((m) => m[1]!);
const json =
  (body: unknown, status = 200) =>
  async () =>
    new Response(JSON.stringify(body), { status });

describe('the list of variables', () => {
  it('covers every variable that the code reads', () => {
    const files = execFileSync('git', [
      'ls-files',
      '-co',
      '--exclude-standard',
      'apps',
      'packages',
      'scripts',
    ])
      .toString()
      .split('\n')
      .filter((f) => /\.tsx?$/.test(f));
    const used = files.flatMap((f) =>
      [...read(f).matchAll(/process\.env(?:\.|\[')([A-Z_]+)/g)].map((m) => m[1]!),
    );
    const own = ['NODE_ENV', 'NEXT_RUNTIME']; // set by Node and Next.js
    expect([...new Set(used)].filter((n) => !names.includes(n) && !own.includes(n))).toEqual([]);
  });
  it('is the same in the examples and in the documentation', () => {
    expect(offered('.env.example').sort()).toEqual([...names].sort());
    for (const file of ['.env.development.example', '.env.staging.example', '.env.production.example'])
      expect(offered(file).filter((n) => !names.includes(n) && n !== 'NODE_ENV')).toEqual([]);
    const docs = read('docs/ENVIRONMENT-SETUP.md');
    expect(names.filter((n) => !docs.includes(`\`${n}\``))).toEqual([]);
  });
  it('never makes a secret public', () =>
    expect(ENV_VARIABLES.filter((v) => v.secret && v.name.startsWith('NEXT_PUBLIC_'))).toEqual([]));
  it('keeps values for secrets out of the hosted examples', () => {
    for (const file of ['.env.staging.example', '.env.production.example']) {
      const env = parseEnv(read(file));
      expect(ENV_VARIABLES.filter((v) => v.secret && env[v.name]).map((v) => v.name)).toEqual([]);
      expect(read(file)).not.toContain('local-dev-only');
    }
  });
  it('gives the short local example the same values as the full one', () =>
    expect(LOCAL).toMatchObject(parseEnv(read('.env.development.example'))));
});

describe('validation', () => {
  it('accepts the local example for every program', () =>
    expect(checkPrograms(LOCAL).map((l) => l.mark)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']));
  it('names the program and the missing setting', () => {
    expect(() => loadWebsiteConfig({})).toThrow(/website:\n {2}NEXT_PUBLIC_SITE_URL: is missing/);
    expect(() => loadAdminAppConfig({ ...LOCAL, API_URL: '' })).toThrow(
      /admin app:\n {2}API_URL: is missing/,
    );
  });
  it('refuses a secret key where the publishable one belongs, without showing it', () => {
    const old = `x.${Buffer.from('{"role":"service_role"}').toString('base64url')}.y`;
    for (const key of ['sb_secret_abc', old]) {
      const start = () => loadCustomerAppConfig({ ...LOCAL, AUTH_PUBLISHABLE_KEY: key });
      expect(start).toThrow(/AUTH_PUBLISHABLE_KEY: is a secret key/);
      expect(start).not.toThrow(key);
    }
    expect(() => loadCustomerAppConfig({ ...LOCAL, AUTH_PUBLISHABLE_KEY: 'sb_publishable_a' })).not.toThrow();
  });
  it('refuses a tool address that shares the session, and local secrets on a real address', () => {
    expect(() => loadCustomerAppConfig({ ...LOCAL, TOOL_ORIGIN: LOCAL['APP_ORIGIN'] })).toThrow(
      /TOOL_ORIGIN/,
    );
    expect(() => loadCustomerAppConfig({ ...LOCAL, APP_ORIGIN: 'https://app.example.com' })).toThrow(
      /TOOL_TICKET_SECRET: still has the local/,
    );
  });
  it('refuses half a storage setting, which would put documents on the wrong disk', () => {
    const url = { SUPABASE_STORAGE_URL: 'https://p.supabase.co/storage/v1' };
    expect(() => loadWorkerConfig({ ...LOCAL, ...url })).toThrow(/SUPABASE_STORAGE_KEY: set both/);
    expect(() => loadWorkerConfig({ ...LOCAL, ...url, SUPABASE_STORAGE_KEY: 'sb_publishable_x' })).toThrow(
      /needs the secret key/,
    );
  });
});

describe('env:check', () => {
  it('reports what is missing by name only', () => {
    const lines = checkServices({ ...LOCAL, SIGNING_SECRET: '', CLOUDINARY_API_KEY: 'key-value-1' });
    const by = Object.fromEntries(lines.map((l) => [l.name, l]));
    expect(by['Security']).toMatchObject({ mark: 'fail', text: 'missing: SIGNING_SECRET' });
    expect(by['Cloudinary']).toMatchObject({ mark: 'warn' });
    expect(JSON.stringify(lines)).not.toMatch(/key-value-1|local-dev-only/);
  });
  it('finds a secret in a public variable and in a built page', () => {
    const root = mkdtempSync(join(tmpdir(), 'ak-env-'));
    try {
      const chunks = join(root, 'apps/app/.next/static/chunks');
      mkdirSync(chunks, { recursive: true });
      writeFileSync(join(chunks, 'a.js'), 'let a="harmless"');
      expect(checkBrowserSafety(LOCAL, root)[0]!.mark).toBe('ok');
      writeFileSync(join(chunks, 'b.js'), `let b="${LOCAL['SIGNING_SECRET']}"`);
      const [found] = checkBrowserSafety({ ...LOCAL, NEXT_PUBLIC_API_SECRET: 'x' }, root);
      expect(found).toMatchObject({ mark: 'fail' });
      expect(found!.text).toContain('the app bundle contains SIGNING_SECRET');
      expect(found!.text).toContain('NEXT_PUBLIC_API_SECRET');
      expect(found!.text).not.toContain('local-dev-only');
    } finally {
      rmSync(root, { recursive: true });
    }
  });
  it('insists on a private bucket (against a stand-in server)', async () => {
    const env = {
      SUPABASE_STORAGE_URL: 'https://p.supabase.co/storage/v1',
      SUPABASE_STORAGE_KEY: 'sb_secret_x',
    };
    expect(await checkStorage(env, json({ public: false }))).toMatchObject({ mark: 'ok' });
    expect(await checkStorage(env, json({ public: true }))).toMatchObject({ mark: 'fail' });
    expect(await checkStorage(env, json({}, 400))).toMatchObject({ mark: 'fail' });
  });
  it('sends new Supabase keys as apikey only, and old ones as a token too', () => {
    expect(storageKeyHeaders('sb_secret_x')).toEqual({ apikey: 'sb_secret_x' });
    expect(storageKeyHeaders('old')).toEqual({ apikey: 'old', authorization: 'Bearer old' });
  });
  it('counts Cloudinary credits and warns early (against a stand-in server)', async () => {
    const gb = 1024 ** 3;
    const usage = { storage: { usage: 2 * gb }, bandwidth: { usage: gb }, transformations: { usage: 500 } };
    expect(cloudinaryCredits(usage)).toEqual({ used: 3.5, limit: 25 });
    expect(cloudinaryCredits({ credits: { usage: 9, limit: 30 } })).toEqual({ used: 9, limit: 30 });
    const env = { CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' };
    expect(await checkCloudinary({})).toBeNull();
    expect(await checkCloudinary(env, json(usage))).toMatchObject({ mark: 'ok' });
    expect(await checkCloudinary(env, json({ credits: { usage: 20, limit: 25 } }))).toMatchObject({
      mark: 'warn',
    });
  });
});

describe('demo commands', () => {
  it('accept the local example', () =>
    expect(demoTarget(LOCAL).ownerUrl).toBe(LOCAL['MIGRATION_DATABASE_URL']));
  const far = 'postgres://ak_api:x@db.example.com:5432/accountskit';
  it.each<[string, NodeJS.ProcessEnv]>([
    ['production', { NODE_ENV: 'production' }],
    ['a database that is not named in DEMO_DATABASE', { DEMO_DATABASE: '' }],
    ['another database on this computer', { DEMO_DATABASE: '127.0.0.1:55432/other' }],
    ['a hosted owner connection', { MIGRATION_DATABASE_URL: far }],
    ['a hosted API connection', { DATABASE_URL: far }],
    ['two different databases', { DATABASE_URL: LOCAL['DATABASE_URL']!.replace(/accountskit$/, 'other') }],
    ['a hosted sign-in server', { AUTH_URL: 'https://p.supabase.co/auth/v1' }],
    ['a sign-in secret of its own', { AUTH_JWT_SECRET: 'x'.repeat(40) }],
    ['a public address', { APP_ORIGIN: 'https://app.example.com' }],
    [
      'hosted document storage',
      { SUPABASE_STORAGE_URL: 'https://p.supabase.co/storage/v1', SUPABASE_STORAGE_KEY: 'sb_secret_x' },
    ],
  ])('refuse %s', (_what, change) => expect(() => demoTarget({ ...LOCAL, ...change })).toThrow());
});

describe('a hosted Supabase database', () => {
  const HOST = 'aws-0-ap-south-1.pooler.supabase.com:5432/postgres';
  const TLS = '?sslmode=verify-full&sslrootcert=ca.crt';
  const at = (role: string, query = TLS, host = HOST) => `postgres://${role}@${host}${query}`;
  it('is reached only as the right role, and over a connection that checks the server', () => {
    for (const good of [at('ak_api.abc'), at('ak_api', TLS, 'db.abc.supabase.co:5432/postgres')])
      expect(databaseProblem(good, 'ak_api')).toBeNull();
    for (const role of ['postgres.abc', 'ak_worker.abc', 'ak_api_x.abc'])
      expect(databaseProblem(at(role), 'ak_api')).toContain('role ak_api');
    for (const query of [
      '',
      '?sslmode=require',
      '?sslmode=no-verify&sslrootcert=ca.crt',
      '?sslmode=verify-full',
      `${TLS}&sslmode=disable`, // the driver would take the last one
      `${TLS}&ssl=0`,
    ])
      expect([query, databaseProblem(at('ak_api.abc', query), 'ak_api')]).toEqual([
        query,
        expect.stringContaining('sslmode=verify-full'),
      ]);
    expect(databaseProblem(LOCAL['DATABASE_URL']!, 'ak_api')).toBeNull();
  });
  it('stops the API and the worker from starting, without showing the address', () => {
    const url = at('postgres.abc:hidden-value');
    expect(() => loadApiConfig({ ...LOCAL, DATABASE_URL: url })).toThrow(/DATABASE_URL: must use the role/);
    expect(() => loadApiConfig({ ...LOCAL, DATABASE_URL: url })).not.toThrow(/hidden-value/);
    expect(() => loadWorkerConfig({ ...LOCAL, WORKER_DATABASE_URL: at('ak_worker.abc', '') })).toThrow(
      /sslmode/,
    );
  });
  it('is migrated only when its project is named, over the session pooler, with generated passwords', () => {
    const strong = ['a'.repeat(32), 'b'.repeat(32)];
    expect(refusal(LOCAL['MIGRATION_DATABASE_URL']!, undefined, ['short'])).toBeNull();
    expect(refusal(at('postgres.abc'), 'abc', strong)).toBeNull();
    expect(refusal(at('postgres.abc'), 'abc', [])).toBeNull(); // passwords stay as they are
    const refused: [string, string | undefined, string[], RegExp][] = [
      [at('postgres.abc'), undefined, strong, /--project abc/],
      [at('postgres.abc'), 'staging', strong, /leads to abc/],
      [at('postgres.abc', ''), 'abc', strong, /sslmode/],
      [at('ak_api.abc'), 'abc', strong, /role postgres/],
      [at('postgres.abc', TLS, HOST.replace('5432', '6543')), 'abc', strong, /session pooler/],
      [at('postgres.abc'), 'abc', ['short', strong[1]!], /32 characters/],
      [at('postgres.abc'), 'abc', [strong[0]!, strong[0]!], /different/],
      ['postgres://me@db.example.com/x', undefined, strong, /--project db\.example\.com/],
    ];
    for (const [url, project, passwords, why] of refused)
      expect(refusal(url, project, passwords)).toMatch(why);
  });
  it('takes signing keys over https only', () => {
    const hosted = { ...LOCAL, AUTH_JWT_SECRET: '' };
    const jwks = (origin: string) => ({
      ...hosted,
      AUTH_JWKS_URL: `${origin}/auth/v1/.well-known/jwks.json`,
    });
    expect(() => loadApiConfig(jwks('https://p.supabase.co'))).not.toThrow();
    expect(() => loadApiConfig(jwks('http://p.supabase.co'))).toThrow(/AUTH_JWKS_URL: must start with https/);
  });
  it('has its sign-in settings checked', () => {
    const safe = { mailer_autoconfirm: false, disable_signup: true, external: { anonymous_users: false } };
    const mark = (change: object, hosted = true) => checkSignInSettings({ ...safe, ...change }, hosted).mark;
    expect(mark({})).toBe('ok');
    expect(mark({ mailer_autoconfirm: true })).toBe('fail');
    expect(mark({ external: { anonymous_users: true } })).toBe('fail');
    expect(mark({ disable_signup: false })).toBe('warn');
    expect(mark({ disable_signup: false }, false)).toBe('ok');
    expect(checkSignInSettings(null, true).mark).toBe('warn');
  });
});
