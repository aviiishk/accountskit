/** The access model. Migration 0003 seeds the same catalog; tests/integration/catalog.test.ts keeps them equal. */
export const CUSTOMER_PERMISSIONS = [
  'workspace.read',
  'workspace.update',
  'workspace.members.read',
  'workspace.members.invite',
  'workspace.members.manage',
  'company.read',
  'company.create',
  'company.update',
  'documents.read',
  'documents.upload',
  'documents.delete',
  'integrations.read',
  'integrations.manage',
  'tools.read',
  'tools.launch',
  'tools.manage',
  'billing.read',
  'audit.read',
] as const;
export type CustomerPermission = (typeof CUSTOMER_PERMISSIONS)[number];

export const PLATFORM_PERMISSIONS = [
  'admin.access',
  'admin.users.read',
  'admin.users.manage',
  'admin.workspaces.read',
  'admin.workspaces.manage',
  'admin.tools.manage',
  'admin.entitlements.manage',
  'admin.billing.read',
  'admin.access.manage',
  'admin.audit.read',
  'admin.ops.read',
  'admin.ops.manage',
  'admin.support_access.request',
  'admin.support_access.approve',
] as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

const READ: CustomerPermission[] = [
  'workspace.read',
  'company.read',
  'documents.read',
  'integrations.read',
  'tools.read',
];

export const CUSTOMER_ROLES = {
  workspace_owner: {
    name: 'Owner',
    description: 'Full control, including other owners.',
    permissions: [...CUSTOMER_PERMISSIONS],
  },
  workspace_admin: {
    name: 'Admin',
    description: 'Manages members, companies and tools. Cannot change owners.',
    permissions: [...CUSTOMER_PERMISSIONS],
  },
  company_admin: {
    name: 'Company admin',
    description: 'Manages the companies they are given.',
    permissions: [
      ...READ,
      'workspace.members.read',
      'company.update',
      'documents.upload',
      'documents.delete',
      'integrations.manage',
      'tools.launch',
    ],
  },
  accountant: {
    name: 'Accountant',
    description: 'Runs tools and works with documents.',
    permissions: [...READ, 'documents.upload', 'tools.launch'],
  },
  auditor: {
    name: 'Auditor',
    description: 'Read-only, with access to members, billing and the audit log.',
    permissions: [...READ, 'workspace.members.read', 'billing.read', 'audit.read'],
  },
  viewer: { name: 'Viewer', description: 'Read-only.', permissions: READ },
} satisfies Record<string, { name: string; description: string; permissions: CustomerPermission[] }>;
export type CustomerRole = keyof typeof CUSTOMER_ROLES;
export const CUSTOMER_ROLE_KEYS = Object.keys(CUSTOMER_ROLES) as [CustomerRole, ...CustomerRole[]];

export const PLATFORM_ROLES = {
  super_admin: {
    name: 'Super admin',
    description: 'All platform permissions.',
    permissions: [...PLATFORM_PERMISSIONS],
  },
  operations_admin: {
    name: 'Operations admin',
    description: 'Runs users, workspaces, tools and jobs.',
    permissions: [
      'admin.access',
      'admin.users.read',
      'admin.users.manage',
      'admin.workspaces.read',
      'admin.workspaces.manage',
      'admin.tools.manage',
      'admin.audit.read',
      'admin.ops.read',
      'admin.ops.manage',
    ],
  },
  support_admin: {
    name: 'Support admin',
    description: 'Looks up accounts and requests time-limited support access.',
    permissions: [
      'admin.access',
      'admin.users.read',
      'admin.workspaces.read',
      'admin.support_access.request',
    ],
  },
  billing_admin: {
    name: 'Billing admin',
    description: 'Reviews subscriptions and entitlement overrides.',
    permissions: ['admin.access', 'admin.workspaces.read', 'admin.billing.read', 'admin.entitlements.manage'],
  },
  security_reviewer: {
    name: 'Security reviewer',
    description: 'Reads the audit log and approves support access.',
    permissions: [
      'admin.access',
      'admin.users.read',
      'admin.workspaces.read',
      'admin.audit.read',
      'admin.support_access.approve',
    ],
  },
} satisfies Record<string, { name: string; description: string; permissions: PlatformPermission[] }>;
export type PlatformRole = keyof typeof PLATFORM_ROLES;
export const PLATFORM_ROLE_KEYS = Object.keys(PLATFORM_ROLES) as [PlatformRole, ...PlatformRole[]];
