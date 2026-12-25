import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import type pg from 'pg';

/** Also what `createPool` asks for. A connection pooler drops such requests, so the roles carry the limits themselves. */
export const LIMITS = { statement_timeout: 10_000, idle_in_transaction_session_timeout: 15_000 };
const ROLES = ['ak_api', 'ak_worker'] as const;
export type RolePasswords = Partial<Record<(typeof ROLES)[number], string | undefined>>;

/**
 * What PostgreSQL stores for a password (RFC 5803). Hosted Supabase writes every `alter role` into its log, so the
 * password itself must not be in the statement.
 */
export function scramVerifier(password: string, salt = randomBytes(16), iterations = 4096): string {
  if (!/^[\x21-\x7e]+$/.test(password))
    throw new Error('A database password may hold only letters, digits and symbols of a US keyboard.');
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const hmac = (text: string) => createHmac('sha256', salted).update(text).digest();
  const stored = createHash('sha256').update(hmac('Client Key')).digest('base64');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${stored}:${hmac('Server Key').toString('base64')}`;
}

/** Time limits for the runtime roles, and sign-in for those whose password is given. Safe to repeat. */
export async function prepareRoles(db: pg.ClientBase, passwords: RolePasswords): Promise<void> {
  for (const role of ROLES) {
    for (const [name, ms] of Object.entries(LIMITS)) await db.query(`alter role ${role} set ${name} = ${ms}`);
    const password = passwords[role];
    if (password)
      await db.query(`alter role ${role} login password ${db.escapeLiteral(scramVerifier(password))}`);
  }
}
