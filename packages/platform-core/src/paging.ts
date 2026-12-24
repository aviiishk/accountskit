import type { Page } from '@accountskit/contracts';
import { AppError } from './errors.ts';

/** Keyset paging on (time, id). The time keeps its microseconds as text, or rows would be skipped. */
export function decodeCursor(cursor: string | undefined): [string | null, string | null] {
  if (!cursor) return [null, null];
  const [time, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (
    !time ||
    !id ||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)?[+-]\d\d$/.test(time) ||
    !/^[0-9a-f-]{36}$/.test(id)
  )
    throw new AppError(400, 'BAD_CURSOR', 'This page link is not valid.');
  return [time, id];
}
/** Pass limit + 1 rows, each with a text "cursorTime". */
export function toPage<T extends { id: string; cursorTime: string }>(
  rows: T[],
  limit: number,
): Page<Omit<T, 'cursorTime'>> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items: items.map(({ cursorTime: _drop, ...rest }) => rest),
    nextCursor:
      rows.length > limit && last ? Buffer.from(`${last.cursorTime}|${last.id}`).toString('base64url') : null,
  };
}
export const like = (q: string | undefined) => (q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null);
