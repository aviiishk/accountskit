export type LogFields = Record<string, unknown>;
export interface Logger {
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

const SENSITIVE = /pass|token|secret|authorization|cookie|email|payload|body|narration|balance|amount/i;

/** Drops values whose key suggests credentials, personal data or financial content. */
export function redact(fields: LogFields): LogFields {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, SENSITIVE.test(k) ? '[redacted]' : v]),
  );
}

/** One JSON object per line on stdout. onError is the hook for an error tracker. */
export function createLogger(
  service: string,
  options: { write?: (line: string) => void; onError?: (msg: string, fields: LogFields) => void } = {},
): Logger {
  const write = options.write ?? ((line: string) => process.stdout.write(line + '\n'));
  const log =
    (level: string) =>
    (msg: string, fields: LogFields = {}) => {
      const safe = redact(fields);
      write(JSON.stringify({ time: new Date().toISOString(), level, service, msg, ...safe }));
      if (level === 'error') options.onError?.(msg, safe);
    };
  return { info: log('info'), warn: log('warn'), error: log('error') };
}

/** Safe description of an unknown error: class and code, never the message, which can quote user data. */
export function errorFields(e: unknown): LogFields {
  if (!(e instanceof Error)) return { errorType: typeof e };
  const code = (e as { code?: unknown }).code;
  const frame = e.stack?.split('\n').find((l) => l.trim().startsWith('at '));
  return { errorType: e.name, errorCode: typeof code === 'string' ? code : undefined, at: frame?.trim() };
}
