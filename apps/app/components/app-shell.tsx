'use client';
import {
  Bell,
  Blocks,
  BookOpen,
  Building2,
  ChevronRight,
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
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useState, type ReactNode } from 'react';
import { useApi } from '@accountskit/auth/client';
import { CUSTOMER_ROLES, type Tool } from '@accountskit/contracts';
import {
  Alert,
  CommandButton,
  DemoBadge,
  ICON_BUTTON,
  Logo,
  Shell,
  type NavGroup,
  type NavItem,
} from '@accountskit/ui';
import { NotificationBell } from './bell';
import { signOut, useWorkspace, WorkspaceProvider } from './workspace';

/** A native select drawn as one row of the context card. */
function Switcher({
  label,
  icon: Icon,
  value,
  onChange,
  options,
}: {
  label: string;
  icon: typeof Layers;
  value: string;
  onChange: (id: string) => void;
  options: { id: string; name: string }[];
}) {
  return (
    <div className="relative flex items-center">
      <Icon
        size={17}
        strokeWidth={1.75}
        className="pointer-events-none absolute left-3 text-muted"
        aria-hidden
      />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="ak-select h-11 w-full truncate bg-transparent pr-9 pl-10 text-sm font-semibold text-ink -outline-offset-2 hover:bg-surface"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { me, ws, company, can, selectWorkspace, selectCompany } = useWorkspace();
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  const search = useCallback(() => setSearching(true), []);
  const tools = useApi<Tool[]>(searching && can('tools.read') ? `/workspaces/${ws.id}/tools` : null);
  const show = (ok: boolean, item: NavItem) => (ok ? [item] : []);
  const groups: NavGroup[] = [
    {
      items: [
        { href: '/', label: 'Overview', icon: House },
        ...show(can('tools.read'), { href: '/tools', label: 'My Tools', icon: Blocks }),
        ...show(can('documents.read'), { href: '/documents', label: 'Documents', icon: FileText }),
        ...show(can('integrations.read'), { href: '/integrations', label: 'Integrations', icon: Plug }),
      ],
    },
    {
      title: 'Workspace',
      items: [
        ...show(can('company.read'), { href: '/companies', label: 'Companies', icon: Building2 }),
        ...show(can('workspace.members.read'), { href: '/members', label: 'Members', icon: Users }),
        ...show(can('billing.read'), { href: '/billing', label: 'Billing', icon: CreditCard }),
        ...show(can('audit.read'), { href: '/activity', label: 'Activity log', icon: History }),
        { href: '/workspaces', label: 'Workspaces', icon: Layers },
      ],
    },
    {
      title: 'You',
      items: [
        { href: '/settings', label: 'Settings', icon: Settings },
        { href: '/help', label: 'Help', icon: BookOpen },
      ],
    },
  ];
  const active = ws.companies.filter((c) => c.status === 'active');
  const pages = [
    ...groups.flatMap((g) => g.items),
    { href: '/notifications', label: 'Notifications', icon: Bell },
  ];
  return (
    <Shell
      brand={<Logo />}
      groups={groups}
      place={
        <p className="flex min-w-0 items-center gap-1">
          <span className="truncate">{ws.name}</span>
          {company && (
            <>
              <ChevronRight size={15} className="shrink-0" aria-hidden />
              <span className="truncate font-semibold text-ink">{company.name}</span>
            </>
          )}
        </p>
      }
      bar={
        <>
          <DemoBadge email={me.user.email} role={CUSTOMER_ROLES[ws.role].name} />
          <CommandButton
            onUse={search}
            groups={[
              {
                title: 'Open a tool',
                items: (tools.data ?? [])
                  .filter((t) => t.state === 'available' && (company || !t.companyScoped))
                  .map((t) => ({
                    id: t.slug,
                    label: t.name,
                    icon: Blocks,
                    run: () => router.push(`/tools/${t.slug}`),
                  })),
              },
              {
                title: 'Pages',
                items: pages.map((p) => ({
                  id: p.href,
                  label: p.label,
                  icon: p.icon,
                  run: () => router.push(p.href),
                })),
              },
              {
                title: 'Switch company',
                items: active
                  .filter((c) => c.id !== company?.id)
                  .map((c) => ({
                    id: c.id,
                    label: c.name,
                    icon: Building2,
                    run: () => selectCompany(c.id),
                  })),
              },
              {
                title: 'Switch workspace',
                items: me.workspaces
                  .filter((w) => w.id !== ws.id)
                  .map((w) => ({ id: w.id, label: w.name, icon: Layers, run: () => selectWorkspace(w.id) })),
              },
              {
                title: 'Account',
                items: [{ id: 'sign-out', label: 'Sign out', icon: LogOut, run: () => void signOut() }],
              },
            ]}
          />
          <NotificationBell />
        </>
      }
      context={
        <div className="divide-y divide-hairline overflow-hidden rounded-sm border border-hairline">
          <Switcher
            label="Workspace"
            icon={Layers}
            value={ws.id}
            onChange={selectWorkspace}
            options={me.workspaces}
          />
          {company && (
            <Switcher
              label="Company"
              icon={Building2}
              value={company.id}
              onChange={selectCompany}
              options={active}
            />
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
            className={ICON_BUTTON}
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
