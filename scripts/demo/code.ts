/** Shows the current sign-in code of a demo staff account, as its authenticator app would. */
import { LOGINS_FILE, readLogins } from './accounts.ts';
import { demoTarget } from './guard.ts';
import { totp } from './totp.ts';

demoTarget();
const who = process.argv[2] ?? 'superadmin';
const logins = readLogins();
if (!logins) throw new Error('There are no demo accounts yet. Run: npm run db:seed:demo');
const secret = logins.authenticatorSecrets[who];
if (!secret)
  throw new Error(
    `No authenticator for "${who}". Choose one of: ${Object.keys(logins.authenticatorSecrets).join(', ')}`,
  );
const left = 30 - (Math.floor(Date.now() / 1000) % 30);
console.log(`${logins.emails[who]}: ${totp(secret)} (for ${left} more seconds)`);
console.log(`The password is in ${LOGINS_FILE}`);
