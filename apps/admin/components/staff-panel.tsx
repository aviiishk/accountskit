import { AuthPanel } from '@accountskit/ui/auth';
import type { CSSProperties } from 'react';

/** Made-up entries. */
const LOG = [
  ['14:32', 'Workspace suspended', 'Payment dispute, ticket 2214'],
  ['14:05', 'Role granted: Support admin', 'Joins the support team'],
  ['11:48', 'Workspace reactivated', 'Dispute settled'],
  ['11:20', 'Role revoked: Operations admin', 'Moved to another team'],
  ['10:57', 'User suspended', 'Reported a stolen laptop'],
  ['09:41', 'Tool switched off', 'Update in progress'],
  ['09:15', 'Tool switched on', 'Update finished'],
  ['09:02', 'User reactivated', 'Laptop replaced'],
];
export function StaffPanel() {
  return (
    <AuthPanel
      tone="staff"
      title="What you do here is recorded, with your reason."
      text="Admin is for AccountsKit staff. Sign-in needs a second step, and customers’ statements and documents are not open to staff."
    >
      <figure className="ak-auth-art" aria-hidden>
        <div className="ak-rise w-full max-w-[640px] overflow-hidden rounded-t-md border border-b-0 border-white/15 bg-[#172136] text-sm">
          <p className="flex items-baseline justify-between gap-4 border-b border-white/15 px-5 py-4">
            <b className="font-semibold">Audit log</b>
            <span className="text-caption text-muted-soft">Example</span>
          </p>
          <ul className="ak-stagger">
            {LOG.map(([time, what, why], i) => (
              <li
                key={what}
                style={{ '--i': i + 2 } as CSSProperties}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 border-b border-white/10 px-5 py-3"
              >
                <span className="tnum text-muted-soft">{time}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{what}</span>
                  <span className="mt-0.5 block truncate text-caption text-muted-soft">{why}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </figure>
    </AuthPanel>
  );
}
