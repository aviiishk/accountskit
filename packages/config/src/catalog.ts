/**
 * Every environment variable of this repository, in one place. `npm run env:check` reads it, and a test compares it with
 * the code, the .env examples and docs/ENVIRONMENT-SETUP.md.
 */
export type EnvUser = 'commands' | 'api' | 'worker' | 'app' | 'admin' | 'website' | 'proxy';
export interface EnvVariable {
  name: string;
  /** Which programs read it. Empty: nothing reads it yet, except the check. */
  usedBy: EnvUser[];
  /** Must never reach a browser, a log or Git. */
  secret: boolean;
}
const v = (name: string, usedBy: EnvUser[], secret = false): EnvVariable => ({ name, usedBy, secret });
const SECRET = true;

export const ENV_VARIABLES: EnvVariable[] = [
  // Addresses
  v('NEXT_PUBLIC_SITE_URL', ['website']),
  v('NEXT_PUBLIC_APP_URL', ['website']),
  v('NEXT_PUBLIC_CONTACT_EMAIL', ['website']),
  v('APP_ORIGIN', ['api', 'app']),
  v('TOOL_ORIGIN', ['app']),
  v('API_URL', ['app', 'admin']),
  v('API_PORT', ['api']),
  v('ADMIN_ORIGIN', ['proxy']),
  v('API_ORIGIN', ['proxy']),
  // Database
  v('MIGRATION_DATABASE_URL', ['commands'], SECRET),
  v('AK_API_DB_PASSWORD', ['commands'], SECRET),
  v('AK_WORKER_DB_PASSWORD', ['commands'], SECRET),
  v('DATABASE_URL', ['api'], SECRET),
  v('WORKER_DATABASE_URL', ['worker'], SECRET),
  // Sign-in
  v('AUTH_URL', ['app', 'admin', 'commands']),
  v('AUTH_PUBLISHABLE_KEY', ['app', 'admin']),
  v('AUTH_ISSUER', ['api']),
  v('AUTH_JWKS_URL', ['api']),
  v('AUTH_JWT_SECRET', ['api', 'commands'], SECRET),
  // Secrets that you generate
  v('SIGNING_SECRET', ['api'], SECRET),
  v('TOOL_TICKET_SECRET', ['api', 'app'], SECRET),
  // Documents
  v('FILE_STORAGE_DIR', ['api', 'worker']),
  v('SUPABASE_STORAGE_URL', ['api', 'worker']),
  v('SUPABASE_STORAGE_KEY', ['api', 'worker'], SECRET),
  v('SUPABASE_STORAGE_BUCKET', ['api', 'worker']),
  v('WORKSPACE_STORAGE_MB', ['api']),
  v('FILE_RETENTION_DAYS', ['worker']),
  // Switches
  v('SUPPORT_ACCESS_ENABLED', ['api']),
  v('WORKER_CONCURRENCY', ['worker']),
  v('BILLING_WEBHOOK_SECRET', ['api'], SECRET),
  v('DEMO_DATABASE', ['commands']),
  // Email that the product itself sends: invitations
  v('SMTP_URL', ['api'], SECRET),
  v('EMAIL_FROM', ['api']),
  v('EMAIL_REPLY_TO', ['api']),
  // Watching
  v('ALERT_WEBHOOK_URL', ['api', 'worker'], SECRET),
  v('WORKER_HEARTBEAT_URL', ['worker'], SECRET),
  // Backups
  v('BACKUP_PASSPHRASE', ['commands'], SECRET),
  // Prepared only
  v('CLOUDINARY_CLOUD_NAME', []),
  v('CLOUDINARY_API_KEY', [], SECRET),
  v('CLOUDINARY_API_SECRET', [], SECRET),
  v('RESEND_API_KEY', [], SECRET),
];
