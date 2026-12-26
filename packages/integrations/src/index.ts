import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export { invitationMail, smtpMailer, type Mail, type Mailer } from './mail.ts';

// ---------------------------------------------------------------- accounting-system adapters
export interface SyncContext {
  workspaceId: string;
  companyId: string | null;
  secretRef: string | null;
  cursor: string | null;
  signal: AbortSignal;
}
export interface SyncPage {
  cursor: string | null;
  ok: number;
  failed: number;
  done: boolean;
}
/** Throw this for anything a retry cannot fix (bad credentials, unsupported version). */
export class PermanentError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'PermanentError';
    this.code = code;
  }
}
export interface IntegrationAdapter {
  key: string;
  name: string;
  direction: 'import' | 'export';
  /** Handles one page and returns the next cursor, which is saved before the next page starts. Must be safe to repeat. */
  syncPage(ctx: SyncContext): Promise<SyncPage>;
}
/** No accounting-system integration has been built or validated yet, so the registry is empty on purpose. */
export const adapters: ReadonlyMap<string, IntegrationAdapter> = new Map();

// ---------------------------------------------------------------- billing providers
export const billingEvent = z.object({
  id: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  occurredAt: z.iso.datetime({ offset: true }),
  data: z.record(z.string(), z.unknown()),
});
export type BillingEvent = z.output<typeof billingEvent>;
export interface BillingProvider {
  key: string;
  /** Returns the event, or null when the signature or timestamp is not valid. */
  verify(rawBody: string, signature: string | undefined, now?: number): BillingEvent | null;
}

export function signWebhook(secret: string, rawBody: string, seconds: number): string {
  return `t=${seconds},v1=${createHmac('sha256', secret).update(`${seconds}.${rawBody}`).digest('hex')}`;
}
/**
 * The reference provider: signed JSON in AccountsKit's own event format. It is enabled only when
 * BILLING_WEBHOOK_SECRET is set. A real payment provider is added as another BillingProvider.
 */
export function signedJsonProvider(secret: string, toleranceSeconds = 300): BillingProvider {
  return {
    key: 'signed-json',
    verify(rawBody, signature, now = Date.now()) {
      const t = Number(/(?:^|,)t=(\d+)/.exec(signature ?? '')?.[1]);
      if (!t || Math.abs(now / 1000 - t) > toleranceSeconds) return null;
      const want = Buffer.from(signWebhook(secret, rawBody, t));
      const got = Buffer.from(signature ?? '');
      if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
      try {
        return billingEvent.parse(JSON.parse(rawBody));
      } catch {
        return null;
      }
    },
  };
}
