/**
 * Proves that people and their data survive a move into a new Supabase project. It starts two throwaway projects from
 * Supabase's own images, with different signing secrets, fills one through the real API, runs `backup` and `restore`, and
 * then signs in on the other one. It touches no other database, and removes everything it made. Needs Docker.
 *
 *   npm run db:rehearse-restore                          the versions of accountskit-production
 *   npm run db:rehearse-restore -- <postgres> <auth>      other images
 *
 * It does not prove the gateway or the settings of a hosted project. Do one restore into a real, empty project as well.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { loadApiConfig } from '../packages/config/src/index.ts';
import { migrate, prepareRoles } from '../packages/database/src/index.ts';
import { backup } from './backup.ts';
import { copyDocuments, restoreDocuments, verifyDocuments } from './backup-documents.ts';
import type { DemoTarget } from './demo/guard.ts';
import { openPlatform } from './demo/platform.ts';
import { totp } from './demo/totp.ts';
import { restore } from './restore.ts';

// The versions of accountskit-production on 2026-12-26. Now: `select version()`, and <AUTH_URL>/health.
const POSTGRES = process.argv[2] ?? 'supabase/postgres:17.12.0.013';
const AUTH = process.argv[3] ?? 'supabase/gotrue:v2.200.0';
const id = `ak-rehearsal-${randomBytes(3).toString('hex')}`;
const secret = () => randomBytes(24).toString('hex');
const docker = (...a: string[]) =>
  execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

let failed = 0;
const said: string[] = [];
const say = (line: string) => (said.push(line), console.log(line));
function check(what: string, ok: boolean) {
  if (!ok) failed++;
  say(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
}
async function until(what: string, ready: () => Promise<unknown>) {
  for (let i = 0; i < 90; i++) {
    if (await ready().catch(() => false)) return;
    await sleep(1000);
  }
  throw new Error(`${what} did not start`);
}
const port = (name: string, inner: number) =>
  docker('port', name, String(inner)).split('\n')[0]!.split(':').pop()!;
const firstLine = async (address: string, sql: string) => {
  const db = new pg.Client({ connectionString: address });
  await db.connect();
  try {
    return (await db.query(sql)).rows[0] as Record<string, unknown>;
  } finally {
    await db.end();
  }
};

/** A Postgres and an Auth server, as in a hosted project. */
async function project(letter: string, folder: string) {
  const name = `${id}-${letter}`;
  const owner = secret();
  const jwt = secret();
  const passwords = { ak_api: secret(), ak_worker: secret() };
  docker(
    ...['run', '-d', '--name', name, '--network', id, '-e', `POSTGRES_PASSWORD=${owner}`],
    ...['-p', '127.0.0.1::5432', POSTGRES],
  );
  const at = (role: string, password: string) =>
    `postgres://${role}:${password}@127.0.0.1:${port(name, 5432)}/postgres`;
  await until('Postgres', async () => {
    if (docker('inspect', '-f', '{{.State.Health.Status}}', name) !== 'healthy') return false;
    return firstLine(at('postgres', owner), 'select 1');
  });
  await firstLine(at('supabase_admin', owner), `alter role supabase_auth_admin login password '${owner}'`);
  const env = {
    GOTRUE_API_HOST: '0.0.0.0',
    GOTRUE_API_PORT: '9999',
    API_EXTERNAL_URL: `http://${name}.test`,
    GOTRUE_SITE_URL: 'http://localhost:3001',
    GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin:${owner}@${name}:5432/postgres?search_path=auth`,
    GOTRUE_JWT_SECRET: jwt,
    GOTRUE_JWT_ISSUER: `http://${name}.test`,
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_MAILER_AUTOCONFIRM: 'true',
    GOTRUE_MFA_TOTP_ENROLL_ENABLED: 'true',
    GOTRUE_MFA_TOTP_VERIFY_ENABLED: 'true',
  };
  docker(
    ...['run', '-d', '--name', `${name}-auth`, '--network', id, '-p', '127.0.0.1::9999'],
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    AUTH,
  );
  const authUrl = `http://127.0.0.1:${port(`${name}-auth`, 9999)}`;
  await until('Supabase Auth', async () => (await fetch(`${authUrl}/health`)).ok);
  const auth = async (path: string, body: unknown, token?: string) => {
    const res = await fetch(authUrl + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- GoTrue's JSON
    return { status: res.status, body: (await res.json()) as any };
  };
  const config = () =>
    loadApiConfig({
      DATABASE_URL: at('ak_api', passwords.ak_api),
      AUTH_JWT_SECRET: jwt,
      AUTH_ISSUER: `http://${name}.test`,
      SIGNING_SECRET: secret(),
      TOOL_TICKET_SECRET: secret(),
      APP_ORIGIN: 'http://app.test',
      FILE_STORAGE_DIR: join(folder, `store-${letter}`),
    });
  return {
    address: at('postgres', owner),
    passwords,
    auth,
    signIn: (email: string, password: string) => auth('/token?grant_type=password', { email, password }),
    api: () => openPlatform({ config: config() } as DemoTarget),
    secrets: [owner, jwt, ...Object.values(passwords)],
  };
}
type Project = Awaited<ReturnType<typeof project>>;
interface Me {
  user: { id: string; email: string };
  workspaces: { id: string; name: string; role: string; companies: { name: string }[] }[];
}
const access = (me: Me) =>
  JSON.stringify([
    me.user.id,
    me.user.email,
    me.workspaces.map((w) => [w.id, w.name, w.role, w.companies.map((c) => c.name).sort()]),
  ]);

async function code(p: Project, token: string, factor: string, key: string) {
  const challenge = await p.auth(`/factors/${factor}/challenge`, {}, token);
  return p.auth(`/factors/${factor}/verify`, { challenge_id: challenge.body.id, code: totp(key) }, token);
}
const refused = (work: Promise<unknown>) =>
  work.then(
    () => '',
    (e: Error) => e.message,
  );

async function rehearse(folder: string) {
  const [old, fresh] = await Promise.all([project('old', folder), project('new', folder)]);
  say(`Two projects are running (${POSTGRES}, ${AUTH})\n`);
  await migrate(old.address);
  const db = new pg.Client({ connectionString: old.address });
  await db.connect();
  await prepareRoles(db, old.passwords);
  await db.end();

  // ---- the old project: three people, two workspaces, one member who sees one company, one with two-step codes
  const people = ['owner', 'accountant', 'stranger'].map((n) => ({
    email: `${n}@example.com`,
    password: secret(),
    token: '',
    refresh: '',
    access: '',
  }));
  const [owner, accountant, stranger] = people as [
    (typeof people)[0],
    (typeof people)[0],
    (typeof people)[0],
  ];
  const api = old.api();
  for (const p of people) {
    const r = await old.auth('/signup', { email: p.email, password: p.password });
    p.token = r.body.access_token;
    p.refresh = r.body.refresh_token;
    await api.call(p.token, 'GET', '/me');
  }
  const company = { countryCode: 'IN', currency: 'INR', timezone: 'Asia/Kolkata', fyStartMonth: 4 };
  const made = (p: typeof owner, path: string, body: unknown) =>
    api.call<{ id: string; url: string }>(p.token, 'POST', path, body);
  const ws = (await made(owner, '/workspaces', { name: 'First books' })).id;
  const one = (await made(owner, `/workspaces/${ws}/companies`, { ...company, name: 'Visible' })).id;
  await made(owner, `/workspaces/${ws}/companies`, { ...company, name: 'Hidden' });
  const other = (await made(stranger, '/workspaces', { name: 'Other books' })).id;
  await made(stranger, `/workspaces/${other}/companies`, { ...company, name: 'Elsewhere' });
  const invitation = await made(owner, `/workspaces/${ws}/invitations`, {
    email: accountant.email,
    role: 'accountant',
    companyIds: [one],
  });
  await made(accountant, '/invitations/accept', { token: invitation.url.split('#')[1] });
  const words = `Statement of ${ws}`; // made up
  const form = new FormData();
  form.set('file', new File([words], 'statement.txt', { type: 'text/plain' }));
  const upload = await api.call<{ id: string }>(owner.token, 'POST', `/workspaces/${ws}/files`, form);
  const factor = (await old.auth('/factors', { factor_type: 'totp', friendly_name: 'phone' }, owner.token))
    .body;
  const strong = await code(old, owner.token, factor.id, factor.totp.secret);
  owner.token = strong.body.access_token;
  owner.refresh = strong.body.refresh_token;
  await api.call(owner.token, 'PUT', '/me/two-step', { enabled: true });
  for (const p of people) p.access = access(await api.call<Me>(p.token, 'GET', '/me'));
  const hashes = await firstLine(old.address, `select array_agg(encrypted_password) as list from auth.users`);

  // ---- backup and restore, with the same functions as the commands
  const passphrase = secret();
  const saved = (await backup(old.address, say, folder, passphrase))!;
  const copies = join(folder, 'documents');
  const copied = await copyDocuments(old.address, api.storage, copies, passphrase);
  const again = await copyDocuments(old.address, api.storage, copies, passphrase);
  check('the document is copied once', copied.fresh === 1 && again.fresh === 0 && again.known === 1);
  await api.close();
  check('every file of the backup is encrypted', sealed([saved, copies], [words, owner.email]));
  check('the copy of the document can be opened', verifyDocuments(copies, passphrase) === 1);
  const locked = await refused(restore(fresh.address, saved, undefined, fresh.passwords, say, secret()));
  check('a wrong passphrase is refused', /passphrase is wrong/.test(locked));
  const first = await refused(
    restore(fresh.address, saved, undefined, { ak_api: fresh.passwords.ak_api }, say, passphrase),
  );
  check('a restore without both role passwords is refused', /must be set/.test(first));
  const list = join(saved, 'manifest.json');
  const manifest = readFileSync(list, 'utf8');
  writeFileSync(list, manifest.replace(/("authVersion": ")\d/, '$19'));
  const older = await refused(restore(fresh.address, saved, undefined, fresh.passwords, say, passphrase));
  check('a project with an older Supabase Auth is refused', /Auth is older/.test(older));
  writeFileSync(list, manifest);
  await restore(fresh.address, saved, undefined, fresh.passwords, say, passphrase);
  say('');

  // ---- the new project
  const next = fresh.api();
  const put = await restoreDocuments(fresh.address, next.storage, copies, passphrase);
  const twice = await restoreDocuments(fresh.address, next.storage, copies, passphrase);
  check('the document is in the new storage, also after a second run', put.done === 1 && twice.done === 1);
  for (const p of people) {
    const label = p.email.split('@')[0]!;
    const r = await fresh.signIn(p.email, p.password);
    check(`${label} signs in with the old password`, r.status === 200);
    let token = r.body.access_token as string;
    if (p === owner) {
      const half = await refused(next.call(token, 'GET', `/workspaces/${ws}/members`));
      check('owner: the password alone is not enough', /: 40[13] /.test(half));
      const full = await code(fresh, token, factor.id, factor.totp.secret);
      check('owner: the old authenticator still works', full.status === 200);
      token = full.body.access_token;
      const link = await next.call<{ path: string }>(
        token,
        'POST',
        `/workspaces/${ws}/files/${upload.id}/download`,
      );
      check('owner opens the old document', (await next.text(token, link.path)) === words);
    }
    const me = access(await next.call<Me>(token, 'GET', '/me'));
    check(`${label} has the same user id, workspaces, role and companies`, me === p.access);
    if (p === stranger)
      check(
        'stranger cannot open the workspace of somebody else',
        /: 40[34] /.test(await refused(next.call(token, 'GET', `/workspaces/${ws}/members`))),
      );
    check(
      `${label}: a session of the old project does not work here`,
      /: 401 /.test(await refused(next.call(p.token, 'GET', '/me'))) &&
        (await fresh.auth('/token?grant_type=refresh_token', { refresh_token: p.refresh })).status === 400,
    );
  }
  check(
    'accountant sees one of two companies',
    /"Visible"/.test(accountant.access) && !/Hidden/.test(accountant.access),
  );
  check('a wrong password is refused', (await fresh.signIn(owner.email, 'not-the-password')).status === 400);
  const more = await fresh.auth('/signup', { email: 'later@example.com', password: secret() });
  check('new people can still sign up', more.status === 200);
  await addMore(next, more.body.access_token);
  await next.close();

  const verify = new pg.Client({ connectionString: fresh.address });
  await verify.connect();
  const lines = (await verify.query(readFileSync('docs/production/verify-database.sql', 'utf8'))).rows as {
    what: string;
    ok: boolean;
  }[];
  await verify.end();
  const bad = lines.filter((l) => !l.ok && !l.what.startsWith('customer tables with rows'));
  check(
    `verify-database.sql finds all rules in place${bad.map((l) => `; not: ${l.what}`).join('')}`,
    lines.length > 15 && !bad.length,
  );

  // ---- what must not work
  check(
    'a second restore over existing data is refused',
    /already holds/.test(
      await refused(restore(fresh.address, saved, undefined, fresh.passwords, () => {}, passphrase)),
    ),
  );
  appendFileSync(join(saved, 'ak.dump.enc'), 'x');
  check(
    'a damaged file is refused',
    /ak\.dump\.enc: .*damaged/.test(
      await refused(restore(fresh.address, saved, undefined, fresh.passwords, () => {}, passphrase)),
    ),
  );
  const output = said.join('\n') + readFileSync(join(saved, 'manifest.json'), 'utf8');
  const hidden = [
    ...(hashes['list'] as string[]),
    ...people.flatMap((p) => [p.password, p.token, p.refresh, p.email]),
    ...[factor.totp.secret, ...old.secrets, ...fresh.secrets],
  ];
  check('no password, hash, token or address in the output', !hidden.some((h) => output.includes(h)));
}
/** Whether no file below these folders shows any of the words. The manifest is open and holds none. */
function sealed(folders: string[], words: string[]) {
  const files = folders.flatMap((f) =>
    readdirSync(f, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()),
  );
  const open = files.filter((f) => {
    const content = readFileSync(join(f.parentPath, f.name));
    return words.some((w) => content.includes(w)) || (f.name !== 'manifest.json' && !f.name.endsWith('.enc'));
  });
  return files.length > 4 && !open.length;
}
/** The restored database also accepts new data: ids and counters continue. */
async function addMore(api: ReturnType<Project['api']>, token: string) {
  await api.call(token, 'GET', '/me');
  const { id: ws } = await api.call<{ id: string }>(token, 'POST', '/workspaces', { name: 'New books' });
  check('new people can make a workspace', !!ws);
}

const folder = mkdtempSync('.local-files/rehearsal-');
docker('network', 'create', id);
try {
  await rehearse(folder);
} catch (e) {
  failed++;
  // A failed docker command would quote its arguments, and with them the passwords.
  console.error(
    `STOPPED: ${(e as { spawnargs?: unknown }).spawnargs ? 'a docker command failed' : (e as Error).message}`,
  );
} finally {
  const names = docker('ps', '-aq', '--filter', `name=${id}`).split('\n').filter(Boolean);
  if (names.length) docker('rm', '-f', '-v', ...names);
  docker('network', 'rm', id);
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} FAILED` : '\nRestore rehearsal passed.');
process.exitCode = failed ? 1 : 0;
