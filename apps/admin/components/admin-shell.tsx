'use client';
import { Activity, Blocks, Gauge, History, KeyRound, Layers, LifeBuoy, LogOut, Users } from 'lucide-react';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import {
  CUSTOMER_ROLES,
  PLATFORM_ROLES,
  type CustomerRole,
  type Me,
  type PlatformPermission,
  type PlatformRole,
} from '@accountskit/contracts';
import { authAction, useApi } from '@accountskit/auth/client';
import { Alert, Button, Loading, Logo, Shell, type NavItem } from '@accountskit/ui';

const AdminContext = createContext<{ me: Me; can: (p: PlatformPermission) => boolean } | null>(null);
export const roleName = (key: string) => CUSTOMER_ROLES[key as CustomerRole]?.name ?? key;
export const useAdmin = () => useContext(AdminContext)!;
const signOut = async () => {
  await authAction('sign-out').catch(() => {});
  window.location.assign('/sign-in');
};

export function AdminShell({ children }: { children: ReactNode }) {
  const { data: me, error, mutate } = useApi<Me>('/me');
  // A session without the second factor has a role but no permissions: finish signing in.
  const unfinished = me && !me.platform.permissions.length;
  useEffect(() => {
    if (unfinished) void signOut();
  }, [unfinished]);
  if (error && !me)
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 pt-[15vh]">
        <Alert tone="danger" title="Admin did not load">
          {error.message}
        </Alert>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void mutate()}>
            Try again
          </Button>
          <Button size="sm" variant="tertiary" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </div>
    );
  if (!me || unfinished)
    return (
      <div className="mx-auto max-w-3xl px-4 pt-24">
        <Loading rows={4} />
      </div>
    );
  const can = (p: PlatformPermission) => me.platform.permissions.includes(p);
  const show = (ok: boolean, item: NavItem) => (ok ? [item] : []);
  const groups: NavItem[][] = [
    [
      { href: '/', label: 'Overview', icon: Gauge },
      ...show(can('admin.users.read'), { href: '/users', label: 'Users', icon: Users }),
      ...show(can('admin.workspaces.read'), { href: '/workspaces', label: 'Workspaces', icon: Layers }),
      { href: '/tools', label: 'Tool registry', icon: Blocks },
    ],
    [
      ...show(can('admin.access.manage'), { href: '/access', label: 'Access and roles', icon: KeyRound }),
      ...show(can('admin.audit.read'), { href: '/audit', label: 'Audit log', icon: History }),
      ...show(can('admin.ops.read'), { href: '/jobs', label: 'Jobs', icon: Activity }),
      ...show(can('admin.support_access.request') || can('admin.support_access.approve'), {
        href: '/support',
        label: 'Support access',
        icon: LifeBuoy,
      }),
    ],
  ];
  return (
    <AdminContext value={{ me, can }}>
      <Shell
        brand={<Logo suffix="Admin" />}
        groups={groups}
        footer={
          <div className="flex items-center gap-2 pl-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{me.user.email}</p>
              <p className="truncate text-caption text-muted">
                {me.platform.roles.map((r) => PLATFORM_ROLES[r as PlatformRole]?.name ?? r).join(', ')}
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out"
              className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-sunken hover:text-ink"
            >
              <LogOut size={19} aria-hidden />
            </button>
          </div>
        }
      >
        {children}
      </Shell>
    </AdminContext>
  );
}
