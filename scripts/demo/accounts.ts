import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CustomerRole, PlatformRole } from '../../packages/contracts/src/index.ts';

export const DEMO_DOMAIN = 'demo.accountskit.local';
export const TRADING = 'Demo Trading Company';
export const MANUFACTURING = 'Demo Manufacturing Pvt Ltd';
export const SERVICES = 'Demo Services & Consulting';
/** The first workspace holds two companies. The second is a separate tenant. */
export const GROUP_WORKSPACE = 'Demo Group';
export const SERVICES_WORKSPACE = 'Demo Services & Consulting';

export interface Person {
  key: string;
  name: string;
  email: string;
  staff?: PlatformRole;
  /** The role in each workspace. The owner creates both workspaces. */
  member?: Partial<Record<typeof GROUP_WORKSPACE | typeof SERVICES_WORKSPACE, CustomerRole>>;
}
const person = (key: string, name: string, rest: Pick<Person, 'staff' | 'member'>): Person => ({
  key,
  name,
  email: `${key}@${DEMO_DOMAIN}`,
  ...rest,
});
export const PEOPLE: Person[] = [
  person('superadmin', 'Meera Nair', { staff: 'super_admin' }),
  person('admin', 'Arjun Bose', { staff: 'operations_admin' }),
  person('support', 'Farah Khan', { staff: 'support_admin' }),
  person('owner', 'Vikram Shah', {
    member: { [GROUP_WORKSPACE]: 'workspace_owner', [SERVICES_WORKSPACE]: 'workspace_owner' },
  }),
  person('businessadmin', 'Latha Menon', { member: { [GROUP_WORKSPACE]: 'workspace_admin' } }),
  // In the first workspace, only Demo Trading Company.
  person('accountant', 'Rohan Das', {
    member: { [GROUP_WORKSPACE]: 'accountant', [SERVICES_WORKSPACE]: 'accountant' },
  }),
  person('employee', 'Sneha Pillai', { member: { [GROUP_WORKSPACE]: 'viewer' } }),
];

/** The password and the authenticator secrets, made on this computer. The folder is git-ignored. */
export const LOGINS_FILE = '.local-files/demo/accounts.json';
export interface Logins {
  about: string;
  password: string;
  emails: Record<string, string>;
  /** For an authenticator app, or for `npm run demo:code`. */
  authenticatorSecrets: Record<string, string>;
}
export function readLogins(): Logins | null {
  try {
    return JSON.parse(readFileSync(LOGINS_FILE, 'utf8')) as Logins;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}
export function saveLogins(l: Logins): void {
  mkdirSync(dirname(LOGINS_FILE), { recursive: true });
  writeFileSync(LOGINS_FILE, JSON.stringify(l, null, 2) + '\n', { mode: 0o600 });
}
export const newLogins = (): Logins => ({
  about: 'Demo sign-ins for this computer only. Made by npm run db:seed:demo. Never share or commit.',
  password: `demo-${randomBytes(12).toString('base64url')}`,
  emails: Object.fromEntries(PEOPLE.map((p) => [p.key, p.email])),
  authenticatorSecrets: {},
});
