import type { Point } from '@accountskit/contracts';

/** One point for each day, oldest first and ending today, with zero where nothing happened. */
export function everyDay(
  found: { ago: number; total: number }[],
  { days, tz }: { days: number; tz: string },
  now = new Date(),
): Point[] {
  // The Swedish format is YYYY-MM-DD.
  const today = Date.parse(new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(now));
  const totals = new Array<number>(days).fill(0);
  for (const { ago, total } of found) if (ago >= 0 && ago < days) totals[ago]! += total;
  return totals
    .map((total, ago) => ({ day: new Date(today - ago * 86_400_000).toISOString().slice(0, 10), total }))
    .reverse();
}
