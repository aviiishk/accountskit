import type { ExportFile } from '@accountskit/contracts';
import { RequestError } from '@accountskit/auth/client';

function save(content: Blob, name: string) {
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export function saveFiles(files: ExportFile[]) {
  // Browsers drop a second download that starts in the same moment.
  files.forEach((f, i) => setTimeout(() => save(new Blob([f.content], { type: f.type }), f.name), i * 400));
}
/**
 * Fetches a stored document and saves it. Sending the browser to the address would be shorter, but when the document
 * cannot be read, the person would land on a page with nothing but the server's raw answer.
 */
export async function saveFrom(path: string, name: string) {
  const res = await fetch(path, { credentials: 'same-origin', signal: AbortSignal.timeout(300_000) }).catch(
    () => null,
  );
  if (!res) throw new RequestError(0, 'OFFLINE', 'No connection. Check your internet and try again.');
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error;
    throw new RequestError(
      res.status,
      e?.code ?? 'UNKNOWN',
      e?.message ?? 'Something went wrong. Try again.',
    );
  }
  save(await res.blob(), name);
}

const DAY = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** A calendar day, the same everywhere: "05 Dec 2026". */
export const day = (iso: string) => DAY.format(new Date(iso));
const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "2026-11" becomes "November 2026". */
export const month = (iso: string) => MONTH.format(new Date(`${iso}-01`));
