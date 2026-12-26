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

/** One JSON object per line on stdout. onError also sends errors somewhere else: see `alertTo`. */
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

/**
 * Tells a person about errors: posts a short text to the address of a chat channel (Slack, Discord and others take this
 * form). The same error is sent once in ten minutes, with the number of repeats, so an outage does not flood the channel.
 * It gets the redacted fields only, never waits, and never fails: an alert must not break what it reports on.
 */
export function alertTo(
  url: string | undefined,
  service: string,
  { fetcher = fetch as typeof fetch, now = Date.now, everyMs = 10 * 60_000 } = {},
): ((msg: string, fields: LogFields) => void) | undefined {
  if (!url) return undefined;
  const seen = new Map<string, { at: number; more: number }>();
  return (msg, fields) => {
    const key = [msg, fields['route'], fields['type'], fields['errorType'], fields['errorCode']].join('|');
    const last = seen.get(key);
    if (last && now() - last.at < everyMs) return void last.more++;
    if (seen.size > 500) seen.clear();
    seen.set(key, { at: now(), more: 0 });
    const details = Object.entries(fields).filter(([, v]) => v !== undefined && v !== null);
    const text = [
      `AccountsKit ${service}: ${msg}`,
      ...details.map(([k, v]) => `${k}: ${String(v).slice(0, 200)}`),
      ...(last?.more ? [`and ${last.more} more like it since the last message`] : []),
    ].join('\n');
    void fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => {});
  };
}

/** "I am alive" for a service that raises the alarm when it hears nothing. A stopped program cannot report itself. */
export async function heartbeat(url: string | undefined, fetcher: typeof fetch = fetch): Promise<void> {
  if (url) await fetcher(url, { signal: AbortSignal.timeout(5_000) }).catch(() => {});
}

/** Reports a crash without its message, which can quote user data, and ends the program. The host starts it again. */
export function reportCrashes(logger: Logger): void {
  process.once('uncaughtException', (e) => {
    logger.error('crashed', errorFields(e));
    setTimeout(() => process.exit(1), 2_000); // time for the alert to leave
  });
}
