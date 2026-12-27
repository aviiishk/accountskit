import { Check, Minus } from 'lucide-react';
import { PLATFORM_ROLES, type PlatformPermission } from '@accountskit/contracts';

const CAN: [string, [PlatformPermission, string][]][] = [
  [
    'Customers',
    [
      ['admin.users.read', 'See users'],
      ['admin.users.manage', 'Suspend and reactivate users'],
      ['admin.workspaces.read', 'See workspaces and their plan'],
      ['admin.workspaces.manage', 'Suspend and reactivate workspaces'],
      ['admin.entitlements.manage', 'Grant or withdraw a tool for one workspace'],
      ['admin.billing.read', 'See billing'],
    ],
  ],
  [
    'Support access',
    [
      ['admin.support_access.request', 'Ask for time-limited access'],
      ['admin.support_access.approve', 'Approve the request of someone else'],
    ],
  ],
  [
    'Platform',
    [
      ['admin.tools.manage', 'Change the tool registry'],
      ['admin.ops.read', 'See jobs and system health'],
      ['admin.ops.manage', 'Retry failed jobs'],
      ['admin.audit.read', 'Read the audit log'],
      ['admin.access.manage', 'Grant and revoke staff roles'],
    ],
  ],
];
const ROLES = Object.entries(PLATFORM_ROLES).map(
  ([key, r]) => [key, r.name, r.description, r.permissions as readonly PlatformPermission[]] as const,
);
/** Who may do what, read across. The rows come from the same list of permissions that the API checks. */
export function RoleMatrix() {
  return (
    <>
      <div
        className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card max-md:hidden"
        tabIndex={0}
        role="region"
        aria-label="What each role can do"
      >
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-hairline bg-surface align-bottom">
              <th scope="col" className="py-2.5 pr-3 pl-5 text-caption font-semibold text-muted">
                Permission
              </th>
              {ROLES.map(([key, name]) => (
                <th
                  key={key}
                  scope="col"
                  className="w-28 px-2 py-2.5 text-center text-caption leading-4 font-semibold text-ink"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          {CAN.map(([area, list]) => (
            <tbody key={area}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={ROLES.length + 1}
                  className="border-b border-hairline-soft pt-4 pb-1.5 pl-5 text-caption font-bold text-muted"
                >
                  {area}
                </th>
              </tr>
              {list.map(([permission, words]) => (
                <tr key={permission} className="border-b border-hairline-soft hover:bg-surface">
                  <th scope="row" className="py-2 pr-3 pl-5 font-normal text-ink">
                    {words}
                  </th>
                  {ROLES.map(([key, , , has]) => (
                    <td key={key} className="px-2 py-2">
                      {has.includes(permission) ? (
                        <Check
                          size={17}
                          strokeWidth={2.5}
                          className="mx-auto text-primary"
                          role="img"
                          aria-label="Yes"
                        />
                      ) : (
                        <Minus size={15} className="mx-auto text-muted-soft" role="img" aria-label="No" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {/* Five columns do not fit a phone: there it is one list for each role. */}
      <div className="divide-y divide-hairline rounded-md border border-hairline bg-canvas shadow-card md:hidden">
        {ROLES.map(([key, name, description, has]) => (
          <details key={key} className="group px-4">
            <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 py-2">
              <span>
                <span className="block text-sm font-semibold text-ink">{name}</span>
                <span className="block text-caption text-muted">{description}</span>
              </span>
              <span className="shrink-0 text-caption font-semibold text-primary group-open:hidden">Show</span>
              <span className="hidden shrink-0 text-caption font-semibold text-primary group-open:inline">
                Hide
              </span>
            </summary>
            <ul className="space-y-1.5 pb-4 text-sm">
              {CAN.flatMap(([, list]) => list)
                .filter(([p]) => has.includes(p))
                .map(([p, words]) => (
                  <li key={p} className="flex items-center gap-2">
                    <Check size={16} strokeWidth={2.5} className="shrink-0 text-primary" aria-hidden />
                    {words}
                  </li>
                ))}
            </ul>
          </details>
        ))}
      </div>
    </>
  );
}
