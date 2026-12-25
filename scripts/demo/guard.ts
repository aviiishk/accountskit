import { isLocal, loadApiConfig, type ApiConfig } from '../../packages/config/src/index.ts';

export interface DemoTarget {
  /** The schema owner's address of the one database that demo commands may touch. */
  ownerUrl: string;
  authUrl: string;
  jwtSecret: string;
  config: ApiConfig;
}

/**
 * Demo accounts exist on a developer's computer only. Every condition must hold, so that one wrong line in .env cannot
 * point these commands at staging or production. An SSH tunnel also looks like "this computer": that is why the sign-in
 * server must use the secret that .env.example publishes, which no hosted project does.
 */
export function demoTarget(env: NodeJS.ProcessEnv = process.env): DemoTarget {
  const refuse = (why: string): never => {
    throw new Error(`Demo commands work on a local development database only: ${why}.`);
  };
  if (env['NODE_ENV'] === 'production') refuse('NODE_ENV is production');
  const config = loadApiConfig(env);
  const ownerUrl = env['MIGRATION_DATABASE_URL'] || refuse('MIGRATION_DATABASE_URL is not set');
  const authUrl = env['AUTH_URL'] || refuse('AUTH_URL is not set');
  const place = (url: string) => {
    const u = new URL(url);
    return `${u.hostname}:${u.port || 5432}${u.pathname}`;
  };
  for (const [name, url] of [
    ['MIGRATION_DATABASE_URL', ownerUrl.replace(/^postgres(ql)?:/, 'http:')],
    ['DATABASE_URL', config.DATABASE_URL.replace(/^postgres(ql)?:/, 'http:')],
    ['AUTH_URL', authUrl],
    ['AUTH_ISSUER', config.AUTH_ISSUER],
    ['APP_ORIGIN', config.APP_ORIGIN],
  ] as const)
    if (!isLocal(url)) refuse(`${name} is not on this computer`);
  if (config.SUPABASE_STORAGE_URL) refuse('SUPABASE_STORAGE_URL points to hosted storage');
  if (!config.AUTH_JWT_SECRET?.startsWith('local-dev-only'))
    refuse('AUTH_JWT_SECRET is not the published local one');
  if (place(ownerUrl) !== place(config.DATABASE_URL))
    refuse('MIGRATION_DATABASE_URL and DATABASE_URL are different databases');
  if (env['DEMO_DATABASE'] !== place(ownerUrl))
    refuse(`set DEMO_DATABASE=${place(ownerUrl)} in .env to allow it for this database`);
  return { ownerUrl, authUrl: authUrl.replace(/\/$/, ''), jwtSecret: config.AUTH_JWT_SECRET!, config };
}
