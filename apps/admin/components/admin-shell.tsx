'use client';
import {
  Activity,
  Blocks,
  CloudOff,
  Gauge,
  History,
  KeyRound,
  Layers,
  LifeBuoy,
  LogOut,
  Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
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
import {
  AuthHeader,
  AuthLayout,
  Button,
  CommandButton,
  cx,
  DemoBadge,
  ICON_BUTTON,
  Logo,
  Shell,
  ShellWaiting,
  type NavGroup,
  type NavItem,
} from '@accountskit/ui';

const AdminContext = createContext<{ me: Me; can: (p: PlatformPermission) => boolean } | null>(null);
export const roleName = (key: string) => CUSTOMER_ROLES[key as CustomerRole]?.name ?? key;
export const useAdmin = () => useContext(AdminContext)!;
const signOut = async () => {
  await authAction('sign-out').catch(() => {});
  window.location.assign('/sign-in');
};

export function AdminShell({ children }: { children: ReactNode }) {
  const { data: me, error, mutate } = useApi<Me>('/me');
  const router = useRouter();
  // A session without the second factor has a role but no permissions: finish signing in.
  const unfinished = me && !me.platform.permissions.length;
  useEffect(() => {
    if (unfinished) void signOut();
  }, [unfinished]);
  if (error && !me)
    return (
      <AuthLayout suffix="Admin">
        <div className="space-y-6" role="alert">
          <AuthHeader
            icon={CloudOff}
            tone="danger"
            title={error.code === 'ACCOUNT_SUSPENDED' ? 'Account suspended' : 'Admin did not load'}
          >
            {error.message}
          </AuthHeader>
          <div className="space-y-3">
            <Button className="w-full" onClick={() => void mutate()}>
              Try again
            </Button>
            <Button className="w-full" variant="secondary" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  if (!me || unfinished) return <ShellWaiting />;
  const can = (p: PlatformPermission) => me.platform.permissions.includes(p);
  const show = (ok: boolean, item: NavItem) => (ok ? [item] : []);
  const roles = me.platform.roles.map((r) => PLATFORM_ROLES[r as PlatformRole]?.name ?? r).join(', ');
  const groups: NavGroup[] = [
    {
      items: [
        { href: '/', label: 'Overview', icon: Gauge },
        ...show(can('admin.users.read'), { href: '/users', label: 'Users', icon: Users }),
        ...show(can('admin.workspaces.read'), { href: '/workspaces', label: 'Workspaces', icon: Layers }),
        { href: '/tools', label: 'Tool registry', icon: Blocks },
      ],
    },
    {
      title: 'Oversight',
      items: [
        ...show(can('admin.access.manage'), { href: '/access', label: 'Access and roles', icon: KeyRound }),
        ...show(can('admin.audit.read'), { href: '/audit', label: 'Audit log', icon: History }),
        ...show(can('admin.ops.read'), { href: '/jobs', label: 'Jobs', icon: Activity }),
        ...show(can('admin.support_access.request') || can('admin.support_access.approve'), {
          href: '/support',
          label: 'Support access',
          icon: LifeBuoy,
        }),
      ],
    },
  ];
  return (
    <AdminContext value={{ me, can }}>
      <Shell
        brand={<Logo suffix="Admin" />}
        place="Staff area. What you do here is recorded."
        groups={groups}
        bar={
          <>
            <DemoBadge email={me.user.email} role={roles} />
            <CommandButton
              groups={[
                {
                  title: 'Pages',
                  items: groups
                    .flatMap((g) => g.items)
                    .map((i) => ({
                      id: i.href,
                      label: i.label,
                      icon: i.icon,
                      run: () => router.push(i.href),
                    })),
                },
                {
                  title: 'Account',
                  items: [{ id: 'sign-out', label: 'Sign out', icon: LogOut, run: () => void signOut() }],
                },
              ]}
            />
          </>
        }
        footer={(folded) => (
          <div className={cx('flex items-center gap-2', folded ? 'justify-center' : 'pl-2')}>
            {!folded && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{me.user.email}</p>
                <p className="truncate text-caption text-muted">{roles}</p>
              </div>
            )}
            <button type="button" onClick={signOut} aria-label="Sign out" className={ICON_BUTTON}>
              <LogOut size={19} aria-hidden />
            </button>
          </div>
        )}
      >
        {children}
      </Shell>
    </AdminContext>
  );
}
