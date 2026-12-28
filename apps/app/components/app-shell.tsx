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
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useCallback, useRef, useState, type ReactNode } from 'react';
import { useApi } from '@accountskit/auth/client';
import { CUSTOMER_ROLES, type Tool } from '@accountskit/contracts';
import {
  Alert,
  CommandButton,
  Crumbs,
  cx,
  DemoBadge,
  ICON_BUTTON,
  Initials,
  Logo,
  Shell,
  type NavGroup,
  type NavItem,
} from '@accountskit/ui';
import { NotificationBell } from './bell';
import { signOut, useWorkspace, WorkspaceProvider } from './workspace';

/**
 * A native select drawn as a line of the menu. The open company is the title on the cover of the book that everything
 * else is written in, so it stands large; the workspace around it stays quiet.
 */
function Switcher({
  label,
  icon: Icon,
  value,
  onChange,
  options,
  folded,
  cover = false,
}: {
  folded: boolean;
  label: string;
  icon: typeof Layers;
  value: string;
  onChange: (id: string) => void;
  options: { id: string; name: string }[];
  cover?: boolean;
}) {
  return (
    <div
      className={cx(
        'relative flex items-center rounded-sm',
        cover && 'overflow-hidden border border-[#d3e3fb] bg-primary-light',
      )}
    >
      {cover && <span className="absolute inset-y-0 left-0 w-1 bg-primary" aria-hidden />}
      {folded ? (
        <Icon
          size={17}
          strokeWidth={1.75}
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-body"
          aria-hidden
        />
      ) : (
        cover && (
          <span className="pointer-events-none absolute top-2 left-4 text-caption text-body" aria-hidden>
            Books of
          </span>
        )
      )}
      <select
        aria-label={label}
        title={options.find((o) => o.id === value)?.name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx(
          'w-full truncate rounded-[7px] -outline-offset-2',
          // Folded, only the sign is left to press; the names are in the list that opens.
          folded
            ? 'h-11 appearance-none bg-transparent text-transparent hover:bg-surface-sunken'
            : cover
              ? 'ak-select h-[58px] bg-transparent pt-5 pr-9 pl-4 text-[15px] font-bold text-ink'
              : 'ak-select h-11 bg-transparent pr-9 pl-3 text-sm font-semibold text-ink hover:bg-surface-sunken lg:h-9',
        )}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id} className="bg-canvas text-ink">
            {o.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Who is signed in, and the ways out. On a phone the same stands at the foot of the menu. */
function AccountMenu() {
  const { me, ws } = useWorkspace();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const row =
    'flex h-10 w-full items-center gap-3 rounded-[6px] px-3 text-sm text-body transition-colors duration-150 -outline-offset-2 hover:bg-surface-sunken';
  const name = me.user.fullName ?? me.user.email;
  const close = () => box.current?.hidePopover();
  return (
    <>
      <button type="button" popoverTarget="account" className="ml-1 rounded-full max-lg:hidden">
        <Initials name={name} />
        <span className="sr-only">Your account, {name}</span>
      </button>
      <div
        ref={box}
        id="account"
        popover="auto"
        role="dialog"
        aria-label="Your account"
        onToggle={(e) => setOpen(e.newState === 'open')}
        className="ak-popover fixed top-[52px] right-4 w-64 origin-top-right rounded-md bg-canvas text-body shadow-pop md:right-6"
      >
        {open && (
          <>
            <div className="border-b border-hairline px-4 py-3">
              <p className="truncate text-sm font-semibold text-ink">{name}</p>
              {me.user.fullName && <p className="truncate text-caption text-muted">{me.user.email}</p>}
              <p className="mt-1 truncate text-caption text-muted">
                {CUSTOMER_ROLES[ws.role].name} in {ws.name}
              </p>
            </div>
            <div className="p-1.5">
              <Link href="/settings" onClick={close} className={row}>
                <Settings size={17} strokeWidth={1.75} className="text-muted" aria-hidden /> Settings
              </Link>
              <Link href="/workspaces" onClick={close} className={row}>
                <Layers size={17} strokeWidth={1.75} className="text-muted" aria-hidden /> Workspaces
              </Link>
              <button type="button" onClick={() => void signOut()} className={row}>
                <LogOut size={17} strokeWidth={1.75} className="text-muted" aria-hidden /> Sign out
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { me, ws, company, can, selectWorkspace, selectCompany } = useWorkspace();
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  const search = useCallback(() => setSearching(true), []);
  const path = usePathname();
  const [, area = '', slug] = path.split('/');
  const inTool = area === 'tools' && slug;
  const tools = useApi<Tool[]>(
    (searching || inTool) && can('tools.read') ? `/workspaces/${ws.id}/tools` : null,
  );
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
      title: 'Account',
      own: true,
      items: [
        { href: '/settings', label: 'Settings', icon: Settings },
        { href: '/help', label: 'Help', icon: BookOpen },
      ],
    },
  ];
  const active = ws.companies.filter((c) => c.status === 'active');
  /** What the page shows belongs to one company. The other pages are about the workspace or the person. */
  const ofCompany = area === '' || area === 'tools';
  const pages = [
    ...groups.flatMap((g) => g.items),
    { href: '/notifications', label: 'Notifications', icon: Bell },
  ];
  const page = pages.find((p) => p.href === `/${area}`);
  const trail = [
    { label: ws.name, minor: true },
    ...(ofCompany && company ? [{ label: company.name, inSide: true }] : []),
    ...(page ? [{ label: page.label, href: page.href }] : []),
    ...(inTool
      ? [{ label: tools.data?.find((t) => t.slug === slug)?.name ?? 'Tool', href: `/tools/${slug}` }]
      : []),
  ];
  return (
    <Shell
      brand={<Logo />}
      groups={groups}
      place={<Crumbs items={trail} />}
      trail={trail.length > 2 && <Crumbs items={trail} />}
      bar={
        <>
          <DemoBadge email={me.user.email} role={CUSTOMER_ROLES[ws.role].name} />
          <CommandButton
            onUse={search}
            find={[
              ...show(can('documents.read'), { href: '/documents', label: 'Documents', icon: FileText }),
              ...show(can('workspace.members.read'), { href: '/members', label: 'Members', icon: Users }),
              ...show(can('company.read'), { href: '/companies', label: 'Companies', icon: Building2 }),
            ].map((f) => ({
              id: f.href,
              label: f.label,
              icon: f.icon,
              run: (q) => router.push(`${f.href}?${new URLSearchParams({ q })}`),
            }))}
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
          <AccountMenu />
        </>
      }
      context={(folded) => (
        <div className="space-y-1">
          <Switcher
            folded={folded}
            label="Workspace"
            icon={Layers}
            value={ws.id}
            onChange={selectWorkspace}
            options={me.workspaces}
          />
          {company && (
            <Switcher
              folded={folded}
              cover
              label="Company"
              icon={Building2}
              value={company.id}
              onChange={selectCompany}
              options={active}
            />
          )}
        </div>
      )}
      footer={(folded) => (
        <div className={cx('flex items-center gap-2.5', folded ? 'justify-center' : 'pl-1')}>
          {!folded && (
            <>
              <Initials name={me.user.fullName ?? me.user.email} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm leading-5 font-semibold text-ink">
                  {me.user.fullName ?? me.user.email}
                </p>
                <p className="truncate text-caption text-muted">{CUSTOMER_ROLES[ws.role].name}</p>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            title="Sign out"
            className={cx(ICON_BUTTON, 'lg:size-9!')}
          >
            <LogOut size={18} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      )}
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
