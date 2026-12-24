/** Prints the access catalog as SQL, for pasting into a new migration when the catalog changes. */
import {
  CUSTOMER_PERMISSIONS,
  CUSTOMER_ROLES,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLES,
} from '../packages/contracts/src/permissions.ts';

const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
const out: string[] = [];
for (const [domain, perms, roles] of [
  ['customer', CUSTOMER_PERMISSIONS, CUSTOMER_ROLES],
  ['platform', PLATFORM_PERMISSIONS, PLATFORM_ROLES],
] as const) {
  out.push(
    `insert into ak.permissions (key, domain) values\n  ${perms.map((p) => `(${q(p)}, ${q(domain)})`).join(',\n  ')};`,
  );
  out.push(
    `insert into ak.roles (key, domain, name, description) values\n  ${Object.entries(roles)
      .map(([k, r]) => `(${q(k)}, ${q(domain)}, ${q(r.name)}, ${q(r.description)})`)
      .join(',\n  ')};`,
  );
  out.push(
    `insert into ak.role_permissions (role_key, permission_key, domain) values\n  ${Object.entries(roles)
      .flatMap(([k, r]) =>
        (r.permissions as readonly string[]).map((p) => `(${q(k)}, ${q(p)}, ${q(domain)})`),
      )
      .join(',\n  ')};`,
  );
}
console.log(out.join('\n'));
