'use client';
import {
  Blocks,
  Building2,
  CreditCard,
  FileText,
  History,
  KeyRound,
  Layers,
  LifeBuoy,
  UserRound,
  type LucideIcon,
} from 'lucide-react';

/** What an event is about, by the first word of its code. The same list fills the filter of the audit log. */
export const AREAS: [prefix: string, label: string, icon: LucideIcon][] = [
  ['account.', 'Sign-in and two-step verification', UserRound],
  ['company.', 'Companies', Building2],
  ['document.', 'Documents', FileText],
  ['entitlement.', 'Plan exceptions', CreditCard],
  ['invitation.', 'Invitations', UserRound],
  ['invoice.', 'Invoices', FileText],
  ['membership.', 'Members', UserRound],
  ['platform_role.', 'Staff roles', KeyRound],
  ['subscription.', 'Subscriptions', CreditCard],
  ['support_access.', 'Support access', LifeBuoy],
  ['tool.', 'Tools', Blocks],
  ['tool_registry.', 'Tool registry', Blocks],
  ['user.', 'Users', UserRound],
  ['workpaper.', 'Working papers', FileText],
  ['workspace.', 'Workspaces', Layers],
];
export const eventIcon = (action: string) => AREAS.find(([p]) => action.startsWith(p))?.[2] ?? History;
