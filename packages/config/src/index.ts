import { z } from 'zod';

const secret = z.string().min(32, 'must be at least 32 characters');
const pgUrl = z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL');

/** Local development values are published in .env.example, so production refuses to start with them. */
function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const clean = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const result = schema.safeParse(clean);
  if (!result.success) {
    // Names and rules only: never the values.
    throw new Error(
      'Invalid configuration:\n' +
        result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n'),
    );
  }
  if (env['NODE_ENV'] === 'production') {
    const leaked = Object.entries(result.data as object).filter(
      ([, v]) => typeof v === 'string' && v.includes('local-dev-only'),
    );
    if (leaked.length)
      throw new Error(
        `Invalid configuration: ${leaked.map(([k]) => k).join(', ')} still has the local development value`,
      );
  }
  return result.data;
}

const storage = {
  FILE_STORAGE_DIR: z.string().default('.local-files'),
  SUPABASE_STORAGE_URL: z.url().optional(),
  SUPABASE_STORAGE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('documents'),
};

const api = z
  .object({
    DATABASE_URL: pgUrl,
    API_PORT: z.coerce.number().int().default(4000),
    AUTH_JWT_SECRET: secret.optional(),
    AUTH_JWKS_URL: z.url().optional(),
    AUTH_ISSUER: z.url(),
    SIGNING_SECRET: secret,
    TOOL_TICKET_SECRET: secret,
    APP_ORIGIN: z.url().transform((v) => new URL(v).origin),
    WORKSPACE_STORAGE_MB: z.coerce.number().int().min(1).default(1024),
    SUPPORT_ACCESS_ENABLED: z.stringbool().default(false),
    BILLING_WEBHOOK_SECRET: secret.optional(),
    ...storage,
  })
  .refine((v) => Boolean(v.AUTH_JWT_SECRET) !== Boolean(v.AUTH_JWKS_URL), {
    path: ['AUTH_JWT_SECRET'],
    message: 'set exactly one of AUTH_JWT_SECRET and AUTH_JWKS_URL',
  });
export type ApiConfig = z.output<typeof api>;
export const loadApiConfig = (env = process.env): ApiConfig => parse(api, env);

const worker = z.object({
  WORKER_DATABASE_URL: pgUrl,
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
  FILE_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  ...storage,
});
export type WorkerConfig = z.output<typeof worker>;
export const loadWorkerConfig = (env = process.env): WorkerConfig => parse(worker, env);
