import { isGstin } from '@accountskit/accounting';
import { z } from 'zod';
import { NOTIFICATION_TYPES } from './notifications.ts';
import { CUSTOMER_ROLE_KEYS, PLATFORM_ROLE_KEYS } from './permissions.ts';

const timezones = new Set([...Intl.supportedValuesOf('timeZone'), 'Asia/Kolkata', 'UTC']);
const currencies = new Set(Intl.supportedValuesOf('currency'));
const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const id = z.uuid();
export const reason = text(5, 500);

export const updateMe = z.strictObject({ fullName: text(1, 120) });
export const setTwoStep = z.strictObject({ enabled: z.boolean() });
export const createWorkspace = z.strictObject({ name: text(2, 80) });
export const updateWorkspace = createWorkspace;

/** Shape, state code and check digit. Whether the registration exists is something only the GST portal knows. */
export const ownGstin = z
  .string()
  .max(40)
  .nullable()
  .transform((v) => v?.toUpperCase().replace(/\s/g, '') || null)
  .refine((v) => v === null || isGstin(v), 'This is not a valid GSTIN. Check it for a typing mistake.');

export const createCompany = z.strictObject({
  name: text(2, 120),
  legalName: text(2, 200).nullish(),
  gstin: ownGstin.optional(),
  countryCode: z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter country code'),
  currency: z.string().refine((v) => currencies.has(v), 'Unknown currency'),
  timezone: z.string().refine((v) => timezones.has(v), 'Unknown time zone'),
  fyStartMonth: z.int().min(1).max(12),
});
export const updateCompany = createCompany
  .partial()
  .extend({ status: z.enum(['active', 'archived']).optional() });

const role = z.enum(CUSTOMER_ROLE_KEYS);
/** Null or left out: every company. */
const companyIds = z.array(id).max(200).nullable().optional();
export const createInvitation = z
  .strictObject({ email: z.email().max(254).toLowerCase(), role, companyIds })
  .refine((v) => !v.companyIds || !(['workspace_owner', 'workspace_admin'] as string[]).includes(v.role), {
    path: ['companyIds'],
    message: 'Owners and admins always see every company',
  });
export const acceptInvitation = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const updateMember = z
  .strictObject({
    role: role.optional(),
    companyIds,
    status: z.enum(['active', 'revoked']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const setInstallation = z.strictObject({ enabled: z.boolean() });
export const launchTool = z.strictObject({ companyId: id.nullable() });
export const markRead = z.strictObject({ ids: z.array(id).min(1).max(100).or(z.literal('all')) });

export const setPreference = z.strictObject({
  type: z.enum(Object.keys(NOTIFICATION_TYPES) as [keyof typeof NOTIFICATION_TYPES]),
  inApp: z.boolean(),
});

export const page = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
/** "none": documents of the whole workspace, which belong to no single company. */
export const fileQuery = page.extend({
  q: z.string().trim().max(100).optional(),
  companyId: id.or(z.literal('none')).optional(),
});
export const searchPage = page.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});
export const auditQuery = page.extend({
  action: z.string().trim().max(80).optional(),
  actorId: id.optional(),
  targetId: z.string().trim().max(80).optional(),
  result: z.enum(['success', 'denied', 'failure']).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
/** Whole days, the last one being today where the reader is. 91 days are 13 full weeks. An unknown zone counts in UTC. */
export const trendQuery = z.strictObject({
  days: z.enum(['7', '30', '91']).default('30').transform(Number),
  tz: z
    .string()
    .refine((v) => timezones.has(v))
    .catch('UTC'),
});
export const jobQuery = page.extend({
  status: z.enum(['queued', 'running', 'succeeded', 'dead']).optional(),
});

// ---- platform administration
export const setStatus = z.strictObject({ status: z.enum(['active', 'suspended']), reason });
export const grantRole = z.strictObject({
  email: z.email().toLowerCase(),
  role: z.enum(PLATFORM_ROLE_KEYS),
  reason,
});
export const withReason = z.strictObject({ reason });
export const setEntitlement = z.strictObject({
  key: z.string().regex(/^[a-z0-9.-]{1,80}$/),
  granted: z.boolean().nullable(),
  reason,
  expiresAt: z.iso.datetime({ offset: true }).nullish(),
});
export const TOOL_LIFECYCLES = [
  'draft',
  'internal',
  'beta',
  'active',
  'maintenance',
  'deprecated',
  'retired',
] as const;
const toolFields = {
  name: text(2, 80),
  description: text(1, 500),
  category: text(1, 40),
  iconKey: z.string().regex(/^[a-z0-9-]{1,40}$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  lifecycle: z.enum(TOOL_LIFECYCLES),
  visibility: z.enum(['customer', 'internal', 'hidden']),
  companyScoped: z.boolean(),
};
export const createTool = z.strictObject({
  ...toolFields,
  slug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60),
});
export const updateTool = z
  .strictObject(toolFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export const requestSupport = z.strictObject({
  workspaceId: id,
  reason: text(10, 500),
  minutes: z.int().min(5).max(240),
});
