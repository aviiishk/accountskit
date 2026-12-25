'use client';
import {
  Bell,
  Blocks,
  BookOpen,
  Building2,
  CreditCard,
  FileText,
  History,
  House,
  Layers,
  LogOut,
  Plug,
  Settings,
  Users,
} from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { CUSTOMER_ROLES } from '@accountskit/contracts';
import { Alert, Logo, MiniSelect, Shell, type NavItem } from '@accountskit/ui';
import { signOut, useWorkspace, WorkspaceProvider } from './workspace';

function Frame({ children }: { children: ReactNode }) {
  const { me, ws, company, can, selectWorkspace, selectCompany } = useWorkspace();
  const show = (ok: boolean, item: NavItem) => (ok ? [item] : []);
  const groups: NavItem[][] = [
    [
      { href: '/', label: 'Overview', icon: House },
      ...show(can('tools.read'), { href: '/tools', label: 'My Tools', icon: Blocks }),
      ...show(can('documents.read'), { href: '/documents', label: 'Documents', icon: FileText }),
      ...show(can('integrations.read'), { href: '/integrations', label: 'Integrations', icon: Plug }),
    ],
    [
      { href: '/workspaces', label: 'Workspaces', icon: Layers },
      ...show(can('company.read'), { href: '/companies', label: 'Companies', icon: Building2 }),
      ...show(can('workspace.members.read'), { href: '/members', label: 'Members', icon: Users }),
      ...show(can('billing.read'), { href: '/billing', label: 'Billing', icon: CreditCard }),
      ...show(can('audit.read'), { href: '/activity', label: 'Activity log', icon: History }),
    ],
    [
      { href: '/notifications', label: 'Notifications', icon: Bell, badge: me.unreadNotifications },
      { href: '/settings', label: 'Settings', icon: Settings },
      { href: '/help', label: 'Help', icon: BookOpen },
    ],
  ];
  const active = ws.companies.filter((c) => c.status === 'active');
  return (
    <Shell
      brand={<Logo />}
      groups={groups}
      context={
        <div className="space-y-2">
          <MiniSelect
            label="Workspace"
            className="w-full truncate font-semibold"
            value={ws.id}
            onChange={(e) => selectWorkspace(e.target.value)}
          >
            {me.workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </MiniSelect>
          {active.length > 0 && (
            <MiniSelect
              label="Company"
              className="w-full truncate"
              value={company?.id}
              onChange={(e) => selectCompany(e.target.value)}
            >
              {active.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </MiniSelect>
          )}
        </div>
      }
      footer={
        <div className="flex items-center gap-2 pl-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{me.user.fullName ?? me.user.email}</p>
            <p className="truncate text-caption text-muted">{CUSTOMER_ROLES[ws.role].name}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            title="Sign out"
            className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-sunken hover:text-ink"
          >
            <LogOut size={19} aria-hidden />
          </button>
        </div>
      }
    >
      {ws.status === 'suspended' && (
        <div className="mb-6">
          <Alert tone="warning" title="This workspace is suspended">
            Its data is kept, but nobody can open or change it. Contact support, or switch to another
            workspace.
          </Alert>
        </div>
      )}
      {/* The key resets every form and list when the workspace or company changes. */}
      <Fragment key={`${ws.id}:${company?.id}`}>{children}</Fragment>
    </Shell>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <Frame>{children}</Frame>
    </WorkspaceProvider>
  );
}
