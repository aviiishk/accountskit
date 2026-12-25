/** Notification types a person can switch off. Security notices always arrive. */
export const NOTIFICATION_TYPES = {
  'membership.accepted': 'Someone accepts an invitation',
  'integration.sync_failed': 'A sync fails',
  'billing.subscription': 'The subscription changes',
} as const;
