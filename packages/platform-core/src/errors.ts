export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}
export const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found.');
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');

/** Rules the database itself enforces, in words a person can act on. */
const RULES: Record<string, [number, string]> = {
  AK_SELF_ROLE_CHANGE: [409, 'You cannot change your own role. Ask another owner or admin.'],
  AK_OWNER_ONLY: [403, 'Only an owner can do this.'],
  AK_LAST_OWNER: [409, 'A workspace needs at least one owner. Make someone else an owner first.'],
  AK_INVITATION_INVALID: [
    404,
    'This invitation has expired, was withdrawn, or was sent to a different email address.',
  ],
  AK_WORKSPACE_LIMIT: [409, 'You have reached the limit of 20 workspaces.'],
  AK_SELF_ACTION: [409, 'You cannot do this to your own account.'],
  AK_TWO_STEP_FIRST: [
    409,
    'This person must turn on two-step verification in their own Settings before they can have a platform role.',
  ],
  AK_STAFF_TWO_STEP: [
    409,
    'You have a platform role, so two-step verification must stay on. Ask for the role to be revoked first.',
  ],
  AK_EMAIL_IN_USE: [
    409,
    'This email address belongs to another AccountsKit account. Contact support so we can sort it out.',
  ],
  AK_INVOICE_LOCKED: [409, 'This invoice is approved. Open it for correction before you change it.'],
  AK_WORKPAPER_DONE: [409, 'This is marked as finished. Open it again before you change it.'],
  AK_NOT_FOUND: [404, 'Not found, or it has already changed.'],
};

export function fromDatabase(e: unknown): AppError | null {
  const { code, message } = e as { code?: string; message?: string };
  if (code === 'P0001' && message && RULES[message])
    return new AppError(RULES[message][0], message.slice(3), RULES[message][1]);
  if (code === '42501') return forbidden();
  if (code === '23505') return new AppError(409, 'CONFLICT', 'This already exists.');
  if (code === '23503')
    return new AppError(409, 'INVALID_REFERENCE', 'Something this refers to does not exist.');
  return null;
}
