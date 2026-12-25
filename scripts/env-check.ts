/**
 * Checks the environment of every program, and whether the services behind it answer. It prints names and results only,
 * never a value.
 *
 *   npm run env:check                            .env
 *   npm run env:check -- --file .env.staging     another file
 *   npm run env:check -- --offline               settings only, no connections
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import pg from 'pg';
import {
  ENV_VARIABLES,
  isLocal,
  loadAdminAppConfig,
  loadApiConfig,
  loadCustomerAppConfig,
  loadWebsiteConfig,
  loadWorkerConfig,
} from '../packages/config/src/index.ts';
import { storageKeyHeaders } from '../packages/files/src/index.ts';

type Env = NodeJS.ProcessEnv;
type Mark = 'ok' | 'off' | 'warn' | 'fail';
export interface Line {
  mark: Mark;
  name: string;
  text: string;
}
const line = (mark: Mark, name: string, text: string): Line => ({ mark, name, text });
const LOCAL_MAIL = 'http://127.0.0.1:18025';

// ---------------------------------------------------------------- settings
const PROGRAMS: [string, (env: Env) => unknown][] = [
  ['API', loadApiConfig],
  ['Worker', loadWorkerConfig],
  ['Customer app', loadCustomerAppConfig],
  ['Admin app', loadAdminAppConfig],
  ['Website', loadWebsiteConfig],
];
/** One result for each program, with everything it lacks. */
export function checkPrograms(env: Env): Line[] {
  return PROGRAMS.map(([name, load]) => {
    try {
      load(env);
      return line('ok', name, 'has every setting it needs');
    } catch (e) {
      return line('fail', name, (e as Error).message.split('\n').slice(1).join('\n'));
    }
  });
}

/** Whether a group of settings is there. */
const group = (env: Env, names: string[]) => {
  const missing = names.filter((n) => !env[n]);
  return { all: !missing.length, none: missing.length === names.length, missing: missing.join(', ') };
};

export function checkServices(env: Env): Line[] {
  const hosted = !isLocal(env['AUTH_URL'] ?? '');
  const db = group(env, ['DATABASE_URL', 'WORKER_DATABASE_URL']);
  const auth = group(env, ['AUTH_URL', 'AUTH_ISSUER', hosted ? 'AUTH_JWKS_URL' : 'AUTH_JWT_SECRET']);
  const security = group(env, ['SIGNING_SECRET', 'TOOL_TICKET_SECRET', 'APP_ORIGIN', 'TOOL_ORIGIN']);
  const cloudinary = group(env, ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);
  const supabase = [db.missing, auth.missing].filter(Boolean).join(', ');
  const shared =
    env['SIGNING_SECRET'] && env['SIGNING_SECRET'] === env['TOOL_TICKET_SECRET']
      ? 'SIGNING_SECRET and TOOL_TICKET_SECRET must be two different values'
      : '';
  return [
    supabase
      ? line('fail', 'Supabase', `missing: ${supabase}`)
      : line('ok', 'Supabase', `configured (${hosted ? 'hosted project' : 'local containers'})`),
    security.missing || shared
      ? line(
          'fail',
          'Security',
          [security.missing && `missing: ${security.missing}`, shared].filter(Boolean).join('; '),
        )
      : line('ok', 'Security', 'configured'),
    hosted
      ? line('warn', 'Email', 'is set up in the Supabase dashboard, which this check cannot see')
      : line('ok', 'Email', `local mailbox at ${LOCAL_MAIL}; nothing leaves this computer`),
    cloudinary.all
      ? line('ok', 'Cloudinary', 'configured, but no program uses it yet')
      : cloudinary.none
        ? line('off', 'Cloudinary', 'optional, not set')
        : line('warn', 'Cloudinary', `incomplete, missing: ${cloudinary.missing}`),
    env['RESEND_API_KEY']
      ? line(
          'warn',
          'Resend',
          'no program reads RESEND_API_KEY. Paste the key in the Supabase dashboard instead',
        )
      : line('off', 'Resend', 'optional, not set'),
    env['BILLING_WEBHOOK_SECRET']
      ? line('ok', 'Billing webhook', 'on')
      : line('off', 'Billing webhook', 'optional, off'),
  ];
}

/** Next.js copies every NEXT_PUBLIC_ value into pages. Nothing else may be found in the files that browsers download. */
export function checkBrowserSafety(env: Env, root = '.'): Line[] {
  const secrets = ENV_VARIABLES.filter((v) => v.secret && (env[v.name]?.length ?? 0) >= 8).map((v) => v.name);
  const problems = Object.entries(env)
    .filter(
      ([k, v]) =>
        k.startsWith('NEXT_PUBLIC_') &&
        (/SECRET|PASSWORD|TOKEN|PRIVATE|DATABASE/.test(k) || secrets.some((s) => v && env[s] === v)),
    )
    .map(([k]) => `${k} is public and must not hold a secret`);
  let built = 0;
  for (const app of ['website', 'app', 'admin']) {
    const dir = join(root, 'apps', app, '.next', 'static');
    if (!existsSync(dir)) continue;
    built++;
    for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(js|css|json|map|html)$/.test(file)) continue;
      const text = readFileSync(join(dir, file), 'utf8');
      for (const s of secrets) if (text.includes(env[s]!)) problems.push(`the ${app} bundle contains ${s}`);
    }
  }
  return [
    problems.length
      ? line('fail', 'Browser bundles', [...new Set(problems)].join('; '))
      : line('ok', 'Browser bundles', built ? `no secret in ${built} built site(s)` : 'nothing is built yet'),
  ];
}

// ---------------------------------------------------------------- connections
/** A short reason. The message of an error can quote an address with its password, so it is not shown. */
const reason = (e: unknown) => {
  const { code, name } = e as { code?: string; name?: string };
  const cause = (e as { cause?: { code?: string } }).cause?.code;
  if (code === '28P01') return 'the password is wrong';
  return code ?? cause ?? name ?? 'unknown error';
};
const LOCAL_HINT = 'Start it with: npm run stack:up';

async function database(name: string, url: string | undefined, role: string): Promise<Line> {
  if (!url) return line('off', name, 'not configured');
  let db: pg.Client | undefined;
  try {
    db = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8_000 });
    await db.connect();
    const r = (
      await db.query(
        `select current_user as who, rolsuper or rolbypassrls as unsafe, to_regclass('ak.profiles') is not null as ready
         from pg_roles where rolname = current_user`,
      )
    ).rows[0] as { who: string; unsafe: boolean; ready: boolean };
    if (r.unsafe)
      return line('fail', name, `reachable, but its role skips row-level security. Use the role ${role}`);
    if (!r.ready) return line('fail', name, 'reachable, but empty. Run: npm run db:migrate');
    return line('ok', name, `reachable as ${r.who}, row-level security applies`);
  } catch (e) {
    const local = isLocal(url.replace(/^postgres(ql)?:/, 'http:'));
    return line(
      'fail',
      name,
      `unreachable: ${reason(e)}.${local ? ` ${LOCAL_HINT}, then npm run db:migrate` : ''}`,
    );
  } finally {
    await db?.end().catch(() => {});
  }
}

const get = (url: string, headers: Record<string, string> = {}) =>
  fetch(url, { headers, signal: AbortSignal.timeout(8_000) });

async function signInServer(env: Env): Promise<Line> {
  const name = 'Sign-in server';
  const url = env['AUTH_URL']?.replace(/\/$/, '');
  if (!url) return line('off', name, 'not configured');
  try {
    const key = env['AUTH_PUBLISHABLE_KEY'];
    const res = await get(`${url}/health`, key ? { apikey: key } : {});
    if (!res.ok)
      return line('fail', name, `answers with ${res.status}. Check AUTH_URL and AUTH_PUBLISHABLE_KEY`);
    if (env['AUTH_JWKS_URL']) {
      const jwks = await get(env['AUTH_JWKS_URL']);
      const { keys } = (jwks.ok ? await jwks.json() : {}) as { keys?: unknown[] };
      if (!keys?.length)
        return line(
          'fail',
          name,
          'has no signing keys. In Supabase: Settings, JWT Keys, move to signing keys',
        );
    }
    return line('ok', name, 'reachable');
  } catch (e) {
    return line('fail', name, `unreachable: ${reason(e)}.${isLocal(url) ? ` ${LOCAL_HINT}` : ''}`);
  }
}

export async function checkStorage(env: Env, fetcher = get): Promise<Line> {
  const name = 'Document storage';
  const { SUPABASE_STORAGE_URL: url, SUPABASE_STORAGE_KEY: key } = env;
  const bucket = env['SUPABASE_STORAGE_BUCKET'] || 'documents';
  if (!url || !key)
    return isLocal(env['APP_ORIGIN'] ?? '')
      ? line('ok', name, 'a private folder on this computer')
      : line('warn', name, 'uses the local disk. A hosted API and worker need the Supabase bucket');
  try {
    const res = await fetcher(`${url.replace(/\/$/, '')}/bucket/${bucket}`, storageKeyHeaders(key));
    if (!res.ok)
      return line('fail', name, `the bucket cannot be read (${res.status}). Check its name and the key`);
    const { public: open } = (await res.json()) as { public?: boolean };
    return open === false
      ? line('ok', name, 'reachable, and the bucket is private')
      : line('fail', name, 'THE BUCKET IS PUBLIC. Make it private before anyone uploads a document');
  } catch (e) {
    return line('fail', name, `unreachable: ${reason(e)}`);
  }
}

/** The month's use in credits. 1 credit is 1 GB stored, 1 GB delivered or 1,000 transformations. */
export function cloudinaryCredits(u: Record<string, { usage?: number; limit?: number } | undefined>) {
  const n = (k: string) => u[k]?.usage ?? 0;
  const used =
    u['credits']?.usage ?? (n('storage') + n('bandwidth')) / 1024 ** 3 + n('transformations') / 1000;
  return { used, limit: u['credits']?.limit ?? 25 };
}
export async function checkCloudinary(env: Env, fetcher = get): Promise<Line | null> {
  const [cloud, key, secret] = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'].map(
    (k) => env[k],
  );
  if (!cloud || !key || !secret) return null;
  const name = 'Cloudinary use';
  try {
    const res = await fetcher(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/usage`, {
      authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`,
    });
    if (!res.ok) return line('warn', name, `Cloudinary refused the credentials (${res.status})`);
    const { used, limit } = cloudinaryCredits((await res.json()) as Parameters<typeof cloudinaryCredits>[0]);
    const text = `${used.toFixed(1)} of ${limit} credits in the last 30 days`;
    return used >= limit * 0.7
      ? line('warn', name, `${text}. Stop uploading and delete what is not needed`)
      : line('ok', name, text);
  } catch (e) {
    return line('warn', name, `unreachable: ${reason(e)}`);
  }
}

async function mailbox(env: Env): Promise<Line | null> {
  if (!isLocal(env['AUTH_URL'] ?? '')) return null;
  const ok = await get(LOCAL_MAIL).then(
    (r) => r.ok,
    () => false,
  );
  return ok
    ? line('ok', 'Local mailbox', `reachable at ${LOCAL_MAIL}`)
    : line('fail', 'Local mailbox', `unreachable. ${LOCAL_HINT}`);
}

// ---------------------------------------------------------------- report
const WORD: Record<Mark, string> = { ok: 'OK', off: '-', warn: 'WARNING', fail: 'PROBLEM' };
function print(title: string, lines: Line[]) {
  console.log(`\n${title}`);
  for (const l of lines) {
    const [first, ...rest] = l.text.trim().split('\n');
    console.log(`  ${WORD[l.mark].padEnd(8)} ${l.name.padEnd(17)} ${first}`);
    for (const r of rest) console.log(' '.repeat(28) + r.trim());
  }
}

async function main() {
  const { values } = parseArgs({
    options: { file: { type: 'string' }, offline: { type: 'boolean', default: false } },
  });
  const file = values.file ?? '.env';
  if (values.file && !existsSync(file)) throw new Error(`There is no file ${file}.`);
  // Variables of the process win over the file, as they do when the programs start.
  const env: Env = {
    ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}),
    ...process.env,
  };
  console.log(`Environment check of ${existsSync(file) ? file : 'the process (there is no .env file)'}`);
  const settings = [...checkPrograms(env), ...checkServices(env), ...checkBrowserSafety(env)];
  print('Programs', settings.slice(0, PROGRAMS.length));
  print('Services', settings.slice(PROGRAMS.length));
  const answers = values.offline
    ? []
    : (
        await Promise.all([
          database('API database', env['DATABASE_URL'], 'ak_api'),
          database('Worker database', env['WORKER_DATABASE_URL'], 'ak_worker'),
          signInServer(env),
          checkStorage(env),
          mailbox(env),
          checkCloudinary(env),
        ])
      ).filter((l) => l !== null);
  if (answers.length) print('Connections', answers);
  const problems = [...settings, ...answers].filter((l) => l.mark === 'fail').length;
  console.log(
    problems
      ? `\n${problems} problem(s). What each setting is for: docs/ENVIRONMENT-SETUP.md`
      : '\nNo problems.',
  );
  process.exitCode = problems ? 1 : 0;
}
if (import.meta.main) await main();
