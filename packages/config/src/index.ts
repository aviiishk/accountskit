import { z } from 'zod';
export { ENV_VARIABLES, type EnvUser, type EnvVariable } from './catalog.ts';

const secret = z.string().min(32, 'must be at least 32 characters');
const pgUrl = z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL');

/** The project and role of a hosted Supabase database address, direct or through the pooler. Null for other servers. */
export function hostedDatabase(
  url: string,
): { project: string; role: string; params: URLSearchParams } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const [role = '', project = ''] = decodeURIComponent(u.username).split('.');
  const direct = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(u.hostname)?.[1];
  if (direct) return { project: direct, role, params: u.searchParams };
  return u.hostname.endsWith('.pooler.supabase.com') ? { project, role, params: u.searchParams } : null;
}
/**
 * What is wrong with a hosted address. Without sslmode the driver connects unencrypted and says nothing. As "postgres"
 * a program would skip row-level security.
 */
export function databaseProblem(url: string, role: string): string | null {
  const db = hostedDatabase(url);
  if (!db) return null;
  if (db.role !== role) return `must use the role ${role} on a hosted Supabase database`;
  // The driver takes the last value of a repeated parameter, so each may appear only once.
  const only = (name: string) => (db.params.getAll(name).length === 1 ? db.params.get(name) : null);
  if (only('sslmode') !== 'verify-full' || !only('sslrootcert') || db.params.has('ssl'))
    return 'must end with ?sslmode=verify-full&sslrootcert=<certificate file> on a hosted Supabase database';
  return null;
}
const pgUrlFor = (role: string) =>
  pgUrl.superRefine((url, ctx) => {
    const message = databaseProblem(url, role);
    if (message) ctx.addIssue({ code: 'custom', message });
  });

/** Whether an address leads back to this computer. */
export const isLocal = (url: string) => {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};

/** Local development values are published in .env.example, so production refuses to start with them. */
function parse<T extends z.ZodType>(
  program: string,
  schema: T,
  env: NodeJS.ProcessEnv,
  hosted = env['NODE_ENV'] === 'production',
): z.output<T> {
  const clean = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const result = schema.safeParse(clean);
  if (!result.success) {
    // Names and rules only: never the values.
    throw new Error(
      `Invalid configuration of the ${program}:\n` +
        result.error.issues
          .map((i) => {
            const name = i.path.join('.');
            return `  ${name}: ${clean[name] === undefined && i.code === 'invalid_type' ? 'is missing' : i.message}`;
          })
          .join('\n'),
    );
  }
  if (hosted) {
    const leaked = Object.entries(result.data as object).filter(
      ([, v]) => typeof v === 'string' && v.includes('local-dev-only'),
    );
    if (leaked.length)
      throw new Error(
        `Invalid configuration of the ${program}:\n` +
          leaked.map(([k]) => `  ${k}: still has the local development value`).join('\n'),
      );
  }
  return result.data;
}

/** These addresses contain their own password. */
const outside = z
  .url()
  .refine((u) => u.startsWith('https://') || isLocal(u), 'must start with https://')
  .optional();
const storage = {
  FILE_STORAGE_DIR: z.string().default('.local-files'),
  SUPABASE_STORAGE_URL: z.url().optional(),
  SUPABASE_STORAGE_KEY: z
    .string()
    .refine((k) => !k.startsWith('sb_publishable_'), 'needs the secret key, not the publishable one')
    .optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('documents'),
};
/** With only one of the two, documents would quietly go to the local disk instead of the bucket. */
const wholeStorage = (c: { SUPABASE_STORAGE_URL?: unknown; SUPABASE_STORAGE_KEY?: unknown }) =>
  Boolean(c.SUPABASE_STORAGE_URL) === Boolean(c.SUPABASE_STORAGE_KEY);
const WHOLE_STORAGE = {
  path: ['SUPABASE_STORAGE_KEY'],
  message: 'set both SUPABASE_STORAGE_URL and SUPABASE_STORAGE_KEY, or neither',
};

const api = z
  .object({
    DATABASE_URL: pgUrlFor('ak_api'),
    API_PORT: z.coerce.number().int().default(4000),
    AUTH_JWT_SECRET: secret.optional(),
    // Whoever can change this answer on its way can sign tokens.
    AUTH_JWKS_URL: z
      .url()
      .refine((u) => u.startsWith('https://') || isLocal(u), 'must start with https://')
      .optional(),
    AUTH_ISSUER: z.url(),
    SIGNING_SECRET: secret,
    TOOL_TICKET_SECRET: secret,
    APP_ORIGIN: z.url().transform((v) => new URL(v).origin),
    WORKSPACE_STORAGE_MB: z.coerce.number().int().min(1).default(1024),
    SUPPORT_ACCESS_ENABLED: z.stringbool().default(false),
    BILLING_WEBHOOK_SECRET: secret.optional(),
    SMTP_URL: z
      .string()
      .regex(/^smtps?:\/\//, 'must start with smtp:// or smtps://')
      .optional(),
    EMAIL_FROM: z.string().min(3).optional(),
    EMAIL_REPLY_TO: z.email().optional(),
    ALERT_WEBHOOK_URL: outside,
    ...storage,
  })
  .refine((v) => Boolean(v.AUTH_JWT_SECRET) !== Boolean(v.AUTH_JWKS_URL), {
    path: ['AUTH_JWT_SECRET'],
    message: 'set exactly one of AUTH_JWT_SECRET and AUTH_JWKS_URL',
  })
  .refine((v) => !v.SMTP_URL || v.EMAIL_FROM, { path: ['EMAIL_FROM'], message: 'is needed with SMTP_URL' })
  .refine(wholeStorage, WHOLE_STORAGE);
export type ApiConfig = z.output<typeof api>;
export const loadApiConfig = (env = process.env): ApiConfig => parse('API', api, env);

const worker = z
  .object({
    WORKER_DATABASE_URL: pgUrlFor('ak_worker'),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
    FILE_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
    ALERT_WEBHOOK_URL: outside,
    WORKER_HEARTBEAT_URL: outside,
    ...storage,
  })
  .refine(wholeStorage, WHOLE_STORAGE);
export type WorkerConfig = z.output<typeof worker>;
export const loadWorkerConfig = (env = process.env): WorkerConfig => parse('worker', worker, env);

/** Supabase's secret keys, new and old, open everything. The web apps get the publishable one. */
const isSecretKey = (key: string) => {
  if (key.startsWith('sb_secret_')) return true;
  try {
    return JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role === 'service_role';
  } catch {
    return false;
  }
};
const signIn = {
  API_URL: z.url(),
  AUTH_URL: z.url(),
  AUTH_PUBLISHABLE_KEY: z
    .string()
    .refine((k) => !isSecretKey(k), 'is a secret key. Use the publishable one here')
    .optional(),
};
const keyForHosted = (c: { AUTH_URL: string; AUTH_PUBLISHABLE_KEY?: string | undefined }) =>
  Boolean(c.AUTH_PUBLISHABLE_KEY) || !new URL(c.AUTH_URL).hostname.endsWith('.supabase.co');
const KEY_FOR_HOSTED = {
  path: ['AUTH_PUBLISHABLE_KEY'],
  message: 'is needed when AUTH_URL is a hosted Supabase project',
};

const customerApp = z
  .object({ ...signIn, APP_ORIGIN: z.url(), TOOL_ORIGIN: z.url(), TOOL_TICKET_SECRET: secret })
  .refine(keyForHosted, KEY_FOR_HOSTED)
  .refine((c) => new URL(c.APP_ORIGIN).origin !== new URL(c.TOOL_ORIGIN).origin, {
    path: ['TOOL_ORIGIN'],
    message: 'must differ from APP_ORIGIN, or tools could use the session of the person',
  });
/**
 * `next start` always sets NODE_ENV=production, also on a developer's computer. So the address decides here whether the
 * published local values are acceptable.
 */
export const loadCustomerAppConfig = (env = process.env) =>
  parse('customer app', customerApp, env, !isLocal(env['APP_ORIGIN'] ?? ''));

const adminApp = z.object(signIn).refine(keyForHosted, KEY_FOR_HOSTED);
export const loadAdminAppConfig = (env = process.env) => parse('admin app', adminApp, env);

const website = z.object({
  NEXT_PUBLIC_SITE_URL: z.url(),
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_CONTACT_EMAIL: z.email().optional(),
});
export const loadWebsiteConfig = (env = process.env) => parse('website', website, env);

/** Next.js would log the error and then answer every page with 500. A server that cannot work should not run. */
export function loadOrExit(load: () => unknown): void {
  try {
    load();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
