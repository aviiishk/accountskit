/**
 * What the audit log says. It stores codes such as `workspace.suspended`; people read words. A code that is not here is
 * shown with its dots and underscores taken out, so a new one is never hidden.
 */
const SAY: Record<string, string> = {
  'account.two_step_on': 'Two-step verification turned on',
  'account.two_step_off': 'Two-step verification turned off',
  'account.two_step_reset': 'Two-step verification reset',
  'document.download_link': 'Document downloaded',
  'entitlement.override': 'Plan exception changed',
  'invoice.settings_changed': 'Invoice settings changed',
  'membership.accepted': 'Invitation accepted',
  'membership.left': 'Member left',
  'membership.revoked': 'Member removed',
  'membership.updated': 'Member changed',
  'platform_role.granted': 'Staff role granted',
  'platform_role.revoked': 'Staff role revoked',
  'tool.disabled': 'Tool switched off',
  'tool.enabled': 'Tool switched on',
  'tool.launched': 'Tool opened',
  'tool_registry.created': 'Tool added to the registry',
  'tool_registry.updated': 'Tool registry changed',
  'workpaper.created': 'Working paper created',
  'workpaper.deleted': 'Working paper deleted',
  'workpaper.exported': 'Working paper exported',
  'workpaper.finished': 'Working paper finished',
  'workpaper.reopened': 'Working paper reopened',
};
export const say = (code: string) => {
  const words = SAY[code] ?? code.replace(/[._]/g, ' ');
  return words[0]!.toUpperCase() + words.slice(1);
};
const JOBS: Record<string, string> = {
  'files.purge': 'Remove deleted files from storage',
  'billing.webhook': 'Process a billing event',
  'integration.sync': 'Sync an integration',
};
export const sayJob = (type: string) => JOBS[type] ?? type;
/** A length of time in its largest useful unit. */
export const lasting = (seconds: number) =>
  seconds < 90
    ? `${Math.round(seconds)} s`
    : seconds < 5400
      ? `${Math.round(seconds / 60)} min`
      : seconds < 129_600
        ? `${Math.round(seconds / 3600)} h`
        : `${Math.round(seconds / 86_400)} days`;
