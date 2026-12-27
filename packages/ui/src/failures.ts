/** What a failed request looks like to the page. `status` 0 means that no answer came at all. */
export interface Failure {
  status: number;
  code?: string;
  message: string;
  requestId?: string;
}
interface Words {
  title: string;
  text: string;
  /** Whether asking again can help. */
  again?: true;
}
/**
 * One title and one explanation for each kind of failure, in every app. They say what happened and what to do, never
 * the number alone, and nothing about how the server works inside.
 */
export const FAILURES: Record<number, Words> = {
  0: {
    title: 'No connection',
    text: 'The request did not reach AccountsKit. Check your internet, then try again.',
    again: true,
  },
  400: {
    title: 'The request was not complete',
    text: 'Something in the address or the form is missing or written in a way that cannot be read. Go back, check it and send it again.',
  },
  401: {
    title: 'You are signed out',
    text: 'Sign in again. You come back to this page afterwards.',
  },
  403: {
    title: 'You do not have access',
    text: 'Your role does not include this. The people who manage roles can change that.',
  },
  404: {
    title: 'This was not found',
    text: 'It may have been deleted, or it belongs to another company or workspace than the one that is open.',
  },
  408: {
    title: 'This took too long',
    text: 'There was no answer in time. Try again. If it was something you were saving, look first whether it is already there.',
    again: true,
  },
  409: {
    title: 'This was changed in the meantime',
    text: 'Somebody else, or another tab, changed it after you opened it. Load it again to see the newest version.',
    again: true,
  },
  413: {
    title: 'This is too large',
    text: 'A document can be up to 10 MB. Split it, or save it in a smaller size, and add it again.',
  },
  415: {
    title: 'This kind of file cannot be used',
    text: 'Save it as PDF, Excel or CSV and choose it again.',
  },
  422: {
    title: 'Some of this cannot be used',
    text: 'The file or the form arrived, but some values in it do not fit. Check them and send it again.',
  },
  429: {
    title: 'Too many requests',
    text: 'There were more requests than usual from your account. Wait a minute, then try again.',
    again: true,
  },
  500: {
    title: 'Something failed on our side',
    text: 'It is not caused by what you did. Try again. If it stays like this, quote the request ID when you write to us.',
    again: true,
  },
  502: {
    title: 'AccountsKit cannot be reached',
    text: 'A part of the service did not answer. Your saved work is not affected. Try again in a minute.',
    again: true,
  },
  503: {
    title: 'AccountsKit is not available right now',
    text: 'It may be restarting or under maintenance. Your saved work is not affected. Try again in a few minutes.',
    again: true,
  },
  504: {
    title: 'The answer took too long',
    text: 'The service is slow at the moment. Your saved work is not affected. Try again in a minute.',
    again: true,
  },
};
/** Codes whose message says no more than the number does. For every other code the server's own sentence is better. */
const PLAIN = new Set([
  'API_UNAVAILABLE',
  'AUTH_UNAVAILABLE',
  'FORBIDDEN',
  'INTERNAL',
  'NOT_FOUND',
  'OFFLINE',
  'RATE_LIMITED',
  'TIMEOUT',
  'TOO_LARGE',
  'UNAUTHENTICATED',
  'UNKNOWN',
  'VALIDATION_FAILED',
]);
/** Refusals that are nobody's mistake need a title of their own. */
const TITLES: Record<string, string> = {
  COMPANY_REQUIRED: 'No company is open',
  NOT_HOSTED: 'Not available yet',
  SUPPORT_ACCESS_DISABLED: 'Switched off',
  TOOL_MAINTENANCE: 'This tool is being worked on',
  TOOL_NOT_ENTITLED: 'Not part of your plan',
  TOOL_NOT_INSTALLED: 'This tool is switched off',
  WORKSPACE_SUSPENDED: 'This workspace is suspended',
};
const FINAL = new Set(['TOOL_NOT_INSTALLED']); // asking again gives the same answer
export function explain(e: Failure): Words {
  const words = FAILURES[e.status] ?? (e.status >= 500 ? FAILURES[500]! : FAILURES[400]!);
  if (!e.code || PLAIN.has(e.code) || !e.message) return words;
  const { again, title } = words;
  return {
    title: TITLES[e.code] ?? title,
    text: e.message,
    ...(again && !FINAL.has(e.code) && { again }),
  };
}
