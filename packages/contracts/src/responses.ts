import type { CustomerPermission, CustomerRole, PlatformPermission } from './permissions.ts';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    details: { path: string; message: string }[] | null;
  };
}
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface Company {
  id: string;
  name: string;
  legalName: string | null;
  gstin: string | null;
  countryCode: string;
  currency: string;
  timezone: string;
  fyStartMonth: number;
  status: 'active' | 'archived';
}
export interface WorkspaceSummary {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  role: CustomerRole;
  permissions: CustomerPermission[];
  companies: Company[];
}
export interface Me {
  user: { id: string; email: string; fullName: string | null };
  workspaces: WorkspaceSummary[];
  platform: { assigned: boolean; roles: string[]; permissions: PlatformPermission[] };
  unreadNotifications: number;
}
export interface Member {
  id: string;
  userId: string;
  email: string;
  fullName: string | null;
  role: CustomerRole;
  status: 'active' | 'revoked';
  companyIds: string[] | null;
  createdAt: string;
}
export interface Invitation {
  id: string;
  email: string;
  role: CustomerRole;
  companyIds: string[] | null;
  /** In the past: the link no longer works, but the invitation can be sent again. */
  expiresAt: string;
  createdAt: string;
}

/** Why a tool can or cannot be opened. Decided by the server; the interface only explains it. */
export type ToolState = 'available' | 'not_installed' | 'not_entitled' | 'maintenance' | 'no_permission';
export interface Tool {
  slug: string;
  name: string;
  description: string;
  category: string;
  iconKey: string;
  version: string;
  lifecycle: string;
  companyScoped: boolean;
  state: ToolState;
  installed: boolean;
}

export interface FileItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  companyId: string | null;
  uploadedBy: string | null;
  createdAt: string;
}
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  workspaceId: string | null;
  readAt: string | null;
  createdAt: string;
}
export interface AuditItem {
  id: string;
  occurredAt: string;
  actorId: string | null;
  actorEmail: string | null;
  actorType: string;
  action: string;
  targetType: string;
  targetId: string | null;
  workspaceId: string | null;
  result: string;
  reason: string | null;
  requestId: string | null;
  metadata: Record<string, unknown>;
}
export interface Billing {
  plan: { key: string; name: string; description: string } | null;
  status: string | null;
  currentPeriodEnd: string | null;
  providerConnected: boolean;
  entitlements: string[];
}
export interface Overview {
  toolsEnabled: number;
  members: number | null;
  integrations: { total: number; failing: number };
  documents: number;
  /** Null for someone who sees only some companies, because their total would not be the workspace's. */
  storage: { usedBytes: number; limitBytes: number } | null;
  recentLaunches: { tool: string; slug: string; company: string | null; user: string | null; at: string }[];
}
export interface Point {
  day: string;
  total: number;
}
/** Tool launches that the reader may see. */
export interface Usage {
  daily: Point[];
  total: number;
  /** The same number of days just before. */
  previous: number;
  companies: { id: string | null; name: string | null; total: number }[];
}
/** Null where the person has no permission for the numbers behind it. */
export interface Trends {
  users: Point[] | null;
  workspaces: Point[] | null;
  launches: Point[] | null;
}
